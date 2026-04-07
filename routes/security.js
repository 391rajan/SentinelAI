// ═══════════════════════════════════════════════════════════════
//  Security Routes
//  POST /block-ip      → add IP to in-memory blocklist
//  DELETE /block-ip    → remove IP from blocklist
//  GET /block-ip       → list all blocked IPs
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const blocklist = require("../services/blocklist");
const router = Router();

// POST /block-ip  — { "ip": "x.x.x.x" }
router.post("/", (req, res) => {
  const { ip } = req.body;

  if (!ip || typeof ip !== "string") {
    return res.status(400).json({
      error: "Bad Request",
      message: '"ip" field is required and must be a string.',
    });
  }

  const added = blocklist.add(ip);

  res.status(added ? 201 : 200).json({
    message: added ? `IP ${ip} has been blocked.` : `IP ${ip} was already blocked.`,
    blocked_ips_count: blocklist.size,
  });
});

// DELETE /block-ip  — { "ip": "x.x.x.x" }
router.delete("/", (req, res) => {
  const { ip } = req.body;

  if (!ip || typeof ip !== "string") {
    return res.status(400).json({
      error: "Bad Request",
      message: '"ip" field is required and must be a string.',
    });
  }

  const removed = blocklist.remove(ip);

  res.json({
    message: removed ? `IP ${ip} has been unblocked.` : `IP ${ip} was not in the blocklist.`,
    blocked_ips_count: blocklist.size,
  });
});

// GET /block-ip  — list all blocked IPs
router.get("/", (req, res) => {
  res.json({
    blocked_ips: blocklist.list(),
    count: blocklist.size,
  });
});

module.exports = router;
