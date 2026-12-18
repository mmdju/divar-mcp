// Offline Node-HTTP tests: CORS/OPTIONS, the disclosure fields and
// usage-error shaping on the REAL MCP-over-HTTP surface, health/404/400 - all
// against a real server process. The upstream stub is preloaded into the
// child via NODE_OPTIONS, so nothing ever reaches api.divar.ir. The port is
// checked free before the server starts.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request as httpRequest } from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { setRetryDelayForTests, setPacingForTests } from "../dist/http.js";
import { VERSION } from "../dist/server.js";

setRetryDelayForTests(1);
setPacingForTests(0);

const HERE = dirname(fileURLToPath(import.meta.url));
const STUB = join(HERE, "..", "scripts", "http-stub-child.cjs");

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

const BASE_PORT = await freePort();
const BASE = `http://127.0.0.1:${BASE_PORT}`;
let child;

test.before(async () => {
  child = spawn(process.execPath, ["dist/index.js", "--http"], {
    env: {
      ...process.env,
      PORT: String(BASE_PORT),
      // Offline guarantee: the child's own upstream fetches hit the stub.
      NODE_OPTIONS: `--require ${JSON.stringify(STUB)}`,
    },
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
  throw new Error(`server did not come up on :${BASE_PORT}`);
});

test.after(() => {
  child?.kill();
});

// The SDK answers every tools/call as text/event-stream on this stack; the
// single JSON-RPC response rides as one `data:` line.
async function rpc(body) {
  const res = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: JSON.stringify(body),
  });
  return res;
}

async function rpcJson(res) {
  const text = await res.text();
  const dataLine = text
    .split("\n")
    .filter((l) => l.startsWith("data: "))
    .map((l) => l.slice(6))
    .pop();
  return JSON.parse(dataLine ?? text);
}

test("OPTIONS /mcp preflight answers 204 with permissive CORS", async () => {
  const res = await fetch(`${BASE}/mcp`, {
    method: "OPTIONS",
    headers: { origin: "https://inspector.example", "access-control-request-method": "POST" },
  });
  assert.equal(res.status, 204);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(res.headers.get("access-control-allow-methods") ?? "", /POST/);
  assert.match(res.headers.get("access-control-allow-headers") ?? "", /content-type/);
});

test("POST /mcp answers carry CORS + SSE charset and parse as JSON-RPC", async () => {
  const res = await rpc({ jsonrpc: "2.0", id: 1, method: "ping" });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const ct = res.headers.get("content-type") ?? "";
  assert.match(ct, /text\/event-stream/);
  assert.match(ct, /charset=utf-8/, "SSE charset rides on the Node transport too");
  const rpcOut = await rpcJson(res);
  assert.equal(rpcOut.jsonrpc, "2.0");
  assert.deepEqual(rpcOut.result, {});
});

test("unknown route stays 404 with CORS and the pointing hint", async () => {
  const res = await fetch(`${BASE}/nope`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(res.status, 404);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(await res.text(), /POST \/mcp/);
});

test("malformed JSON is a 400 and the server keeps serving", async () => {
  const bad = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: "{bad json",
  });
  assert.equal(bad.status, 400);
  const good = await fetch(`${BASE}/health`);
  assert.equal(good.status, 200);
});

test("health answers ok with CORS and the shipped version", async () => {
  const res = await fetch(`${BASE}/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.version, VERSION, "health must name the version this build reports");
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("GET / serves the Persian landing page with Node parity", async () => {
  const res = await fetch(`${BASE}/`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/html/);
  assert.match(res.headers.get("content-type") ?? "", /charset=utf-8/);
  const html = await res.text();
  assert.match(html, /divar-mcp/);
  assert.match(html, /dir="rtl"/, "the Persian RTL landing page, not a bare 404");
});

test("Node HTTP serves the fonts and share card the landing page links", async () => {
  const font = await fetch(`${BASE}/vazirmatn-400.woff2`);
  assert.equal(font.status, 200);
  assert.equal(font.headers.get("content-type"), "font/woff2");
  assert.ok((await font.arrayBuffer()).byteLength > 10_000);

  const og = await fetch(`${BASE}/og.png`);
  assert.equal(og.status, 200);
  assert.equal(og.headers.get("content-type"), "image/png");
  assert.ok((await og.arrayBuffer()).byteLength > 10_000);

  const missing = await fetch(`${BASE}/vazirmatn-999.woff2`);
  assert.equal(missing.status, 404);
});

test("a POST body split inside a multi-byte Persian character parses intact", async () => {
  const payload = JSON.stringify({
    jsonrpc: "2.0",
    id: 9,
    method: "tools/call",
    params: { name: "divar_suggest", arguments: { query: "آپارتمان", city: "تهران" } },
  });
  const buf = Buffer.from(payload, "utf8");
  const at = buf.indexOf(Buffer.from("آ", "utf8"));
  assert.ok(at > 0, "the probe body must contain the Persian word");
  const cut = at + 1; // right inside the two-byte UTF-8 sequence
  const res = await new Promise((resolve, reject) => {
    const req = httpRequest(
      `${BASE}/mcp`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "content-length": buf.length,
        },
      },
      (r) => {
        const chunks = [];
        r.on("data", (c) => chunks.push(c));
        r.on("end", () => resolve({ status: r.statusCode, body: Buffer.concat(chunks).toString("utf8") }));
      }
    );
    req.on("error", reject);
    req.write(buf.subarray(0, cut));
    setTimeout(() => req.end(buf.subarray(cut)), 30);
  });
  assert.equal(res.status, 200);
  assert.ok(!res.body.includes("\uFFFD"), "no broken decode leaked into the response");
  const dataLine = res.body.split("\n").filter((l) => l.startsWith("data: ")).map((l) => l.slice(6)).pop();
  const rpcOut = JSON.parse(dataLine ?? res.body);
  assert.notEqual(rpcOut.result?.isError, true);
  const data = JSON.parse(rpcOut.result.content[0].text);
  assert.match(String(data.query), /پارتمان/);
});

test("tools/call on real HTTP: unknown city is an isError result naming the city, never a crash", async () => {
  const res = await rpc({
    jsonrpc: "2.0", id: 2, method: "tools/call",
    params: { name: "search_ads", arguments: { query: "x", city: "آتلانتیس" } },
  });
  assert.equal(res.status, 200);
  const rpcOut = await rpcJson(res);
  assert.equal(rpcOut.result.isError, true, "usage errors ride as isError results");
  assert.match(rpcOut.result.content[0].text, /آتلانتیس/);
  assert.match(rpcOut.result.content[0].text, /divar_suggest/);
});

test("tools/call on real HTTP: solved+unknown city mix carries the disclosure fields", async () => {
  const res = await rpc({
    jsonrpc: "2.0", id: 3, method: "tools/call",
    params: { name: "search_ads", arguments: { query: "disclosure-http-probe", cities: ["tehran", "ناشناخته"] } },
  });
  const rpcOut = await rpcJson(res);
  assert.notEqual(rpcOut.result.isError, true);
  const data = JSON.parse(rpcOut.result.content[0].text);
  assert.deepEqual(data.unknown_cities, ["ناشناخته"]);
  assert.equal(data.city_resolved, false);
  assert.deepEqual(data.city_ids_used, ["1"]);
  assert.match(String(data.city_note), /divar_suggest/);
});

test("tools/list on real HTTP still announces every tool", async () => {
  const res = await rpc({ jsonrpc: "2.0", id: 4, method: "tools/list" });
  const rpcOut = await rpcJson(res);
  const { TOOLS } = await import("../dist/tools.js");
  assert.equal(rpcOut.result.tools.length, TOOLS.length);
  assert.ok(
    rpcOut.result.tools.some((t) => t.name === "market_price"),
    "the price-comparison tool is on the wire too"
  );
});

// HTTP 403 means the endpoint or request shape is wrong -
// retrying cannot heal it. One 403 must fail the call fast (single upstream
// attempt), with a probe hint for the operator.
test("403 fails fast after exactly one attempt with a probe hint", async () => {
  const { divarCall, UpstreamError } = await import("../dist/http.js");
  const orig = globalThis.fetch;
  let attempts = 0;
  globalThis.fetch = async () => {
    attempts++;
    return new Response("forbidden", { status: 403 });
  };
  try {
    const t0 = Date.now();
    await assert.rejects(
      divarCall("GET", "/v8/places/cities/1/districts", undefined, { lane: "search" }),
      (err) => err instanceof UpstreamError && err.status === 403 && /probe/.test(err.message)
    );
    assert.equal(attempts, 1, "403 must not be retried");
    assert.ok(Date.now() - t0 < 500, "403 must not sleep through retry delays");
  } finally {
    globalThis.fetch = orig;
  }
});

test("query strings do not change routes (Node and Worker parity)", async () => {
  const health = await fetch(`${BASE}/health?probe=1`);
  assert.equal(health.status, 200);
  const og = await fetch(`${BASE}/og.png?v=1`);
  assert.equal(og.status, 200);
  const landing = await fetch(`${BASE}/?ref=x`);
  assert.equal(landing.status, 200);
});

test("an oversized POST is answered 413, not a dropped connection", async () => {
  const big = "x".repeat(1_000_001);
  const res = await fetch(`${BASE}/mcp`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: big,
  });
  assert.equal(res.status, 413);
  assert.match(await res.text(), /Body too large/);
  const health = await fetch(`${BASE}/health`);
  assert.equal(health.status, 200, "the server keeps serving after the refusal");
});

test("the upstream stub is genuinely intercepting: the marker row comes back through the full HTTP stack", async () => {
  const res = await rpc({
    jsonrpc: "2.0", id: 5, method: "tools/call",
    params: { name: "search_ads", arguments: { query: "marker-http-probe", city: "tehran" } },
  });
  const rpcOut = await rpcJson(res);
  const data = JSON.parse(rpcOut.result.content[0].text);
  assert.equal(data.items?.[0]?.token, "stubbedTok1", "a token only the preload stub can produce");
});
