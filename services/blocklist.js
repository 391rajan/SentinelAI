// ═══════════════════════════════════════════════════════════════
//  In-Memory IP Blocklist Service
//  Maintains a Set of banned IPs for O(1) lookup.
// ═══════════════════════════════════════════════════════════════

class BlocklistService {
  constructor() {
    /** @type {Set<string>} */
    this._blocked = new Set();
  }

  /**
   * Add an IP address to the blocklist.
   * @param {string} ip
   * @returns {boolean} true if newly added, false if already present
   */
  add(ip) {
    const normalized = ip.trim();
    if (this._blocked.has(normalized)) return false;
    this._blocked.add(normalized);
    console.log(`[BLOCKLIST] ⛔ IP blocked: ${normalized}`);
    return true;
  }

  /**
   * Remove an IP from the blocklist.
   * @param {string} ip
   * @returns {boolean}
   */
  remove(ip) {
    return this._blocked.delete(ip.trim());
  }

  /**
   * Check whether an IP is blocked.
   * @param {string} ip
   * @returns {boolean}
   */
  isBlocked(ip) {
    return this._blocked.has(ip.trim());
  }

  /**
   * Return the full list of blocked IPs.
   * @returns {string[]}
   */
  list() {
    return [...this._blocked];
  }

  /**
   * Current blocklist size.
   * @returns {number}
   */
  get size() {
    return this._blocked.size;
  }
}

// Singleton — shared across all modules
module.exports = new BlocklistService();
