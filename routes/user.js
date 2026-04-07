// ═══════════════════════════════════════════════════════════════
//  User Routes
//  GET /user/profile  → returns a mock user profile
// ═══════════════════════════════════════════════════════════════

const { Router } = require("express");
const router = Router();

const MOCK_USER = {
  id: "usr_8f3a2b1c",
  email: "alex.morgan@example.com",
  name: "Alex Morgan",
  role: "customer",
  membership_tier: "Gold",
  created_at: "2024-06-15T08:22:11.000Z",
  preferences: {
    currency: "USD",
    locale: "en-US",
    notifications: true,
  },
  address: {
    line1: "742 Evergreen Terrace",
    city: "Springfield",
    state: "IL",
    zip: "62704",
    country: "US",
  },
};

// GET /user/profile
router.get("/profile", (req, res) => {
  res.json({ user: MOCK_USER });
});

module.exports = router;
