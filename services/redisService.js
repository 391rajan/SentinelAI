// ═══════════════════════════════════════════════════════════════
//  Redis Pub/Sub Service
//  Wraps ioredis with graceful fallback when Redis is unavailable.
// ═══════════════════════════════════════════════════════════════

const Redis = require("ioredis");

class RedisService {
  constructor() {
    this._publisher = null;
    this._connected = false;
    this._channel = process.env.REDIS_CHANNEL || "traffic_logs";
  }

  /**
   * Initialise the Redis publisher connection.
   * If Redis is unreachable the service degrades gracefully
   * and logs to stdout instead.
   */
  connect() {
    const opts = {
      host: process.env.REDIS_HOST || "127.0.0.1",
      port: parseInt(process.env.REDIS_PORT, 10) || 6379,
      password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 3,
      retryStrategy(times) {
        if (times > 5) {
          console.warn("[REDIS] Max retry attempts reached — running in offline mode");
          return null; // stop retrying
        }
        return Math.min(times * 200, 2000);
      },
      lazyConnect: true,
    };

    this._publisher = new Redis(opts);

    this._publisher.on("connect", () => {
      this._connected = true;
      console.log(`[REDIS] ✓ Connected to ${opts.host}:${opts.port}`);
    });

    this._publisher.on("error", (err) => {
      if (this._connected) {
        console.error("[REDIS] Connection error:", err.message);
      }
      this._connected = false;
    });

    this._publisher.on("close", () => {
      this._connected = false;
    });

    // Attempt connection (non-blocking)
    this._publisher.connect().catch(() => {
      console.warn("[REDIS] ⚠ Redis unavailable — logs will print to stdout only");
    });
  }

  /**
   * Publish a log object to the traffic_logs channel.
   * Falls back to console output when Redis is offline.
   * @param {object} logObject
   */
  async publish(logObject) {
    const payload = JSON.stringify(logObject);

    if (this._connected && this._publisher) {
      try {
        await this._publisher.publish(this._channel, payload);
        return;
      } catch (err) {
        console.error("[REDIS] Publish failed:", err.message);
      }
    }

    // Fallback — always emit to stdout so nothing is lost
    console.log(`[TRAFFIC_LOG] ${payload}`);
  }

  /**
   * Graceful shutdown.
   */
  async disconnect() {
    if (this._publisher) {
      await this._publisher.quit();
      this._connected = false;
      console.log("[REDIS] Disconnected");
    }
  }

  get connected() {
    return this._connected;
  }

  get channel() {
    return this._channel;
  }
}

module.exports = new RedisService();
