"""
run_tests.py — SentinelAI Autoencoder Test Suite
=================================================
Generates 10 clearly anomalous log samples and verifies the model flags at least 8.

Run from the ai-engine/ directory:
    python run_tests.py
"""

import sys
import os
sys.path.insert(0, os.path.dirname(__file__))

import numpy as np
import torch
from main import train_model, reconstruction_error, extract_features

PASS_THRESHOLD = 8  # minimum detections out of 10


def make_anomalous_samples():
    """
    Anomalous logs have extreme feature values well outside the training distribution.
    Examples: massive payload, huge RPM, very long latency.
    """
    samples = [
        # DDoS-like burst: very high RPM, large payload
        {"endpointId": "GET /products", "payloadSizeBytes": 95000, "responseLatencyMs": 4500, "ipAddress": "192.168.1.1", "requestsPerMinute": 950},
        # Slow-loris style: huge latency, normal RPM
        {"endpointId": "POST /orders",  "payloadSizeBytes": 200,   "responseLatencyMs": 9800, "ipAddress": "10.0.0.5",    "requestsPerMinute": 5},
        # Large payload injection
        {"endpointId": "POST /orders",  "payloadSizeBytes": 88000, "responseLatencyMs": 1200, "ipAddress": "172.16.0.3",  "requestsPerMinute": 200},
        # Massive RPM (brute-force)
        {"endpointId": "GET /user/profile", "payloadSizeBytes": 0, "responseLatencyMs": 300, "ipAddress": "1.1.1.99",    "requestsPerMinute": 900},
        # Combination: high latency + large payload
        {"endpointId": "GET /products", "payloadSizeBytes": 75000, "responseLatencyMs": 8000, "ipAddress": "5.5.5.5",    "requestsPerMinute": 600},
        # Extreme payload
        {"endpointId": "POST /anomaly-alert", "payloadSizeBytes": 99000, "responseLatencyMs": 100, "ipAddress": "9.9.9.9", "requestsPerMinute": 10},
        # Near-max RPM
        {"endpointId": "GET /products", "payloadSizeBytes": 500,   "responseLatencyMs": 250, "ipAddress": "66.249.72.1",  "requestsPerMinute": 999},
        # Very high latency + medium RPM
        {"endpointId": "GET /products", "payloadSizeBytes": 1000,  "responseLatencyMs": 9000, "ipAddress": "203.0.113.5", "requestsPerMinute": 300},
        # Payload + RPM both maxed
        {"endpointId": "POST /orders",  "payloadSizeBytes": 90000, "responseLatencyMs": 7500, "ipAddress": "198.51.100.1","requestsPerMinute": 850},
        # Insane combination
        {"endpointId": "GET /user/profile", "payloadSizeBytes": 80000, "responseLatencyMs": 9500, "ipAddress": "100.100.100.1", "requestsPerMinute": 980},
    ]
    return samples


def run():
    print("\n" + "=" * 60)
    print("  SentinelAI Autoencoder Test Suite")
    print("=" * 60)

    print("\n[1] Training model …")
    model, threshold = train_model()
    print(f"    Threshold: {threshold:.6f}\n")

    samples = make_anomalous_samples()
    detected = 0

    print("[2] Evaluating 10 anomalous samples:\n")
    print(f"  {'#':<3} {'Error':>10}  {'Threshold':>10}  {'Anomaly?':>10}")
    print(f"  {'-'*3} {'-'*10}  {'-'*10}  {'-'*10}")

    for i, sample in enumerate(samples, 1):
        feats = extract_features(sample)
        error = reconstruction_error(model, feats)
        is_anomaly = error > threshold
        if is_anomaly:
            detected += 1
        flag = "🔴 YES" if is_anomaly else "🟢 no"
        print(f"  {i:<3} {error:>10.6f}  {threshold:>10.6f}  {flag}")

    print(f"\n[3] Results: {detected}/10 anomalies detected")

    if detected >= PASS_THRESHOLD:
        print(f"    ✅ PASS — {detected}/10 detected (threshold ≥ {PASS_THRESHOLD})")
    else:
        print(f"    ❌ FAIL — only {detected}/10 detected (need ≥ {PASS_THRESHOLD})")

    print("=" * 60 + "\n")
    return detected >= PASS_THRESHOLD


if __name__ == "__main__":
    passed = run()
    sys.exit(0 if passed else 1)
