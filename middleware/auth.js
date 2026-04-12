// ═══════════════════════════════════════════════════════════════
//  Auth Middleware
//  authenticateToken — verifies Bearer JWT, attaches req.user
//  requireRole       — higher-order role-check middleware
// ═══════════════════════════════════════════════════════════════

const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  throw new Error(
    "[AUTH] JWT_SECRET must be set in .env and be at least 32 characters."
  );
}

/**
 * Middleware: reads Authorization: Bearer <token>, verifies JWT.
 * Attaches req.user = { id, username, role } on success.
 * Returns 401 on missing or invalid token.
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.startsWith("Bearer ")
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = { id: decoded.id, username: decoded.username, role: decoded.role };
    next();
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }
}

/**
 * Higher-order middleware: checks req.user.role against allowed roles.
 * Must be used AFTER authenticateToken.
 * Returns 403 if role is not in the allowed list.
 *
 * Usage:
 *   router.post('/block-ip', authenticateToken, requireRole('ADMIN'), handler)
 *
 * @param {...string} roles  Allowed role strings, e.g. 'ADMIN'
 */
function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Unauthorized" });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    next();
  };
}

module.exports = { authenticateToken, requireRole };
