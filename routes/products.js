// ═══════════════════════════════════════════════════════════════
//  Products Routes
//  GET /products        → paginated product listing
//  GET /products/:id    → single product by ID
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const router = Router();

// ── Mock product catalogue ──────────────────────────────────
const PRODUCTS = [
  { id: 1, name: "Wireless Noise-Cancelling Headphones", price: 349.99, category: "Electronics", stock: 142 },
  { id: 2, name: "Organic Matcha Powder (200g)", price: 28.50, category: "Grocery", stock: 530 },
  { id: 3, name: "Ergonomic Standing Desk", price: 599.00, category: "Furniture", stock: 37 },
  { id: 4, name: "Titanium Trail Running Shoes", price: 189.95, category: "Sports", stock: 88 },
  { id: 5, name: "Portable Espresso Maker", price: 74.99, category: "Kitchen", stock: 215 },
  { id: 6, name: '4K Ultra-Wide Monitor 34"', price: 449.99, category: "Electronics", stock: 63 },
  { id: 7, name: "Merino Wool Base Layer", price: 95.00, category: "Clothing", stock: 310 },
  { id: 8, name: "Smart Home Hub Pro", price: 129.99, category: "Electronics", stock: 174 },
  { id: 9, name: "Carbon Fiber Bike Helmet", price: 219.00, category: "Sports", stock: 56 },
  { id: 10, name: "Hand-Poured Soy Candle Set", price: 42.00, category: "Home", stock: 428 },
  { id: 11, name: "Mechanical Keyboard (Cherry MX)", price: 159.99, category: "Electronics", stock: 91 },
  { id: 12, name: "Bamboo Cutting Board Set", price: 34.99, category: "Kitchen", stock: 267 },
];

// GET /products — supports ?page and ?limit
router.get("/", (req, res) => {
  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
  const start = (page - 1) * limit;
  const slice = PRODUCTS.slice(start, start + limit);

  res.json({
    page,
    limit,
    total: PRODUCTS.length,
    products: slice,
  });
});

// GET /products/:id
router.get("/:id", (req, res) => {
  const id = parseInt(req.params.id, 10);
  const product = PRODUCTS.find((p) => p.id === id);

  if (!product) {
    return res.status(404).json({ error: "Not Found", message: `Product ${id} does not exist.` });
  }

  res.json({ product });
});

module.exports = router;
