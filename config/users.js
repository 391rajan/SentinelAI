// ═══════════════════════════════════════════════════════════════
//  Seed Users
//  Passwords are stored as bcrypt hashes (rounds = 12).
//  NEVER store or log plaintext passwords.
//
//  Admin:  sentinel_admin_2024
//  Viewer: sentinel_viewer_2024
// ═══════════════════════════════════════════════════════════════

const USERS = [
  {
    id: 1,
    username: "admin",
    // bcrypt hash of "sentinel_admin_2024", rounds=12
    passwordHash: "$2b$12$mDUH1fkFbYob.J.0x7yMQ.tD4rapxNsP3ylWcb1p103bpE5mCgmnS",
    role: "ADMIN",
  },
  {
    id: 2,
    username: "viewer",
    // bcrypt hash of "sentinel_viewer_2024", rounds=12
    passwordHash: "$2b$12$Xh0NJ9YEIF.TTZsCPJbY1uzocQB4qlSnDb7Od.9QrpWDvAuynZNie",
    role: "VIEWER",
  },
];

/**
 * Find a user by username. Returns the user object or undefined.
 * @param {string} username
 */
function findByUsername(username) {
  return USERS.find((u) => u.username === username);
}

/**
 * Find a user by id. Returns the user object or undefined.
 * @param {number} id
 */
function findById(id) {
  return USERS.find((u) => u.id === id);
}

module.exports = { findByUsername, findById };
