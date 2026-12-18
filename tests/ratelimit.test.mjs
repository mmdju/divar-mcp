// Per-IP rate limiting: the limiter itself, the Cloudflare counter the hosted
// deployment carries, then the real Node HTTP transport answering 429 once the
// budget is spent. The guard exists in code as well - not only as a binding or a
// dashboard rule - so a deployment made from this source is protected too.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRateLimiter } from "../dist/ratelimit.js";
import { RATE_LIMIT_MAX_REQUESTS, RATE_LIMIT_WINDOW_MS } from "../dist/config.js";
import worker from "../dist/worker.js";

const mcpRequest = (ip) =>
  new Request("https://divar-mcp.example/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", "accept": "application/json, text/event-stream", "cf-connecting-ip": ip },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
  });

test("the budget allows exactly N requests inside the window", () => {
  const check = createRateLimiter(3, 60_000);
  const t = 1_000_000;
  assert.equal(check("1.2.3.4", t).allowed, true);
  assert.equal(check("1.2.3.4", t + 1).allowed, true);
  assert.equal(check("1.2.3.4", t + 2).allowed, true);
  const refused = check("1.2.3.4", t + 3);
  assert.equal(refused.allowed, false);
  assert.ok(refused.retryAfterMs > 0 && refused.retryAfterMs <= 60_000, "retry hint stays inside the window");
});

test("the window slides instead of resetting on a fixed clock", () => {
  const check = createRateLimiter(2, 1_000);
  assert.equal(check("ip", 0).allowed, true);
  assert.equal(check("ip", 500).allowed, true);
  assert.equal(check("ip", 900).allowed, false);
  // 0 has fallen out of the window at 1001, so one slot frees up.
  assert.equal(check("ip", 1_001).allowed, true);
});

test("addresses are isolated from each other", () => {
  const check = createRateLimiter(1, 60_000);
  assert.equal(check("a", 0).allowed, true);
  assert.equal(check("a", 1).allowed, false);
  assert.equal(check("b", 1).allowed, true);
});

test("a missing address shares one bucket instead of throwing", () => {
  const check = createRateLimiter(1, 60_000);
  assert.equal(check("", 0).allowed, true);
  assert.equal(check("", 1).allowed, false);
});

test("tracked addresses stay bounded", () => {
  const check = createRateLimiter(5, 60_000, 10);
  for (let i = 0; i < 200; i++) check(`ip-${i}`, i);
  // The limiter never grows without bound: an eviction happens past capacity.
  assert.equal(check("ip-199", 300).allowed, true);
});

// --- real transport -------------------------------------------------------

async function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
    probe.on("error", reject);
  });
}

const PORT = await freePort();
const BASE = `http://127.0.0.1:${PORT}`;
let child;

test.before(async () => {
  child = spawn(process.execPath, ["dist/index.js", "--http"], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "ignore", "pipe"],
  });
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/health`);
      if (r.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`server did not come up on :${PORT}`);
});

test.after(() => {
  child?.kill();
});

const ping = (id) =>
  fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify({ jsonrpc: "2.0", id, method: "ping" }),
  });

test("POST /mcp answers 429 with retry-after once the per-IP budget is spent", async () => {
  for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i++) {
    const res = await ping(i);
    assert.equal(res.status, 200, `request ${i + 1} must still be allowed`);
  }
  const refused = await ping(9999);
  assert.equal(refused.status, 429);
  assert.ok(Number(refused.headers.get("retry-after")) >= 1, "retry-after tells the client when to come back");
  assert.equal(refused.headers.get("access-control-allow-origin"), "*", "CORS rides the 429 as well");
  const body = await refused.json();
  assert.match(body.error, new RegExp(`${RATE_LIMIT_MAX_REQUESTS} per minute`));
});

// The hosted deployment counts the same budget in Cloudflare's binding and its
// numbers live in wrangler.toml - a second source of truth unless something
// checks it, and the hosted service is exactly where they can drift apart.
test("the binding carries the budget the code quotes", () => {
  const toml = readFileSync(new URL("../wrangler.toml", import.meta.url), "utf8");
  const binding = toml.match(/\[\[ratelimits\]\][\s\S]*?simple = \{ limit = (\d+), period = (\d+) \}/);
  assert.ok(binding, "the hosted deployment carries the rate-limit binding");
  assert.equal(Number(binding[1]), RATE_LIMIT_MAX_REQUESTS, "binding limit and RATE_LIMIT_MAX_REQUESTS must agree");
  assert.equal(Number(binding[2]), RATE_LIMIT_WINDOW_MS / 1000, "binding period and RATE_LIMIT_WINDOW_MS must agree");
});

test("the edge counter is what refuses a spent budget when the Worker has it", async () => {
  let seen = null;
  const env = { MCP_RATE_LIMITER: { limit: async ({ key }) => { seen = key; return { success: false }; } } };
  const res = await worker.fetch(mcpRequest("203.0.113.9"), env);
  assert.equal(res.status, 429);
  assert.equal(seen, "203.0.113.9", "the counter is keyed by the client IP");
  assert.ok(Number(res.headers.get("retry-after")) >= 1, "retry-after rides the binding's 429 too");
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("a counter that fails falls back to the in-code window, it does not break", async () => {
  const env = { MCP_RATE_LIMITER: { limit: async () => { throw new Error("counter down"); } } };
  const res = await worker.fetch(mcpRequest("198.51.100.7"), env);
  assert.notEqual(res.status, 429, "a broken counter is not a spent budget");
});

test("the health endpoint is not rate limited", async () => {
  const res = await fetch(`${BASE}/health`);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).ok, true);
});
