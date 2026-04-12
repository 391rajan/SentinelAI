// ═══════════════════════════════════════════════════════════════
//  Sentinel Traffic Analyzer — Main Server  (v3 — JWT Auth)
//  Express + Socket.io + Redis Pub/Sub
// ═══════════════════════════════════════════════════════════════

require("dotenv").config();

const express    = require("express");
const http       = require("http");
const cors       = require("cors");
const jwt        = require("jsonwebtoken");
const { Server: SocketIO } = require("socket.io");

// ── Services ──────────────────────────────────────────────────
const redisService = require("./services/redisService");

// ── Middleware ────────────────────────────────────────────────
const blocklistGuard               = require("./middleware/blocklistGuard");
const requestLogger                = require("./middleware/requestLogger");
const { authenticateToken, requireRole } = require("./middleware/auth");

// ── Route factories / routers ─────────────────────────────────
const authRouter                  = require("./routes/auth");
const productsRouter              = require("./routes/products");
const ordersRouter                = require("./routes/orders");
const userRouter                  = require("./routes/user");
const securityRouter              = require("./routes/security");
const createAnomalyRouter         = require("./routes/anomaly");
const createModelRetrainedRouter  = require("./routes/modelRetrained");

// ═════════════════════════════════════════════════════════════
//  Bootstrap
// ═════════════════════════════════════════════════════════════

const PORT        = parseInt(process.env.PORT, 10) || 3000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:5173";
const JWT_SECRET  = process.env.JWT_SECRET;

const app    = express();
const server = http.createServer(app);

// ─────────────────────────────────────────────────────────────
//  PART 2 — Authenticated Socket.io
//  Verifies JWT on WebSocket handshake. All broadcasts still go
//  to every authenticated client (no per-event role filtering).
// ─────────────────────────────────────────────────────────────
const io = new SocketIO(server, {
  cors: {
    origin:  CORS_ORIGIN,
    methods: ["GET", "POST"],
  },
});

// JWT handshake guard
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) {
    return next(new Error("Authentication required"));
  }
  try {
    const user = jwt.verify(token, JWT_SECRET);
    socket.user = user;
    next();
  } catch {
    next(new Error("Invalid token"));
  }
});

io.on("connection", (socket) => {
  console.log(`[SOCKET] Client connected: ${socket.id}  user: ${socket.user?.username}`);
  socket.on("disconnect", (reason) => {
    console.log(`[SOCKET] Client disconnected: ${socket.id} (${reason})`);
  });
});

// ─────────────────────────────────────────────────────────────
//  Global middleware (order matters)
// ─────────────────────────────────────────────────────────────
app.set("trust proxy", true);
app.use(cors({
  origin: CORS_ORIGIN,
  exposedHeaders: ["Authorization"],
}));
app.use(express.json({ limit: "1mb" }));

// 1. Block banned IPs first
app.use(blocklistGuard);

// 2. Log every request that passes the guard
app.use(requestLogger);

// ─────────────────────────────────────────────────────────────
//  PUBLIC routes (no auth required)
// ─────────────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({
    status:          "ok",
    uptime_s:        Math.round(process.uptime()),
    redis_connected: redisService.connected,
    socket_clients:  io.engine?.clientsCount ?? 0,
    timestamp:       new Date().toISOString(),
  });
});

// Auth routes — login is public; refresh + me are self-guarded inside
app.use("/auth", authRouter);

// ─────────────────────────────────────────────────────────────
//  PROTECTED routes (Bearer JWT required for all)
// ─────────────────────────────────────────────────────────────

// Read-only API — any authenticated user (ADMIN or VIEWER)
app.use("/products",    authenticateToken, productsRouter);
app.use("/orders",      authenticateToken, ordersRouter);
app.use("/user",        authenticateToken, userRouter);

// Mutation routes — ADMIN only
app.use(
  "/block-ip",
  authenticateToken,
  requireRole("ADMIN"),
  securityRouter
);

// Anomaly webhook from Python (machine-to-machine, ADMIN role)
app.use(
  "/anomaly-alert",
  authenticateToken,
  requireRole("ADMIN"),
  createAnomalyRouter(io)
);

// Model retrain webhook from Python (machine-to-machine, ADMIN role)
app.use(
  "/model-retrained",
  authenticateToken,
  requireRole("ADMIN"),
  createModelRetrainedRouter(io)
);

// ─────────────────────────────────────────────────────────────
//  404 + global error handler
// ─────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Not Found", path: req.originalUrl });
});

app.use((err, req, res, _next) => {
  console.error("[SERVER] Unhandled error:", err);
  res.status(500).json({ error: "Internal Server Error" });
});

// ─────────────────────────────────────────────────────────────
//  Start
// ─────────────────────────────────────────────────────────────
redisService.connect();

server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════╗
║   Sentinel Traffic Analyzer  v3 — JWT Auth            ║
║   🚀  HTTP + WebSocket server on port ${String(PORT).padEnd(5)}          ║
║   📡  Redis channel: ${redisService.channel.padEnd(30)} ║
║   🌐  CORS origin:  ${String(CORS_ORIGIN).padEnd(31)} ║
║   🔐  Auth: JWT (Bearer)  roles: ADMIN | VIEWER       ║
╚═══════════════════════════════════════════════════════╝
  `);
});

// ── Graceful shutdown ─────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[SERVER] ${signal} received — shutting down...`);
  io.close();
  await redisService.disconnect();
  server.close(() => {
    console.log("[SERVER] Goodbye.");
    process.exit(0);
  });
}

process.on("SIGINT",  () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
