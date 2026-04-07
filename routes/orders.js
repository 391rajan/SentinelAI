// ═══════════════════════════════════════════════════════════════
//  Orders Routes
//  POST /orders  → create a new order
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const { v4: uuidv4 } = require("uuid");
const router = Router();

// In-memory order store
const orders = [];

// POST /orders
router.post("/", (req, res) => {
  const { items, shipping_address } = req.body;

  // ── Basic validation ────────────────────────────────────────
  if (!items || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({
      error: "Bad Request",
      message: '"items" must be a non-empty array of { product_id, quantity }.',
    });
  }

  for (const item of items) {
    if (!item.product_id || !item.quantity || item.quantity < 1) {
      return res.status(400).json({
        error: "Bad Request",
        message: "Each item requires a valid product_id and a quantity ≥ 1.",
      });
    }
  }

  if (!shipping_address || typeof shipping_address !== "string") {
    return res.status(400).json({
      error: "Bad Request",
      message: '"shipping_address" is required.',
    });
  }

  // ── Build order ────────────────────────────────────────────
  const order = {
    id: uuidv4(),
    items,
    shipping_address,
    status: "confirmed",
    created_at: new Date().toISOString(),
  };

  orders.push(order);

  res.status(201).json({ order });
});

module.exports = router;
