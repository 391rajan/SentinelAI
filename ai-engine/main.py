"""
SentinelAI — Python Autoencoder Engine
=======================================
FastAPI service that:
  - Trains a 5→16→8→3→8→16→5 PyTorch autoencoder on 5 000 synthetic normal samples
  - Sets an anomaly threshold at the 95th percentile of training reconstruction errors
  - Subscribes to the Redis "traffic_logs" Pub/Sub channel in a background thread
  - Posts to http://localhost:3000/anomaly-alert when an anomaly is detected
  - Exposes GET /health

Run:  uvicorn main:app --reload --port 8000
"""

import os
import json
import math
import threading
import time
import logging

import numpy as np
import torch
import torch.nn as nn
import redis
import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

# ─────────────────────────────────────────────────────────────────────────────
# Config
# ─────────────────────────────────────────────────────────────────────────────
REDIS_HOST = os.getenv("REDIS_HOST", "127.0.0.1")
REDIS_PORT = int(os.getenv("REDIS_PORT", "6379"))
REDIS_PASSWORD = os.getenv("REDIS_PASSWORD") or None
REDIS_CHANNEL = os.getenv("REDIS_CHANNEL", "traffic_logs")
ANOMALY_WEBHOOK = os.getenv("ANOMALY_WEBHOOK", "http://localhost:3000/anomaly-alert")

INPUT_DIM = 5        # features per log line
HIDDEN1   = 16
HIDDEN2   = 8
BOTTLENECK = 3
TRAIN_N   = 5_000
EPOCHS    = 30
THRESHOLD_PERCENTILE = 95

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
log = logging.getLogger("sentinel-ai")

# ─────────────────────────────────────────────────────────────────────────────
# Autoencoder architecture  5 → 16 → 8 → 3 → 8 → 16 → 5
# ─────────────────────────────────────────────────────────────────────────────
class Autoencoder(nn.Module):
    def __init__(self):
        super().__init__()
        self.encoder = nn.Sequential(
            nn.Linear(INPUT_DIM, HIDDEN1), nn.ReLU(),
            nn.Linear(HIDDEN1, HIDDEN2),  nn.ReLU(),
            nn.Linear(HIDDEN2, BOTTLENECK)
        )
        self.decoder = nn.Sequential(
            nn.Linear(BOTTLENECK, HIDDEN2), nn.ReLU(),
            nn.Linear(HIDDEN2, HIDDEN1),   nn.ReLU(),
            nn.Linear(HIDDEN1, INPUT_DIM)
        )

    def forward(self, x):
        return self.decoder(self.encoder(x))

# ─────────────────────────────────────────────────────────────────────────────
# Synthetic data generation helpers
# ─────────────────────────────────────────────────────────────────────────────
def _normal_sample(n: int) -> np.ndarray:
    """
    5 features that represent a 'healthy' request log:
      0: endpoint_id hash (normalised 0–1)
      1: payload_size_bytes / 10 000  (typically 0–0.05)
      2: response_latency_ms / 1 000  (typically 0.01–0.3)
      3: ip_hash (normalised 0–1)
      4: requests_per_minute / 1 000  (typically 0.01–0.3)
    """
    rng = np.random.default_rng(42)
    data = np.column_stack([
        rng.uniform(0.0, 1.0, n),          # endpoint_id
        rng.uniform(0.0, 0.05, n),         # payload_size
        rng.uniform(0.01, 0.30, n),        # latency
        rng.uniform(0.0, 1.0, n),          # ip_hash
        rng.uniform(0.01, 0.30, n),        # rpm
    ]).astype(np.float32)
    return data

# ─────────────────────────────────────────────────────────────────────────────
# Feature extraction from a log dict
# ─────────────────────────────────────────────────────────────────────────────
def extract_features(log_dict: dict) -> np.ndarray:
    """Convert a traffic_log JSON object into a 5-float feature vector."""
    endpoint = str(log_dict.get("endpointId", ""))
    payload  = float(log_dict.get("payloadSizeBytes", 0))
    latency  = float(log_dict.get("responseLatencyMs", 0))
    ip       = str(log_dict.get("ipAddress", ""))
    rpm      = float(log_dict.get("requestsPerMinute", 0))

    ep_hash  = (hash(endpoint) % 10_000) / 10_000.0
    ip_hash  = (hash(ip)       % 10_000) / 10_000.0

    features = np.array([
        np.clip(ep_hash,           0.0, 1.0),
        np.clip(payload / 10_000,  0.0, 1.0),
        np.clip(latency / 1_000,   0.0, 1.0),
        np.clip(ip_hash,           0.0, 1.0),
        np.clip(rpm     / 1_000,   0.0, 1.0),
    ], dtype=np.float32)
    return features

# ─────────────────────────────────────────────────────────────────────────────
# Training
# ─────────────────────────────────────────────────────────────────────────────
def train_model() -> tuple[Autoencoder, float]:
    log.info("Training autoencoder on %d synthetic normal samples …", TRAIN_N)
    data = _normal_sample(TRAIN_N)
    tensor = torch.from_numpy(data)

    model = Autoencoder()
    optimiser = torch.optim.Adam(model.parameters(), lr=1e-3)
    criterion = nn.MSELoss()

    model.train()
    for epoch in range(1, EPOCHS + 1):
        optimiser.zero_grad()
        recon = model(tensor)
        loss = criterion(recon, tensor)
        loss.backward()
        optimiser.step()
        if epoch % 10 == 0:
            log.info("  Epoch %d/%d  — loss: %.6f", epoch, EPOCHS, loss.item())

    # Compute training reconstruction errors → 95th-percentile threshold
    model.eval()
    with torch.no_grad():
        recon = model(tensor)
        errors = ((recon - tensor) ** 2).mean(dim=1).numpy()

    threshold = float(np.percentile(errors, THRESHOLD_PERCENTILE))
    log.info("✓ Training complete. Anomaly threshold (p95): %.6f", threshold)
    return model, threshold

# ─────────────────────────────────────────────────────────────────────────────
# Anomaly scorer
# ─────────────────────────────────────────────────────────────────────────────
def reconstruction_error(model: Autoencoder, features: np.ndarray) -> float:
    model.eval()
    t = torch.from_numpy(features).unsqueeze(0)
    with torch.no_grad():
        recon = model(t)
        err = ((recon - t) ** 2).mean().item()
    return err

# ─────────────────────────────────────────────────────────────────────────────
# Webhook sender
# ─────────────────────────────────────────────────────────────────────────────
def send_anomaly_alert(ip: str, error: float, endpoint: str):
    payload = {
        "ip": ip,
        "reconstruction_error": round(error, 6),
        "endpoint": endpoint,
    }
    try:
        with httpx.Client(timeout=5.0) as client:
            resp = client.post(ANOMALY_WEBHOOK, json=payload)
            log.info("🚨 Anomaly webhook → %s  [%d]  error=%.4f",
                     ANOMALY_WEBHOOK, resp.status_code, error)
    except Exception as exc:
        log.warning("Webhook failed: %s", exc)

# ─────────────────────────────────────────────────────────────────────────────
# Redis subscriber thread
# ─────────────────────────────────────────────────────────────────────────────
def redis_subscriber_loop(model: Autoencoder, threshold: float):
    """Blocking loop — runs in a daemon thread."""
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
                    data = json.loads(message["data"])
                    features = extract_features(data)
                    error = reconstruction_error(model, features)

                    if error > threshold:
                        ip       = data.get("ipAddress", "unknown")
                        endpoint = data.get("endpointId", "/unknown")
                        log.info("🔴 ANOMALY  IP=%s  error=%.4f  threshold=%.4f",
                                 ip, error, threshold)
                        send_anomaly_alert(ip, error, endpoint)
                    # Uncomment for verbose normal-traffic logs:
                    # else:
                    #     log.debug("✅ Normal  error=%.4f", error)
                except Exception as parse_err:
                    log.warning("Parse error: %s — raw: %s", parse_err, message["data"][:200])

        except redis.exceptions.ConnectionError as conn_err:
            log.warning("Redis unavailable (%s) — retrying in 5 s …", conn_err)
            time.sleep(5)
        except Exception as generic_err:
            log.error("Subscriber error: %s — retrying in 5 s …", generic_err)
            time.sleep(5)

# ─────────────────────────────────────────────────────────────────────────────
# FastAPI app
# ─────────────────────────────────────────────────────────────────────────────
app = FastAPI(title="SentinelAI Engine", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://localhost:3000"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ── Module-level state (set at startup) ──────────────────────────────────────
_model: Autoencoder | None = None
_threshold: float = 0.0
_model_loaded: bool = False

@app.on_event("startup")
def on_startup():
    global _model, _threshold, _model_loaded
    _model, _threshold = train_model()
    _model_loaded = True

    # Start Redis subscriber in a background daemon thread
    t = threading.Thread(
        target=redis_subscriber_loop,
        args=(_model, _threshold),
        daemon=True,
        name="redis-subscriber",
    )
    t.start()
    log.info("🚀 SentinelAI engine ready  threshold=%.6f", _threshold)

@app.get("/health")
def health():
    return {
        "status": "ok",
        "threshold": round(_threshold, 6),
        "model_loaded": _model_loaded,
    }

@app.post("/score")
def score_features(body: dict):
    """
    Manual scoring endpoint for testing.
    Accepts any traffic_log-shaped JSON and returns the reconstruction error.
    """
    if not _model_loaded:
        return {"error": "Model not loaded yet"}
    features = extract_features(body)
    error = reconstruction_error(_model, features)
    is_anomaly = error > _threshold
    return {
        "reconstruction_error": round(error, 6),
        "threshold": round(_threshold, 6),
        "is_anomaly": is_anomaly,
    }
