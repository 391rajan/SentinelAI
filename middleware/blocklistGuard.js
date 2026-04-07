// ═══════════════════════════════════════════════════════════════
//  Blocklist Guard Middleware
//  Rejects requests from IPs on the in-memory blocklist
//  with a 403 before they reach any route handler.
// ═══════════════════════════════════════════════════════════════

const blocklist = require("../services/blocklist");

/**
 * Express middleware — returns 403 for blocked IPs.
 */
function blocklistGuard(req, res, next) {
  const ip = req.ip || req.socket.remoteAddress || "unknown";

  if (blocklist.isBlocked(ip)) {
    return res.status(403).json({
      error: "Forbidden",
      message: "Your IP address has been blocked due to suspicious activity.",
      ip,
    });
  }

  next();
}

module.exports = blocklistGuard;
