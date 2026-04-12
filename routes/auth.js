// ═══════════════════════════════════════════════════════════════
//  Auth Routes
//  POST /auth/login    — credential check, returns JWT
//  POST /auth/refresh  — re-issues token with fresh expiry
//  GET  /auth/me       — returns current user info
// ═══════════════════════════════════════════════════════════════

const { Router }           = require("express");
const jwt                  = require("jsonwebtoken");
const bcrypt               = require("bcryptjs");
const rateLimit            = require("express-rate-limit");
const { findByUsername }   = require("../config/users");
const { authenticateToken } = require("../middleware/auth");

const router     = Router();
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRY = process.env.JWT_EXPIRY || "8h";

// ── Rate limiter: max 10 login attempts per 15 minutes per IP ──
const loginLimiter = rateLimit({
  windowMs: parseInt(process.env.LOGIN_RATE_LIMIT_WINDOW_MS, 10) || 15 * 60 * 1000,
  max:      parseInt(process.env.LOGIN_RATE_LIMIT_MAX, 10)        || 10,
  standardHeaders: true,
  legacyHeaders:   false,
  message: { error: "Too many login attempts. Please try again later." },
});

// ── Helper: sign a JWT for a user object ──────────────────────
function signToken(user) {
  return jwt.sign(
    { id: user.id, username: user.username, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRY }
  );
}

// ─────────────────────────────────────────────────────────────
//  POST /auth/login
// ─────────────────────────────────────────────────────────────
router.post("/login", loginLimiter, async (req, res) => {
  const { username, password } = req.body;

  // Part 7 — 200 ms artificial delay to slow brute-force attacks
  await new Promise((r) => setTimeout(r, 200));

  if (!username || !password) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const user = findByUsername(username);

  // Compare even when user is not found (constant-time guard)
  const dummyHash = "$2b$12$invalidhashpaddingtomatchbcryptlength000000000000000000";
  const hashToCheck = user ? user.passwordHash : dummyHash;
  const match = await bcrypt.compare(password, hashToCheck);

  // Never reveal which field was wrong
  if (!user || !match) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const token = signToken(user);

  return res.status(200).json({
    token,
    user: { username: user.username, role: user.role },
  });
});

// ─────────────────────────────────────────────────────────────
//  POST /auth/refresh
//  Client sends its current (non-expired) token; receives a new one.
// ─────────────────────────────────────────────────────────────
router.post("/refresh", authenticateToken, (req, res) => {
  const newToken = signToken(req.user);
  return res.status(200).json({ token: newToken });
});

// ─────────────────────────────────────────────────────────────
//  GET /auth/me
// ─────────────────────────────────────────────────────────────
router.get("/me", authenticateToken, (req, res) => {
  return res.status(200).json({
    username: req.user.username,
    role:     req.user.role,
  });
});

module.exports = router;
