#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════
//  Traffic Simulator
//  Generates a realistic mix of normal browsing and aggressive
//  scraping bursts against the local API. Run with:
//
//    npm run simulate              (normal + burst mix)
//    npm run simulate:aggressive   (heavy scraping only)
// ═══════════════════════════════════════════════════════════════

const http = require("http");

// ── Configuration ───────────────────────────────────────────
const BASE_URL = process.env.API_URL || "http://localhost:3000";
const AGGRESSIVE = process.argv.includes("--aggressive");

// Simulated client IPs (sent via X-Forwarded-For)
const NORMAL_IPS = [
  "192.168.1.10",
  "192.168.1.11",
  "10.0.0.55",
  "172.16.0.99",
  "192.168.2.200",
];
const SCRAPER_IP = "45.33.32.156"; // single aggressive source

// ── Request helper ──────────────────────────────────────────
function makeRequest(method, path, body, spoofIp) {
  return new Promise((resolve, reject) => {
    const url = new URL(path, BASE_URL);
    const payload = body ? JSON.stringify(body) : null;

    const opts = {
      hostname: url.hostname,
      port: url.port,
      path: url.pathname + url.search,
      method,
      headers: {
        "Content-Type": "application/json",
        ...(spoofIp && { "X-Forwarded-For": spoofIp }),
        ...(payload && { "Content-Length": Buffer.byteLength(payload) }),
      },
    };

    const req = http.request(opts, (res) => {
      let data = "";
      res.on("data", (chunk) => (data += chunk));
      res.on("end", () => {
        resolve({ status: res.statusCode, body: data, ip: spoofIp, path });
      });
    });

    req.on("error", (err) => reject(err));
    if (payload) req.write(payload);
    req.end();
  });
}

// ── Traffic patterns ────────────────────────────────────────

/** Normal browsing: random endpoint, random IP, 1-3 s gaps */
async function normalBrowsing(count) {
  const endpoints = [
    { method: "GET", path: "/products" },
    { method: "GET", path: "/products?page=2&limit=5" },
    { method: "GET", path: "/products/1" },
    { method: "GET", path: "/products/5" },
    { method: "GET", path: "/products/10" },
    { method: "GET", path: "/user/profile" },
    {
      method: "POST",
      path: "/orders",
      body: {
        items: [{ product_id: 3, quantity: 1 }],
        shipping_address: "123 Main St, Springfield, IL 62704",
      },
    },
  ];

  console.log(`\n🟢  Starting NORMAL browsing — ${count} requests...\n`);

  for (let i = 0; i < count; i++) {
    const ep = endpoints[Math.floor(Math.random() * endpoints.length)];
    const ip = NORMAL_IPS[Math.floor(Math.random() * NORMAL_IPS.length)];
    const delay = 1000 + Math.random() * 2000;

    try {
      const result = await makeRequest(ep.method, ep.path, ep.body, ip);
      console.log(
        `  [${String(i + 1).padStart(3)}] ${result.status}  ${ep.method.padEnd(4)} ${ep.path.padEnd(28)} ← ${ip}`
      );
    } catch (err) {
      console.error(`  [${String(i + 1).padStart(3)}] ERROR  ${ep.method} ${ep.path}  — ${err.message}`);
    }

    await sleep(delay);
  }
}

/** Scraping burst: hammers /products from one IP, <100ms gaps */
async function scrapingBurst(count) {
  console.log(`\n🔴  Starting SCRAPING BURST — ${count} rapid requests from ${SCRAPER_IP}...\n`);

  for (let i = 0; i < count; i++) {
    const page = (i % 5) + 1;
    const path = `/products?page=${page}&limit=10`;
    const delay = 20 + Math.random() * 80; // 20-100ms

    try {
      const result = await makeRequest("GET", path, null, SCRAPER_IP);
      const statusIcon = result.status === 403 ? "⛔" : "  ";
      console.log(
        `  ${statusIcon}[${String(i + 1).padStart(3)}] ${result.status}  GET  ${path.padEnd(28)} ← ${SCRAPER_IP}`
      );
    } catch (err) {
      console.error(`  [${String(i + 1).padStart(3)}] ERROR  GET ${path}  — ${err.message}`);
    }

    await sleep(delay);
  }
}

/** Mixed traffic: alternates between normal and burst phases */
async function mixedTraffic() {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  Sentinel Traffic Simulator");
  console.log(`  Target: ${BASE_URL}`);
  console.log(`  Mode:   ${AGGRESSIVE ? "AGGRESSIVE (bursts only)" : "MIXED (normal + bursts)"}`);
  console.log("═══════════════════════════════════════════════════════");

  if (AGGRESSIVE) {
    await scrapingBurst(60);
    return;
  }

  // Phase 1: Normal traffic
  await normalBrowsing(8);

  // Phase 2: Scraping burst
  await scrapingBurst(25);

  // Phase 3: Normal traffic resumes alongside occasional bursts
  await normalBrowsing(5);

  // Phase 4: Another burst
  await scrapingBurst(15);

  // Phase 5: Cool-down
  await normalBrowsing(4);

  console.log("\n✅  Simulation complete.\n");
}

// ── Utility ─────────────────────────────────────────────────
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── Entry ───────────────────────────────────────────────────
mixedTraffic().catch((err) => {
  console.error("Fatal error:", err);
  process.exit(1);
});
