# SentinelAI

Real-time server anomaly detection using an unsupervised PyTorch Autoencoder, Redis Pub/Sub, and a live React dashboard — built as a production-grade microservices system.

![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat-square&logo=node.js&logoColor=white)
![Python](https://img.shields.io/badge/Python-3.11-3776AB?style=flat-square&logo=python&logoColor=white)
![PyTorch](https://img.shields.io/badge/PyTorch-2.x-EE4C2C?style=flat-square&logo=pytorch&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=black)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?style=flat-square&logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Container-2496ED?style=flat-square&logo=docker&logoColor=white)
![License](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)

<!-- Add dashboard screenshot here -->

*Dashboard showing live anomaly detection with reconstruction error chart and alert feed.*

---

## How It Works

An autoencoder is a neural network that learns to compress input data into a small internal representation and then reconstruct it back to the original form. The key insight is that the model is trained exclusively on normal server traffic — it never sees attack patterns during training. When a request arrives that deviates from learned normal behavior, the network fails to reconstruct it accurately, producing a high reconstruction error. If that error exceeds a statistically derived threshold (the 95th percentile of training errors), the system flags the request as anomalous and fires a real-time alert to the dashboard.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                         SentinelAI                              │
└─────────────────────────────────────────────────────────────────┘

  Browser / API Client
         │
         ▼
┌─────────────────┐     request metadata      ┌──────────────────┐
│   Node.js API   │ ─────────────────────────▶ │   Redis Pub/Sub  │
│   (Express)     │     [traffic_logs]          │   (Docker)       │
│   Port 3000     │                             └────────┬─────────┘
│                 │                                      │ subscribe
│  • JWT Auth     │                                      ▼
│  • Rate Limit   │                             ┌──────────────────┐
│  • Block IP     │◀──────── webhook ───────────│  Python FastAPI  │
│  • Socket.io    │     anomaly detected         │  + PyTorch AE    │
└────────┬────────┘                             │  Port 8000       │
         │ WebSocket                            │                  │
         │ (anomaly_detected)                   │  • Autoencoder   │
         ▼                                      │  • Online Learn  │
┌─────────────────┐                             │  • EWC Guard     │
│  React Dashboard│                             └──────────────────┘
│  (Vite+Tailwind)│
│  Port 5173      │
│                 │
│  • Live Chart   │
│  • Alert Feed   │
│  • Geo Map      │
│  • JWT Login    │
└─────────────────┘
```

Request hits API → metadata published to Redis → Python AI pulls from Redis → Autoencoder scores it → if anomalous, webhook fires → Node.js broadcasts via Socket.io → Dashboard updates in real time

---

## Features

| Feature | Description | Service |
|---|---|---|
| Autoencoder anomaly detection | Unsupervised PyTorch model trained on normal traffic only | Python |
| Real-time alerting | Socket.io broadcasts anomalies to dashboard instantly | Node.js |
| Online learning | Model retrains every 500 normal samples, threshold recalculates | Python |
| EWC protection | Guards against catastrophic forgetting during retraining | Python |
| Persistent IP blocking | Redis SET survives server restarts | Node.js + Redis |
| Threat severity scoring | LOW / MEDIUM / HIGH based on reconstruction error | Python + React |
| JWT authentication | Role-based access: ADMIN and VIEWER roles | Node.js + React |
| IP geolocation map | Flags anomalous IP origins on a world map | React |
| Live reconstruction chart | 60-point sliding window, red/blue point coloring | React |
| Traffic simulator | Fires mixed normal + scraping burst traffic for testing | Node.js |

---

## Project Structure

```
sentinelai/
├── server.js                  # Express API + Socket.io + JWT
├── Dockerfile                 # Node.js backend container
├── docker-compose.yml         # Full stack orchestration
├── Makefile                   # Convenience commands
├── .dockerignore
├── middleware/
│   └── auth.js                # JWT verify + role guard
├── routes/
│   ├── auth.js                # Login, refresh, /me
│   └── api.js                 # Products, orders, block-ip
├── services/
│   └── redis.js               # Redis pub/sub publisher
├── simulator.js               # Traffic generator script
├── users.js                   # Seeded users (bcrypt hashed)
├── .env                       # JWT_SECRET, REDIS_URL
├── package.json
│
├── ai-engine/
│   ├── main.py                # FastAPI + Autoencoder + Redis subscriber
│   ├── Dockerfile             # Python AI engine container
│   ├── .dockerignore
│   ├── run_tests.py           # 10-sample anomaly test suite
│   └── requirements.txt
│
└── frontend/
    ├── Dockerfile             # Multi-stage Vite build → Nginx
    ├── nginx.conf             # SPA routing + gzip + asset cache
    ├── .dockerignore
    ├── src/
    │   ├── hooks/
    │   │   ├── useSocket.js   # Socket.io state management
    │   │   └── useAuth.js     # Auth context consumer
    │   ├── context/
    │   │   └── AuthContext.jsx
    │   ├── components/
    │   │   ├── Header.jsx
    │   │   ├── MetricsRow.jsx
    │   │   ├── TrafficChart.jsx
    │   │   ├── AnomalyFeed.jsx
    │   │   └── AlertCard.jsx
    │   ├── pages/
    │   │   ├── Dashboard.jsx
    │   │   └── LoginPage.jsx
    │   ├── lib/
    │   │   └── api.js         # Axios instance + interceptors
    │   ├── App.jsx
    │   └── index.css
    ├── tailwind.config.mjs
    └── package.json
```

---

## Prerequisites

- Node.js 18+
- Python 3.9+
- Docker (for Redis)
- npm and pip

---

## Getting Started

### 1. Clone and install

```bash
git clone https://github.com/yourusername/sentinelai.git
cd sentinelai
npm install
cd frontend && npm install && cd ..
cd ai-engine && pip install -r requirements.txt && cd ..
```

### 2. Start Redis

```bash
docker run -d --name sentinel-redis -p 6379:6379 redis:7-alpine
```

Each new session, if the container already exists:

```bash
docker start sentinel-redis
```

### 3. Configure environment

```bash
cp .env.example .env
```

Contents of `.env.example`:

```
JWT_SECRET=change-this-to-a-random-32-char-string-minimum
REDIS_URL=redis://localhost:6379
NODE_ENV=development
PYTHON_AI_URL=http://localhost:8000
```

### 4. Start all services

Open 4 separate terminals:

```bash
# Terminal 1 — Node.js backend
node server.js
```

```bash
# Terminal 2 — Python AI engine
cd ai-engine && uvicorn main:app --reload --port 8000
```

```bash
# Terminal 3 — React frontend
cd frontend && npm run dev
```

```bash
# Terminal 4 — Traffic simulator (optional, generates live data)
npm run simulate
```

### 5. Open dashboard

Navigate to `http://localhost:5173`. Login with one of the seeded accounts:

| Role | Username | Password |
|---|---|---|
| Admin | admin | sentinel_admin_2024 |
| Viewer | viewer | sentinel_viewer_2024 |

---

## Docker Compose (One-Command Start)

The entire stack is containerized. Start all 4 services with a single command — no manual Redis setup, no multiple terminals:

```bash
docker compose up -d
```

This launches:

| Container | Image | Port | Startup |
|---|---|---|---|
| sentinel-redis | redis:7-alpine | 6379 | ~3s |
| sentinel-backend | node:18-alpine | 3000 | ~8s |
| sentinel-ai | python:3.11-slim | 8000 | ~35s first / ~3s cached |
| sentinel-frontend | nginx:alpine | 80 | ~2s |

Open `http://localhost` after all containers report healthy.

### Container architecture

All services communicate over a Docker bridge network named `sentinel-network`. The frontend Nginx container serves static files on port 80, while API calls from the browser still hit `localhost:3000` via the host-mapped port. Inter-container calls use Docker service names as hostnames (`redis`, `backend`, `ai-engine`).

Two Docker volumes provide persistence across restarts:

| Volume | Mounted to | Purpose |
|---|---|---|
| redis-data | /data | Blocked IPs survive container restarts |
| model-weights | /app/weights | Trained model loads in ~2s on restart instead of retraining for ~30s |

### Health checks

Every service has a Docker HEALTHCHECK. The `depends_on` chain ensures correct startup order: Redis starts first, then the backend waits for Redis to be healthy, then the AI engine waits for both, and the frontend waits for the backend. Run `docker compose ps` to see live health status.

### Running the traffic simulator

The simulator is defined as an optional Docker Compose profile. It does not start by default:

```bash
# Start everything including the simulator
docker compose --profile simulate up -d

# Or start just the simulator after the stack is running
docker compose --profile simulate up -d simulator
```

### Makefile commands

| Command | Action |
|---|---|
| `make up` | Start all containers in detached mode |
| `make down` | Stop and remove containers |
| `make build` | Rebuild all images from scratch (no cache) |
| `make logs` | Tail logs from all services |
| `make logs-ai` | Tail logs from AI engine only |
| `make logs-backend` | Tail logs from Node.js backend only |
| `make ps` | Show container health status |
| `make simulate` | Start the traffic simulator container |
| `make test` | Run AI anomaly detection test suite (10/10) |
| `make shell-backend` | Open a shell in the backend container |
| `make shell-ai` | Open a shell in the AI engine container |
| `make clean` | Tear down everything including volumes and images |
| `make restart-ai` | Restart only the AI engine |
| `make force-retrain` | Trigger a manual model retraining cycle |

### Image sizes

| Image | Size | Notes |
|---|---|---|
| sentinel-backend | ~180 MB | node:18-alpine + production deps |
| sentinel-ai | ~1.8 GB | PyTorch is the dominant dependency |
| sentinel-frontend | ~25 MB | Multi-stage build: Vite output + nginx:alpine |

---

## How the AI Works

### The Autoencoder

The autoencoder compresses 5 input features through an encoder (5 → 16 → 8 → 3) into a 3-neuron bottleneck, then reconstructs them through a mirrored decoder (3 → 8 → 16 → 5). The bottleneck forces the network to learn only the most essential patterns in normal traffic, discarding noise. Training minimizes mean squared error (MSE) between the original input and the reconstruction — the lower the error, the better the network understands the input pattern.

### The Anomaly Threshold

Rather than picking an arbitrary cutoff, the system computes the 95th percentile of reconstruction errors across all training samples. This means that even within normal traffic, only 5% of requests would exceed the threshold — any request scoring above it is statistically unusual. The baseline threshold of 0.2968 means the network can reconstruct normal traffic with an average error well below this value, while scraping bursts and attack patterns typically produce errors 2-5x higher.

### Online Learning

The system maintains a rolling buffer of confirmed normal samples (requests that scored below the threshold). Once 500 new normal samples accumulate, the model fine-tunes itself on this fresh data and recalculates the threshold, allowing it to adapt to legitimate shifts in traffic patterns like new endpoints or seasonal usage changes. Elastic Weight Consolidation (EWC) constrains how much each network weight can change during retraining, preventing the model from forgetting previously learned patterns — a well-studied problem in continual learning known as catastrophic forgetting.

### The 5 Features

Each request is encoded as a 5-dimensional vector before inference. The endpoint_id is mapped to a normalized float that encodes which API surface is being accessed, since scrapers tend to hammer a single endpoint repeatedly. The payload_size_bytes captures request body size because scraping patterns typically involve many small, rapid GET requests with minimal payloads. The response_latency_ms is included because anomalous traffic patterns often correlate with latency spikes caused by resource contention. The requests_per_minute_from_ip is the strongest single scraping indicator — legitimate users rarely exceed 10-15 RPM while scrapers routinely push past 40. Finally, timestamp_normalized encodes the time of day as a cyclical float because human browsing follows predictable daily patterns that bot traffic does not.

---

## API Reference

### Node.js Backend (port 3000)

| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| GET | /products | No | Paginated product listing |
| GET | /products/:id | No | Single product by ID |
| POST | /orders | No | Create a new order |
| GET | /user/profile | No | Mock user profile |
| POST | /block-ip | ADMIN | Add IP to persistent blocklist |
| POST | /anomaly-alert | Internal | Webhook receiver from Python AI |
| POST | /auth/login | No | Returns JWT access + refresh tokens |
| POST | /auth/refresh | No | Rotates access token using refresh token |
| GET | /auth/me | Yes | Returns current user from token |
| GET | /health | No | Server status, Redis connection, uptime |

### Python AI Engine (port 8000)

| Method | Endpoint | Auth Required | Description |
|---|---|---|---|
| GET | /health | No | Service health and Redis subscription status |
| GET | /model/status | No | Threshold, retrain count, buffer size |
| POST | /model/retrain/force | No | Manually trigger a retraining cycle |
| POST | /model/reset | No | Reset model to initial trained state |

---

## Test Results

```
SENTINELAI TEST RESULTS
=======================
Autoencoder anomaly detection:   10/10 samples correctly flagged  ✓
Anomaly threshold:               0.2968 (95th percentile)         ✓
Online learning cycle:           Retrain completes in < 30s       ✓
EWC weight delta check:          No catastrophic forgetting        ✓
JWT auth — admin login:          200 OK + token                   ✓
JWT auth — wrong password:       401 Unauthorized                 ✓
JWT auth — viewer on block-ip:   403 Forbidden                    ✓
JWT auth — admin on block-ip:    200 OK                           ✓
Block IP persistence:            403 confirmed after restart      ✓
Socket.io delivery:              Alert received < 100ms           ✓
```

---

## Deployment

The system can be deployed at three different scales depending on whether the AI engine needs to run remotely. The primary constraint is the PyTorch model, which requires more memory than most free-tier containers provide.

| Option | Cost | Notes |
|---|---|---|
| Portfolio (no live AI) | $0/mo | React on Vercel, Node.js on Render free, Redis on Upstash free, Python runs locally |
| Full stack | $7-12/mo | Python AI on Render $7 or Railway ~$10, everything else free |
| Production | $20-40/mo | Python AI on Fly.io 2-4GB RAM, no cold starts, persistent volumes |

The PyTorch model requires ~800MB-1.2GB RAM at runtime. Free tier containers (512MB) are too small for the AI engine without float16 quantization.

---

## Why This Project

Standard server monitoring tools catch explicit failures — 500 errors, timeouts, crashed processes — but they are blind to subtle malicious behavior like slow database scraping, credential stuffing at just below rate limits, or distributed low-rate reconnaissance across multiple endpoints. The autoencoder approach sidesteps the need for labeled attack datasets entirely: the model learns what normal looks like, and anything that deviates beyond a statistical threshold gets flagged, including attack patterns it has never seen before. This project was built to demonstrate production MLOps patterns end-to-end — microservice separation of concerns, real-time inference over a message bus, role-based access control, and a model that adapts to evolving traffic patterns through online learning without retraining from scratch.

---

## License

MIT License — feel free to use this project as a reference or starting point.

---

Built with PyTorch · FastAPI · Node.js · React · Redis · Socket.io
