// ═══════════════════════════════════════════════════════════════
//  Sliding-Window Rate Counter
//  Tracks requests-per-minute per IP using an in-memory Map
//  of timestamp arrays. Automatically prunes stale entries.
// ═══════════════════════════════════════════════════════════════

const WINDOW_MS = 60_000; // 1 minute
const PRUNE_INTERVAL_MS = 30_000; // gc cycle

class RateLimiter {
  constructor() {
    /** @type {Map<string, number[]>} ip → array of epoch-ms timestamps */
    this._hits = new Map();

    // Periodic cleanup of expired entries
    this._pruneTimer = setInterval(() => this._prune(), PRUNE_INTERVAL_MS);
    this._pruneTimer.unref(); // don't block process exit
  }

  /**
   * Record a hit for the given IP and return the
   * current requests-per-minute count.
   * @param {string} ip
   * @returns {number}
   */
  hit(ip) {
    const now = Date.now();
    const cutoff = now - WINDOW_MS;

    let timestamps = this._hits.get(ip);
    if (!timestamps) {
      timestamps = [];
      this._hits.set(ip, timestamps);
    }

    // Push current hit
    timestamps.push(now);

    // Drop entries older than the window (array is sorted by insertion)
    while (timestamps.length > 0 && timestamps[0] < cutoff) {
      timestamps.shift();
    }

    return timestamps.length;
  }

  /**
   * Peek at the current RPM for an IP without recording a hit.
   * @param {string} ip
   * @returns {number}
   */
  peek(ip) {
    const cutoff = Date.now() - WINDOW_MS;
    const timestamps = this._hits.get(ip);
    if (!timestamps) return 0;

    // Clean up while we're here
    while (timestamps.length > 0 && timestamps[0] < cutoff) {
      timestamps.shift();
    }
    return timestamps.length;
  }

  /** Remove IPs with no recent activity to free memory. */
  _prune() {
    const cutoff = Date.now() - WINDOW_MS;
    for (const [ip, timestamps] of this._hits) {
      while (timestamps.length > 0 && timestamps[0] < cutoff) {
        timestamps.shift();
      }
      if (timestamps.length === 0) this._hits.delete(ip);
    }
  }
}

module.exports = new RateLimiter();
