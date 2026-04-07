// ═══════════════════════════════════════════════════════════════
//  Anomaly Alert Routes
//  POST /anomaly-alert  → receives webhook from Python AI service
//                          and broadcasts to all Socket.io clients
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const router = Router();

/**
 * Factory function — needs the Socket.io server instance
 * so it can broadcast events.
 * @param {import("socket.io").Server} io
 */
function createAnomalyRouter(io) {
  // POST /anomaly-alert
  router.post("/", (req, res) => {
    const { ip, reconstruction_error, endpoint } = req.body;

    // ── Validate payload ──────────────────────────────────────
    if (!ip || reconstruction_error === undefined || !endpoint) {
      return res.status(400).json({
        error: "Bad Request",
        message: 'Required fields: "ip", "reconstruction_error", "endpoint".',
      });
    }

    const alert = {
      ip,
      reconstruction_error: parseFloat(reconstruction_error),
      endpoint,
      detected_at: new Date().toISOString(),
    };

    // ── Broadcast to every connected frontend client ──────────
    io.emit("anomaly_detected", alert);

    console.log(
      `[ANOMALY] 🚨 Broadcast alert — IP: ${ip}  error: ${reconstruction_error}  endpoint: ${endpoint}`
    );

    res.status(200).json({
      message: "Alert broadcast to all connected clients.",
      alert,
      connected_clients: io.engine?.clientsCount ?? "unknown",
    });
  });

  return router;
}

module.exports = createAnomalyRouter;
