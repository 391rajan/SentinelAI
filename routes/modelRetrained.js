// ═══════════════════════════════════════════════════════════════
//  Model Retrain Notification Route
//  POST /model-retrained  → received from Python AI engine after
//                           each fine-tuning cycle; broadcasts
//                           a Socket.io event to all frontend clients.
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const router = Router();

/**
 * Factory function — needs the Socket.io server instance.
 * @param {import("socket.io").Server} io
 */
function createModelRetrainedRouter(io) {
  router.post("/", (req, res) => {
    const { cycle, new_threshold, retrained_at } = req.body;

    if (cycle === undefined || new_threshold === undefined) {
      return res.status(400).json({
        error: "Bad Request",
        message: 'Required fields: "cycle", "new_threshold".',
      });
    }

    const payload = {
      cycle:         cycle,
      new_threshold: parseFloat(new_threshold),
      retrained_at:  retrained_at || new Date().toISOString(),
    };

    // Broadcast to every connected frontend client
    io.emit("model_updated", payload);

    console.log(
      `[MODEL] 🔄 Retrain broadcast — cycle #${cycle}  threshold: ${new_threshold}  clients: ${io.engine?.clientsCount ?? 0}`
    );

    res.status(200).json({
      message:   "Retrain event broadcast to all connected clients.",
      payload,
      connected_clients: io.engine?.clientsCount ?? "unknown",
    });
  });

  return router;
}

module.exports = createModelRetrainedRouter;
