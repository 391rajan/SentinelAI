// ═══════════════════════════════════════════════════════════════
//  Request Logger Middleware
//  Intercepts every request, measures latency, records per-IP
//  RPM, and pushes a structured log to Redis Pub/Sub.
// ═══════════════════════════════════════════════════════════════

const { publishLog } = require("../services/loggerService");
const rateLimiter = require("../services/rateLimiter");

/**
 * Express middleware — captures request metadata on response finish.
 */
function requestLogger(req, res, next) {
  const startTime = process.hrtime.bigint();
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  // Record the hit and get current RPM
  const rpm = rateLimiter.hit(ip);

  // Hook into the response finish event to capture latency
  res.on("finish", () => {
    const endTime = process.hrtime.bigint();
    const latencyMs = Number(endTime - startTime) / 1_000_000; // ns → ms

    const payloadSize =
      parseInt(req.headers["content-length"], 10) ||
      (req.body ? Buffer.byteLength(JSON.stringify(req.body), "utf8") : 0);

    publishLog({
      endpointId: `${req.method} ${req.route?.path || req.originalUrl}`,
      payloadSizeBytes: payloadSize,
      responseLatencyMs: Math.round(latencyMs * 100) / 100,
      ipAddress: ip,
      requestsPerMinute: rpm,
    });
  });

  next();
}

module.exports = requestLogger;
