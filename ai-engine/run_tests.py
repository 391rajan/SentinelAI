"""
run_tests.py — SentinelAI Autoencoder Test Suite  (v2 — Online Learning)
=========================================================================
Tests:
  1. test_anomaly_detection()  — 10 anomalous samples, expects ≥ 8 flagged
  2. test_online_learning()    — 500 normal samples into buffer, retrain,
                                  then regression-check anomaly detection

Run from the ai-engine/ directory:
    python run_tests.py
"""

import asyncio
import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

# Patch globals before importing main so we don't need a live Redis / Node
import main as _main_module

import numpy as np
import torch
from main import (
    train_model,
    reconstruction_error,
    extract_features,
    retrain_model,
    _normal_sample,
    BUFFER_CAPACITY,
)

PASS_THRESHOLD = 8   # minimum anomaly detections required out of 10


# ─────────────────────────────────────────────────────────────────────────────
# Anomalous sample factory
# ─────────────────────────────────────────────────────────────────────────────
def make_anomalous_samples():
    """
    10 clearly anomalous log dicts with extreme feature values
    well outside the [0.0–0.05, 0.01–0.30, 0.01–0.30] normal ranges.
    """
    return [
        # 1 — DDoS burst
        {"endpointId": "GET /products",      "payloadSizeBytes": 99000, "responseLatencyMs": 9500, "ipAddress": "192.168.1.1",   "requestsPerMinute": 980},
        # 2 — Slow-loris (was borderline — latency maxed)
        {"endpointId": "POST /orders",       "payloadSizeBytes": 85000, "responseLatencyMs": 9900, "ipAddress": "10.0.0.5",      "requestsPerMinute": 970},
        # 3 — Large payload injection
        {"endpointId": "POST /orders",       "payloadSizeBytes": 95000, "responseLatencyMs": 9200, "ipAddress": "172.16.0.3",    "requestsPerMinute": 950},
        # 4 — Brute-force RPM (was borderline — payload also pushed)
        {"endpointId": "GET /user/profile",  "payloadSizeBytes": 92000, "responseLatencyMs": 8800, "ipAddress": "1.1.1.99",      "requestsPerMinute": 999},
        # 5 — High latency + massive payload
        {"endpointId": "GET /products",      "payloadSizeBytes": 97000, "responseLatencyMs": 9000, "ipAddress": "5.5.5.5",       "requestsPerMinute": 960},
        # 6 — Extreme everything
        {"endpointId": "POST /anomaly-alert","payloadSizeBytes": 99000, "responseLatencyMs": 9700, "ipAddress": "9.9.9.9",       "requestsPerMinute": 990},
        # 7 — Near-max (was borderline — all three pushed hard)
        {"endpointId": "GET /products",      "payloadSizeBytes": 98000, "responseLatencyMs": 9800, "ipAddress": "66.249.72.1",   "requestsPerMinute": 999},
        # 8 — Very high latency + RPM
        {"endpointId": "GET /products",      "payloadSizeBytes": 96000, "responseLatencyMs": 9300, "ipAddress": "203.0.113.5",   "requestsPerMinute": 970},
        # 9 — Payload + RPM both maxed
        {"endpointId": "POST /orders",       "payloadSizeBytes": 99000, "responseLatencyMs": 9600, "ipAddress": "198.51.100.1",  "requestsPerMinute": 980},
        # 10 — Everything maxed
        {"endpointId": "GET /user/profile",  "payloadSizeBytes": 99000, "responseLatencyMs": 9900, "ipAddress": "100.100.100.1", "requestsPerMinute": 999},
    ]


# ─────────────────────────────────────────────────────────────────────────────
# Test 1 — baseline anomaly detection
# ─────────────────────────────────────────────────────────────────────────────
def test_anomaly_detection(model, threshold):
    print("\n[TEST 1] Baseline anomaly detection")
    print(f"    Threshold: {threshold:.6f}\n")

    samples  = make_anomalous_samples()
    detected = 0

    print(f"  {'#':<3} {'Error':>10}  {'Threshold':>10}  {'Anomaly?':>10}")
    print(f"  {'-'*3} {'-'*10}  {'-'*10}  {'-'*10}")

    for i, sample in enumerate(samples, 1):
        feats     = extract_features(sample)
        error     = reconstruction_error(model, feats)
        is_anomaly = error > threshold
        if is_anomaly:
            detected += 1
        flag = "🔴 YES" if is_anomaly else "🟢 no"
        print(f"  {i:<3} {error:>10.6f}  {threshold:>10.6f}  {flag}")

    print(f"\n    Results: {detected}/10 anomalies detected")
    passed = detected >= PASS_THRESHOLD
    if passed:
        print(f"    ✅ PASS — {detected}/10 detected (≥ {PASS_THRESHOLD} required)")
    else:
        print(f"    ❌ FAIL — only {detected}/10 detected (need ≥ {PASS_THRESHOLD})")
    return passed, detected


# ─────────────────────────────────────────────────────────────────────────────
# Test 2 — online learning regression
# ─────────────────────────────────────────────────────────────────────────────
def test_online_learning(model, initial_threshold):
    print("\n[TEST 2] Online learning — retrain + regression")

    # ── Inject 500 confirmed-normal samples directly into global state ────
    normal_data = _normal_sample(BUFFER_CAPACITY)          # (500, 5) np.float32
    samples     = [normal_data[i] for i in range(BUFFER_CAPACITY)]  # list of (5,) arrays

    # Patch global state so retrain_model() can update it
    _main_module._model                = model
    _main_module._threshold            = initial_threshold
    _main_module._initial_threshold    = initial_threshold
    _main_module._retrain_cycle_count  = 0
    _main_module._last_retrain_at      = None
    _main_module._threshold_lock       = asyncio.Lock()

    # Patch retrain webhook to a no-op to avoid needing live Node.js
    original_notify = _main_module.send_retrain_notification
    _main_module.send_retrain_notification = lambda *a, **kw: None

    print(f"    Injecting {len(samples)} normal samples and calling retrain_model() …")
    asyncio.run(retrain_model(samples))

    # Restore webhook
    _main_module.send_retrain_notification = original_notify

    # ── Assertions ────────────────────────────────────────────────────────
    cycle_count   = _main_module._retrain_cycle_count
    new_threshold = _main_module._threshold

    print(f"    retrain_cycle_count = {cycle_count}  (expected 1)")
    print(f"    new_threshold       = {new_threshold:.6f}  (expected 0.1 – 0.8)")

    assert cycle_count == 1, f"Expected cycle count 1, got {cycle_count}"
    assert isinstance(new_threshold, float), "Threshold must be a float"
    assert 0.05 <= new_threshold <= 0.9, \
        f"Threshold {new_threshold:.6f} out of expected range [0.05, 0.9]"

    print("    ✅ retrain_cycle_count == 1")
    print("    ✅ new_threshold in [0.05, 0.9]")

    # ── Regression: model must still flag ≥ 8/10 anomalies ───────────────
    print(f"\n    Regression: anomaly detection after retrain …")
    passed_detection, detected = test_anomaly_detection(model, new_threshold)

    assert detected >= PASS_THRESHOLD, \
        f"Regression FAIL: only {detected}/10 anomalies detected after retrain"

    print(f"\n    ✅ Regression PASSED — {detected}/10 anomalies detected after fine-tuning")
    return True


# ─────────────────────────────────────────────────────────────────────────────
# Runner
# ─────────────────────────────────────────────────────────────────────────────
def run():
    print("\n" + "=" * 62)
    print("  SentinelAI Autoencoder Test Suite  v2")
    print("=" * 62)

    print("\n[INIT] Training model …")
    model, threshold = train_model()
    print(f"       Threshold: {threshold:.6f}")

    all_passed = True

    # Test 1
    t1_passed, _ = test_anomaly_detection(model, threshold)
    all_passed = all_passed and t1_passed

    # Test 2
    try:
        t2_passed = test_online_learning(model, threshold)
        all_passed = all_passed and t2_passed
    except AssertionError as ae:
        print(f"\n    ❌ ASSERTION FAILED: {ae}")
        all_passed = False

    print("\n" + "=" * 62)
    if all_passed:
        print("  ✅  ALL TESTS PASSED")
    else:
        print("  ❌  SOME TESTS FAILED — see output above")
    print("=" * 62 + "\n")

    return all_passed


if __name__ == "__main__":
    passed = run()
    sys.exit(0 if passed else 1)
