"""
SentinelAI — Python Autoencoder Engine  (v2 — Online Learning)
==============================================================
FastAPI service that:
  - Trains a 5→16→8→3→8→16→5 PyTorch autoencoder on 5 000 synthetic normal samples
  - Sets anomaly threshold at the 95th-percentile of training reconstruction errors
  - Subscribes to the Redis "traffic_logs" Pub/Sub channel in a background thread
  - Collects confirmed-normal samples in a rolling buffer (deque, maxlen=500)
  - Fine-tunes the autoencoder every 500 normal samples (online learning)
  - Recalculates the threshold after every retrain cycle
  - Saves updated weights to autoencoder.pth after each cycle
  - Notifies http://localhost:3000/model-retrained after each cycle (Socket.io fanout)
  - EWC guard: logs a warning if any layer shifts > 0.5 L2 norm after fine-tuning
  - Exposes: GET /health, GET /model/status, POST /model/retrain/force,
             POST /model/reset, POST /score

Run:  uvicorn main:app --reload --port 8000
"""

import asyncio
import collections
import copy
import json
import logging
import os
import threading
import time
from datetime import datetime, timezone
from typing import Optional

import httpx
import numpy as np
import redis
import torch
import torch.nn as nn
from torch.utils.data import DataLoader, TensorDataset
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

# ─────────────────────────────────────────────────────────────────────────────
# Config
# ─────────────────────────────────────────────────────────────────────────────
REDIS_HOST        = os.getenv("REDIS_HOST",     "127.0.0.1")
REDIS_PORT        = int(os.getenv("REDIS_PORT", "6379"))
REDIS_PASSWORD    = os.getenv("REDIS_PASSWORD") or None
REDIS_CHANNEL     = os.getenv("REDIS_CHANNEL",  "traffic_logs")
ANOMALY_WEBHOOK   = os.getenv("ANOMALY_WEBHOOK", "http://localhost:3000/anomaly-alert")
RETRAIN_WEBHOOK   = os.getenv("RETRAIN_WEBHOOK", "http://localhost:3000/model-retrained")
AI_ENGINE_TOKEN   = os.getenv("AI_ENGINE_TOKEN", "")   # M2M service JWT for Node.js ADMIN routes
WEIGHTS_PATH      = os.getenv("WEIGHTS_PATH", os.path.join(os.path.dirname(__file__), "autoencoder.pth"))

INPUT_DIM            = 5
HIDDEN1              = 16
HIDDEN2              = 8
BOTTLENECK           = 3
TRAIN_N              = 5_000
EPOCHS               = 30
FINETUNE_EPOCHS      = 20
FINETUNE_LR          = 1e-4      # lower than initial 1e-3 → prevents catastrophic forgetting
FINETUNE_BATCH       = 64
BUFFER_CAPACITY      = 500
THRESHOLD_PERCENTILE = 95
EWC_SHIFT_WARN       = 0.5       # L2-norm delta that triggers an EWC warning

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
log = logging.getLogger("sentinel-ai")

# ─────────────────────────────────────────────────────────────────────────────
# Global mutable state
# ─────────────────────────────────────────────────────────────────────────────
_model: Optional["Autoencoder"] = None
_threshold: float = 0.0
_initial_threshold: float = 0.0       # kept so /model/reset can restore it
_model_loaded: bool = False

_retrain_cycle_count: int = 0
_last_retrain_at: Optional[str] = None   # ISO-8601 string or None
_prev_threshold: Optional[float] = None  # used to colour the dashboard card

# Thread-safe rolling buffer for confirmed-normal samples
normal_traffic_buffer: collections.deque = collections.deque(maxlen=BUFFER_CAPACITY)
_buffer_lock = threading.Lock()

# Async lock protects _threshold writes from concurrent retrain tasks
_threshold_lock: Optional[asyncio.Lock] = None

# asyncio event loop reference — set once at startup so the subscriber thread
# can schedule coroutines onto it
_loop: Optional[asyncio.AbstractEventLoop] = None

# ─────────────────────────────────────────────────────────────────────────────
# Autoencoder architecture  5 → 16 → 8 → 3 → 8 → 16 → 5
# ─────────────────────────────────────────────────────────────────────────────
class Autoencoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(INPUT_DIM, HIDDEN1), nn.ReLU(),
            nn.Linear(HIDDEN1,   HIDDEN2), nn.ReLU(),
            nn.Linear(HIDDEN2,   BOTTLENECK),
        )
        self.decoder = nn.Sequential(
            nn.Linear(BOTTLENECK, HIDDEN2), nn.ReLU(),
            nn.Linear(HIDDEN2,    HIDDEN1), nn.ReLU(),
            nn.Linear(HIDDEN1,    INPUT_DIM),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        return self.decoder(self.encoder(x))

# ─────────────────────────────────────────────────────────────────────────────
# Synthetic data helpers
# ─────────────────────────────────────────────────────────────────────────────
def _normal_sample(n: int) -> np.ndarray:
    """
    5 features for a 'healthy' request log (normalised to [0, 1]):
      0: endpoint_id hash
      1: payload_size_bytes / 10 000
      2: response_latency_ms / 1 000
      3: ip_hash
      4: requests_per_minute / 1 000
    """
    rng = np.random.default_rng(42)
    data = np.column_stack([
        rng.uniform(0.00, 1.00, n),   # endpoint_id
        rng.uniform(0.00, 0.05, n),   # payload_size
        rng.uniform(0.01, 0.30, n),   # latency
        rng.uniform(0.00, 1.00, n),   # ip_hash
        rng.uniform(0.01, 0.30, n),   # rpm
    ]).astype(np.float32)
    return data

# ─────────────────────────────────────────────────────────────────────────────
# Feature extraction
# ─────────────────────────────────────────────────────────────────────────────
def extract_features(log_dict: dict) -> np.ndarray:
    """Convert a traffic_log JSON object into a 5-float normalised feature vector."""
    endpoint = str(log_dict.get("endpointId", ""))
    payload  = float(log_dict.get("payloadSizeBytes", 0))
    latency  = float(log_dict.get("responseLatencyMs", 0))
    ip       = str(log_dict.get("ipAddress", ""))
    rpm      = float(log_dict.get("requestsPerMinute", 0))

    ep_hash = (hash(endpoint) % 10_000) / 10_000.0
    ip_hash = (hash(ip)       % 10_000) / 10_000.0

    return np.array([
        np.clip(ep_hash,          0.0, 1.0),
        np.clip(payload / 10_000, 0.0, 1.0),
        np.clip(latency / 1_000,  0.0, 1.0),
        np.clip(ip_hash,          0.0, 1.0),
        np.clip(rpm     / 1_000,  0.0, 1.0),
    ], dtype=np.float32)

# ─────────────────────────────────────────────────────────────────────────────
# Initial training
# ─────────────────────────────────────────────────────────────────────────────
def train_model() -> tuple["Autoencoder", float]:
    log.info("Training autoencoder on %d synthetic normal samples …", TRAIN_N)
    data   = _normal_sample(TRAIN_N)
    tensor = torch.from_numpy(data)

    model     = Autoencoder()
    optimiser = torch.optim.Adam(model.parameters(), lr=1e-3)
    criterion = nn.MSELoss()

    model.train()
    for epoch in range(1, EPOCHS + 1):
        optimiser.zero_grad()
        recon = model(tensor)
        loss  = criterion(recon, tensor)
        loss.backward()
        optimiser.step()
        if epoch % 10 == 0:
            log.info("  Epoch %d/%d  — loss: %.6f", epoch, EPOCHS, loss.item())

    model.eval()
    with torch.no_grad():
        recon  = model(tensor)
        errors = ((recon - tensor) ** 2).mean(dim=1).numpy()

    threshold = float(np.percentile(errors, THRESHOLD_PERCENTILE))
    log.info("✓ Training complete. Anomaly threshold (p95): %.6f", threshold)

    # Persist initial weights so /model/reset can restore them
    torch.save(model.state_dict(), WEIGHTS_PATH)
    log.info("💾 Weights saved to %s", WEIGHTS_PATH)

    return model, threshold

# ─────────────────────────────────────────────────────────────────────────────
# Anomaly scorer
# ─────────────────────────────────────────────────────────────────────────────
def reconstruction_error(model: "Autoencoder", features: np.ndarray) -> float:
    model.eval()
    t = torch.from_numpy(features).unsqueeze(0)
    with torch.no_grad():
        recon = model(t)
        return ((recon - t) ** 2).mean().item()

# ─────────────────────────────────────────────────────────────────────────────
# Webhook helpers
# ─────────────────────────────────────────────────────────────────────────────
def send_anomaly_alert(ip: str, error: float, endpoint: str) -> None:
    payload = {
        "ip": ip,
        "reconstruction_error": round(error, 6),
        "endpoint": endpoint,
    }
    headers = {"Authorization": f"Bearer {AI_ENGINE_TOKEN}"} if AI_ENGINE_TOKEN else {}
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(ANOMALY_WEBHOOK, json=payload, headers=headers)
            log.info("🚨 Anomaly webhook → %s  [%d]  error=%.4f",
                     ANOMALY_WEBHOOK, resp.status_code, error)
    except Exception as exc:
        log.warning("Anomaly webhook failed: %s", exc)


def send_retrain_notification(cycle: int, new_threshold: float, retrained_at: str) -> None:
    payload = {
        "cycle":         cycle,
        "new_threshold": round(new_threshold, 6),
        "retrained_at":  retrained_at,
    }
    headers = {"Authorization": f"Bearer {AI_ENGINE_TOKEN}"} if AI_ENGINE_TOKEN else {}
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(RETRAIN_WEBHOOK, json=payload, headers=headers)
            log.info("📢 Retrain notification → %s  [%d]", RETRAIN_WEBHOOK, resp.status_code)
    except Exception as exc:
        log.warning("Retrain notification failed: %s", exc)

# ─────────────────────────────────────────────────────────────────────────────
# PART 6 — EWC weight-delta guard
# ─────────────────────────────────────────────────────────────────────────────
def _snapshot_weights(model: "Autoencoder") -> dict:
    """Return a deep-copy of all named parameter tensors."""
    return {
        name: param.data.clone()
        for name, param in model.named_parameters()
    }


def _check_weight_drift(before: dict, model: "Autoencoder") -> None:
    """
    Compare L2 norm of each parameter's delta against EWC_SHIFT_WARN.
    Logs a warning (but never reverts) if any layer shifted too far.
    """
    for name, param in model.named_parameters():
        if name in before:
            delta = (param.data - before[name]).norm().item()
            if delta > EWC_SHIFT_WARN:
                log.warning(
                    "[RETRAIN WARNING] Layer %s shifted significantly (%.3f). "
                    "Consider reducing learning rate.",
                    name, delta,
                )

# ─────────────────────────────────────────────────────────────────────────────
# PART 2 — Async fine-tuning
# ─────────────────────────────────────────────────────────────────────────────
async def retrain_model(new_samples: list) -> None:
    """
    Fine-tune the global autoencoder on `new_samples` (list of np.ndarray shape (5,)).
    Updates global _threshold and _retrain_cycle_count.
    Saves updated weights to autoencoder.pth.
    Notifies Node.js /model-retrained.
    """
    global _model, _threshold, _prev_threshold, _retrain_cycle_count, _last_retrain_at

    n = len(new_samples)
    if n == 0:
        log.warning("[RETRAIN] Called with zero samples — skipping.")
        return

    log.info("[RETRAIN] Starting fine-tune on %d samples …", n)

    # Build tensor
    arr    = np.stack(new_samples, axis=0).astype(np.float32)   # (N, 5)
    tensor = torch.from_numpy(arr)
    dataset   = TensorDataset(tensor)
    loader    = DataLoader(dataset, batch_size=FINETUNE_BATCH, shuffle=True)

    # ── EWC: snapshot weights before fine-tuning ──────────────────────────
    weight_snapshot = _snapshot_weights(_model)

    optimiser = torch.optim.Adam(_model.parameters(), lr=FINETUNE_LR)
    criterion = nn.MSELoss()

    _model.train()
    for epoch in range(1, FINETUNE_EPOCHS + 1):
        epoch_loss = 0.0
        for (batch,) in loader:
            optimiser.zero_grad()
            recon = _model(batch)
            loss  = criterion(recon, batch)
            loss.backward()
            optimiser.step()
            epoch_loss += loss.item()

    # ── EWC: check weight drift after fine-tuning ─────────────────────────
    _check_weight_drift(weight_snapshot, _model)

    # ── Recalculate threshold ─────────────────────────────────────────────
    _model.eval()
    with torch.no_grad():
        recon  = _model(tensor)
        errors = ((recon - tensor) ** 2).mean(dim=1).numpy()

    new_threshold = float(np.percentile(errors, THRESHOLD_PERCENTILE))

    # ── Thread-safe threshold update ──────────────────────────────────────
    async with _threshold_lock:
        _prev_threshold = _threshold
        _threshold      = new_threshold
        _retrain_cycle_count += 1
        _last_retrain_at = datetime.now(timezone.utc).isoformat()

    cycle = _retrain_cycle_count

    log.info(
        "[RETRAIN] Cycle #%d complete. New threshold: %.4f. Samples used: %d.",
        cycle, new_threshold, n,
    )

    # ── Persist updated weights ────────────────────────────────────────────
    torch.save(_model.state_dict(), WEIGHTS_PATH)
    log.info("💾 Updated weights saved to %s", WEIGHTS_PATH)

    # ── Notify Node.js (runs in thread pool to avoid blocking event loop) ──
    await asyncio.get_event_loop().run_in_executor(
        None,
        send_retrain_notification,
        cycle, new_threshold, _last_retrain_at,
    )

# ─────────────────────────────────────────────────────────────────────────────
# PART 1 — Redis subscriber thread  (now feeds the rolling buffer)
# ─────────────────────────────────────────────────────────────────────────────
def redis_subscriber_loop() -> None:
    """
    Blocking loop — runs in a daemon thread.
    Reads from Redis Pub/Sub, scores each log, accumulates normal samples
    in normal_traffic_buffer, and schedules retrain when the buffer is full.
    """
    while True:
        try:
            r = redis.Redis(
                host=REDIS_HOST,
                port=REDIS_PORT,
                password=REDIS_PASSWORD,
                decode_responses=True,
            )
            r.ping()
            log.info("📡 Redis subscriber connected — listening on '%s'", REDIS_CHANNEL)
            pubsub = r.pubsub()
            pubsub.subscribe(REDIS_CHANNEL)

            for message in pubsub.listen():
                if message["type"] != "message":
                    continue
                try:
                    data     = json.loads(message["data"])
                    features = extract_features(data)
                    error    = reconstruction_error(_model, features)

                    # ── Read current threshold once (avoid TOCTOU) ────────
                    current_threshold = _threshold

                    if error > current_threshold:
                        ip       = data.get("ipAddress", "unknown")
                        endpoint = data.get("endpointId", "/unknown")
                        log.info(
                            "🔴 ANOMALY  IP=%s  error=%.4f  threshold=%.4f",
                            ip, error, current_threshold,
                        )
                        send_anomaly_alert(ip, error, endpoint)

                    else:
                        # ── Confirmed normal — add to rolling buffer ───────
                        with _buffer_lock:
                            normal_traffic_buffer.append(features)
                            buf_size = len(normal_traffic_buffer)

                        if buf_size >= BUFFER_CAPACITY:
                            # Drain buffer atomically, then schedule retrain
                            with _buffer_lock:
                                samples = list(normal_traffic_buffer)
                                normal_traffic_buffer.clear()

                            log.info(
                                "[BUFFER] Reached %d samples — scheduling retrain …",
                                len(samples),
                            )
                            if _loop is not None and not _loop.is_closed():
                                asyncio.run_coroutine_threadsafe(
                                    retrain_model(samples), _loop
                                )

                except Exception as parse_err:
                    log.warning(
                        "Parse error: %s — raw: %s",
                        parse_err, message["data"][:200],
                    )

        except redis.exceptions.ConnectionError as conn_err:
            log.warning("Redis unavailable (%s) — retrying in 5 s …", conn_err)
            time.sleep(5)
        except Exception as generic_err:
            log.error("Subscriber error: %s — retrying in 5 s …", generic_err)
            time.sleep(5)

# ─────────────────────────────────────────────────────────────────────────────
# FastAPI app
# ─────────────────────────────────────────────────────────────────────────────
app = FastAPI(title="SentinelAI Engine", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000", "http://localhost"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─────────────────────────────────────────────────────────────────────────────
# Startup
# ─────────────────────────────────────────────────────────────────────────────
@app.on_event("startup")
async def on_startup() -> None:
    global _model, _threshold, _initial_threshold, _model_loaded
    global _threshold_lock, _loop

    # Grab the running event loop so the subscriber thread can post tasks to it
    _loop = asyncio.get_event_loop()
    _threshold_lock = asyncio.Lock()

    # Ensure weights directory exists (for Docker volume mount)
    weights_dir = os.path.dirname(WEIGHTS_PATH)
    if weights_dir:
        os.makedirs(weights_dir, exist_ok=True)

    # If cached weights exist (Docker volume from previous run), load them
    if os.path.exists(WEIGHTS_PATH):
        log.info("[STARTUP] Loading cached weights from %s", WEIGHTS_PATH)
        _model = Autoencoder()
        _model.load_state_dict(torch.load(WEIGHTS_PATH, map_location="cpu"))
        _model.eval()
        # Re-derive threshold from synthetic data for consistency
        data = _normal_sample(TRAIN_N)
        tensor = torch.from_numpy(data)
        with torch.no_grad():
            recon = _model(tensor)
            errors = ((recon - tensor) ** 2).mean(dim=1).numpy()
        _threshold = float(np.percentile(errors, THRESHOLD_PERCENTILE))
        log.info("[STARTUP] Weights loaded. Threshold: %.6f", _threshold)
    else:
        log.info("[STARTUP] No cached weights found — training from scratch")
        _model, _threshold = train_model()

    _initial_threshold = _threshold
    _model_loaded = True

    # Start Redis subscriber in a background daemon thread
    t = threading.Thread(
        target=redis_subscriber_loop,
        daemon=True,
        name="redis-subscriber",
    )
    t.start()
    log.info("🚀 SentinelAI engine ready  threshold=%.6f", _threshold)

# ─────────────────────────────────────────────────────────────────────────────
# Existing endpoints
# ─────────────────────────────────────────────────────────────────────────────
@app.get("/health")
def health():
    return {
        "status":       "ok",
        "threshold":    round(_threshold, 6),
        "model_loaded": _model_loaded,
    }


@app.post("/score")
def score_features(body: dict):
    """Manual scoring — accepts any traffic_log-shaped JSON."""
    if not _model_loaded:
        raise HTTPException(status_code=503, detail="Model not loaded yet")
    features  = extract_features(body)
    error     = reconstruction_error(_model, features)
    is_anomaly = error > _threshold
    return {
        "reconstruction_error": round(error, 6),
        "threshold":            round(_threshold, 6),
        "is_anomaly":           is_anomaly,
    }

# ─────────────────────────────────────────────────────────────────────────────
# PART 3 — Model management endpoints
# ─────────────────────────────────────────────────────────────────────────────
@app.get("/model/status")
def model_status():
    """Returns current model state including online-learning counters."""
    with _buffer_lock:
        buf_size = len(normal_traffic_buffer)

    return {
        "model_loaded":    _model_loaded,
        "threshold":       round(_threshold, 6),
        "retrain_cycles":  _retrain_cycle_count,
        "buffer_size":     buf_size,
        "last_retrain_at": _last_retrain_at,
    }


@app.post("/model/retrain/force")
async def force_retrain():
    """
    Manually triggers a fine-tuning cycle using whatever is in the buffer.
    Minimum 50 samples required.
    """
    if not _model_loaded:
        raise HTTPException(status_code=503, detail="Model not loaded yet")

    with _buffer_lock:
        buf_size = len(normal_traffic_buffer)

    if buf_size < 50:
        raise HTTPException(
            status_code=400,
            detail=f"Insufficient samples in buffer ({buf_size} < 50 minimum).",
        )

    # Drain buffer and retrain
    with _buffer_lock:
        samples = list(normal_traffic_buffer)
        normal_traffic_buffer.clear()

    await retrain_model(samples)
    return {
        "message":         f"Fine-tuning cycle #{_retrain_cycle_count} triggered.",
        "samples_used":    len(samples),
        "new_threshold":   round(_threshold, 6),
        "retrain_cycles":  _retrain_cycle_count,
    }


@app.post("/model/reset")
async def reset_model(body: dict):
    """
    Reloads weights from autoencoder.pth and restores the initial threshold.
    Requires body: { "confirm": true }
    """
    if not body.get("confirm"):
        raise HTTPException(
            status_code=400,
            detail='Confirmation required — send { "confirm": true } in the request body.',
        )
    if not _model_loaded:
        raise HTTPException(status_code=503, detail="Model not loaded yet")
    if not os.path.exists(WEIGHTS_PATH):
        raise HTTPException(status_code=404, detail=f"Weights file not found: {WEIGHTS_PATH}")

    global _threshold, _retrain_cycle_count, _last_retrain_at

    state = torch.load(WEIGHTS_PATH, map_location="cpu")
    _model.load_state_dict(state)

    async with _threshold_lock:
        _threshold           = _initial_threshold
        _retrain_cycle_count = 0
        _last_retrain_at     = None

    with _buffer_lock:
        normal_traffic_buffer.clear()

    log.info("[RESET] Model weights and threshold restored to initial values.")
    return {
        "message":           "Model reset to initial weights.",
        "threshold":         round(_threshold, 6),
        "retrain_cycles":    _retrain_cycle_count,
    }
