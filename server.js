// ═══════════════════════════════════════════════════════════════
//  Sentinel Traffic Analyzer — Main Server
//  Express + Socket.io + Redis Pub/Sub
// ═══════════════════════════════════════════════════════════════

require("dotenv").config();

const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server: SocketIO } = require("socket.io");

// ── Services ─────────────────────────────────────────────────
const redisService = require("./services/redisService");

// ── Middleware ───────────────────────────────────────────────
const blocklistGuard = require("./middleware/blocklistGuard");
const requestLogger = require("./middleware/requestLogger");

// ── Route factories / routers ───────────────────────────────
const productsRouter = require("./routes/products");
const ordersRouter = require("./routes/orders");
const userRouter = require("./routes/user");
const securityRouter = require("./routes/security");
const createAnomalyRouter = require("./routes/anomaly");

// ═════════════════════════════════════════════════════════════
//  Bootstrap
// ═════════════════════════════════════════════════════════════

const PORT = parseInt(process.env.PORT, 10) || 3000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "*";

const app = express();
const server = http.createServer(app);

// ── Socket.io ───────────────────────────────────────────────
const io = new SocketIO(server, {
  cors: {
    origin: CORS_ORIGIN,
    methods: ["GET", "POST"],
  },
});

io.on("connection", (socket) => {
  console.log(`[SOCKET] Client connected: ${socket.id}`);
  socket.on("disconnect", (reason) => {
    console.log(`[SOCKET] Client disconnected: ${socket.id} (${reason})`);
  });
});

// ── Global middleware (order matters) ────────────────────────
app.set("trust proxy", true); // respect X-Forwarded-For
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: "1mb" }));

// 1. Block banned IPs first
app.use(blocklistGuard);

// 2. Then log every request that passes the guard
app.use(requestLogger);

// ── API routes ───────────────────────────────────────────────
app.use("/products", productsRouter);
app.use("/orders", ordersRouter);
app.use("/user", userRouter);
app.use("/block-ip", securityRouter);
app.use("/anomaly-alert", createAnomalyRouter(io));

// ── Health check ─────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.json({
    status: "ok",
    uptime_s: Math.round(process.uptime()),
    redis_connected: redisService.connected,
    socket_clients: io.engine?.clientsCount ?? 0,
    timestamp: new Date().toISOString(),
  });
});

// ── 404 fallback ─────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Not Found", path: req.originalUrl });
});

// ── Global error handler ─────────────────────────────────────
app.use((err, req, res, _next) => {
  console.error("[SERVER] Unhandled error:", err);
  res.status(500).json({ error: "Internal Server Error" });
});

// ── Start ────────────────────────────────────────────────────
redisService.connect();

server.listen(PORT, () => {
  console.log(`
╔═══════════════════════════════════════════════════════╗
║   Sentinel Traffic Analyzer                           ║
║   🚀  HTTP + WebSocket server on port ${String(PORT).padEnd(5)}          ║
║   📡  Redis channel: ${redisService.channel.padEnd(30)} ║
║   🌐  CORS origin:  ${String(CORS_ORIGIN).padEnd(31)} ║
╚═══════════════════════════════════════════════════════╝
  `);
});

// ── Graceful shutdown ────────────────────────────────────────
async function shutdown(signal) {
  console.log(`\n[SERVER] ${signal} received — shutting down...`);
  io.close();
  await redisService.disconnect();
  server.close(() => {
    console.log("[SERVER] Goodbye.");
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
