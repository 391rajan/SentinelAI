// ═══════════════════════════════════════════════════════════════
//  Structured Logger Service
//  Assembles the canonical log object from request metadata
//  and publishes it to Redis.
// ═══════════════════════════════════════════════════════════════

const redisService = require("./redisService");
const rateLimiter = require("./rateLimiter");

/**
 * Build and publish a structured traffic log.
 *
 * @param {object}  opts
 * @param {string}  opts.endpointId          – e.g. "GET /products"
 * @param {number}  opts.payloadSizeBytes     – Content-Length or body size
 * @param {number}  opts.responseLatencyMs    – ms taken to handle request
 * @param {string}  opts.ipAddress            – client IP
 * @param {number}  opts.requestsPerMinute    – RPM for this IP (already computed)
 * @param {string}  [opts.timestamp]          – ISO string (defaults to now)
 */
async function publishLog({
  endpointId,
  payloadSizeBytes,
  responseLatencyMs,
  ipAddress,
  requestsPerMinute,
  timestamp,
}) {
  const log = {
    endpoint_id: endpointId,
    payload_size_bytes: payloadSizeBytes,
    response_latency_ms: responseLatencyMs,
    ip_address: ipAddress,
    requests_per_minute_from_ip: requestsPerMinute,
    timestamp: timestamp || new Date().toISOString(),
  };

  // Fire-and-forget — never block the response
  redisService.publish(log).catch((err) => {
    console.error("[LOGGER] Failed to publish log:", err.message);
  });

  return log;
}

module.exports = { publishLog };
