// ═══════════════════════════════════════════════════════════════
//  test-auth.js — SentinelAI JWT Auth Test Suite
//  Run:  node test-auth.js
//  Requires the Node.js server to be running on port 3000.
// ═══════════════════════════════════════════════════════════════

require("dotenv").config();

const http = require("http");

const BASE = "http://localhost:3000";
let passed = 0;
let failed = 0;

// ── Minimal HTTP helper ────────────────────────────────────────
function request(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const payload    = body ? JSON.stringify(body) : null;
    const url        = new URL(BASE + path);
    const headers    = { "Content-Type": "application/json" };
    if (token)   headers["Authorization"] = `Bearer ${token}`;
    if (payload) headers["Content-Length"] = Buffer.byteLength(payload);

    const req = http.request({
      hostname: url.hostname,
      port:     parseInt(url.port, 10),
      path:     url.pathname,
      method,
      headers,
    }, (res) => {
      let data = "";
      res.on("data", (c) => (data += c));
      res.on("end", () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(data) }); }
        catch { resolve({ status: res.statusCode, body: data }); }
      });
    });

    req.on("error", reject);
    if (payload) req.write(payload);
    req.end();
  });
}

// ── Assert helper ─────────────────────────────────────────────
function assert(label, condition, detail = "") {
  if (condition) {
    console.log(`  ✅ PASS  ${label}`);
    passed++;
  } else {
    console.log(`  ❌ FAIL  ${label}${detail ? `  →  ${detail}` : ""}`);
    failed++;
  }
}

// ─────────────────────────────────────────────────────────────
async function run() {
  console.log("\n═══════════════════════════════════════════════════");
  console.log("  SentinelAI Auth Test Suite");
  console.log("═══════════════════════════════════════════════════\n");

  let adminToken  = null;
  let viewerToken = null;

  // ── Test 1: Admin login ──────────────────────────────────────
  console.log("[1] POST /auth/login — correct admin credentials");
  try {
    const r = await request("POST", "/auth/login", {
      username: "admin",
      password: "sentinel_admin_2024",
    });
    assert("Status 200",    r.status === 200,       `got ${r.status}`);
    assert("Token present", typeof r.body?.token === "string" && r.body.token.length > 10);
    assert("Role = ADMIN",  r.body?.user?.role === "ADMIN");
    adminToken = r.body?.token;
  } catch (e) {
    assert("Request succeeded", false, e.message);
  }

  // ── Test 2: Wrong password ───────────────────────────────────
  console.log("\n[2] POST /auth/login — wrong password");
  try {
    const r = await request("POST", "/auth/login", {
      username: "admin",
      password: "WRONG_PASSWORD",
    });
    assert("Status 401",            r.status === 401,               `got ${r.status}`);
    assert("Generic error message", r.body?.error === "Invalid credentials");
    assert("No field hint leaked",  !JSON.stringify(r.body).toLowerCase().includes("password"));
  } catch (e) {
    assert("Request succeeded", false, e.message);
  }

  // ── Test 3: Viewer login ─────────────────────────────────────
  console.log("\n[3] POST /auth/login — correct viewer credentials");
  try {
    const r = await request("POST", "/auth/login", {
      username: "viewer",
      password: "sentinel_viewer_2024",
    });
    assert("Status 200",    r.status === 200,       `got ${r.status}`);
    assert("Role = VIEWER", r.body?.user?.role === "VIEWER");
    viewerToken = r.body?.token;
  } catch (e) {
    assert("Request succeeded", false, e.message);
  }

  // ── Test 4: No token → 401 ───────────────────────────────────
  console.log("\n[4] POST /block-ip — no token");
  try {
    const r = await request("POST", "/block-ip", { ip: "1.2.3.4" });
    assert("Status 401", r.status === 401, `got ${r.status}`);
  } catch (e) {
    assert("Request succeeded", false, e.message);
  }

  // ── Test 5: Viewer token → 403 on mutation route ─────────────
  console.log("\n[5] POST /block-ip — VIEWER token → 403");
  if (viewerToken) {
    try {
      const r = await request("POST", "/block-ip", { ip: "1.2.3.4" }, viewerToken);
      assert("Status 403", r.status === 403, `got ${r.status}`);
    } catch (e) {
      assert("Request succeeded", false, e.message);
    }
  } else {
    assert("Viewer token available", false, "skipped — no viewer token");
  }

  // ── Test 6: Admin token → 200 on block-ip ────────────────────
  console.log("\n[6] POST /block-ip — ADMIN token → 200");
  if (adminToken) {
    try {
      const r = await request("POST", "/block-ip", { ip: "9.9.9.9" }, adminToken);
      assert("Status 200 or 201", r.status === 200 || r.status === 201, `got ${r.status}`);
    } catch (e) {
      assert("Request succeeded", false, e.message);
    }
  } else {
    assert("Admin token available", false, "skipped — no admin token");
  }

  // ── Test 7: GET /auth/me with valid admin token ───────────────
  console.log("\n[7] GET /auth/me — valid ADMIN token");
  if (adminToken) {
    try {
      const r = await request("GET", "/auth/me", null, adminToken);
      assert("Status 200",          r.status === 200,              `got ${r.status}`);
      assert("username = admin",    r.body?.username === "admin");
      assert("role = ADMIN",        r.body?.role === "ADMIN");
    } catch (e) {
      assert("Request succeeded", false, e.message);
    }
  } else {
    assert("Admin token available", false, "skipped — no admin token");
  }

  // ── Test 8: POST /auth/refresh ────────────────────────────────
  console.log("\n[8] POST /auth/refresh — valid token → new token");
  if (adminToken) {
    try {
      const r = await request("POST", "/auth/refresh", null, adminToken);
      assert("Status 200",         r.status === 200,                           `got ${r.status}`);
      assert("New token present",  typeof r.body?.token === "string");
      assert("Token is different", r.body?.token !== adminToken);
    } catch (e) {
      assert("Request succeeded", false, e.message);
    }
  } else {
    assert("Admin token available", false, "skipped — no admin token");
  }

  // ── Summary ───────────────────────────────────────────────────
  console.log("\n═══════════════════════════════════════════════════");
  const total = passed + failed;
  if (failed === 0) {
    console.log(`  ✅  ALL ${total} TESTS PASSED`);
  } else {
    console.log(`  ❌  ${failed}/${total} TESTS FAILED`);
  }
  console.log("═══════════════════════════════════════════════════\n");

  process.exit(failed > 0 ? 1 : 0);
}

run().catch((e) => {
  console.error("[FATAL]", e);
  process.exit(1);
});
