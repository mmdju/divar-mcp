// /health must announce the version the docs advertise.
//
// The hosted worker sat at 0.3.1 while package.json, server.ts and the public
// CHANGELOG said 0.4.0, and nothing noticed: the version only appeared inside
// an MCP initialize handshake. Both transports report it in /health now, so
// one curl - and scripts/verify-live.mjs - catches a deployment that lags the
// repo.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { VERSION } from "../dist/server.js";
import { MAX_BODY_BYTES } from "../dist/config.js";
import worker, { bodyTooLarge } from "../dist/worker.js";

// The public changelog may live in this same repo (open-source layout) or in
// the sibling public clone while the source is private. The private
// changelog's dated headings do not count: pick the first file whose top
// heading is a release version.
const CHANGELOGS = [
  new URL("../CHANGELOG.md", import.meta.url),
  new URL("../../divar-mcp-public/CHANGELOG.md", import.meta.url),
  new URL("../divar-mcp-public/CHANGELOG.md", import.meta.url),
];
const CHANGELOG = CHANGELOGS.find(
  (u) => existsSync(u) && /^## (\d+\.\d+\.\d+)/m.test(readFileSync(u, "utf8"))
);

test("the Worker's /health carries the server version and CORS", async () => {
  const res = await worker.fetch(new Request("https://divar-mcp.example/health"));
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.deepEqual(await res.json(), { ok: true, service: "divar-mcp", version: VERSION });
});

test("the version health reports is the one package.json ships", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(VERSION, pkg.version);
});

test("the public CHANGELOG leads with the version this build reports", { skip: !CHANGELOG }, () => {
  const newest = readFileSync(CHANGELOG, "utf8").match(/^## (\d+\.\d+\.\d+)/m)?.[1];
  assert.equal(newest, VERSION, "docs must not advertise a release this build does not report");
});

// The transport rule: GET on the MCP endpoint streams `text/event-stream` or
// answers 405 - nothing else. Answering 200 + HTML did not read as an error to
// a client, it read as a stream that opened and immediately ended, and the
// official TypeScript SDK reconnects to that forever with its attempt counter
// pinned at 0: 213,220 requests on 2026-10-08 and 183,264 on 2026-10-11, past
// this plan's 100,000/day. The 405 is the fix, so the 405 is the test.
test("GET /mcp refuses a stream request the way the transport spec asks", async () => {
  const stream = await worker.fetch(
    new Request("https://divar-mcp.example/mcp", { headers: { accept: "text/event-stream" } })
  );
  assert.equal(stream.status, 405, "an SSE client must be turned away, not fed HTML");
  assert.equal(stream.headers.get("allow"), "POST");
  assert.equal(stream.headers.get("cache-control"), "no-store");
  assert.equal(stream.headers.get("access-control-allow-origin"), "*");

  // No Accept header at all: curl, a bot, and the polling clients that send */*.
  const bare = await worker.fetch(new Request("https://divar-mcp.example/mcp"));
  assert.equal(bare.status, 405, "a client that never asked for HTML must not get HTML");
});

test("the MCP page is still there for a browser, cacheable and font-free", async () => {
  const res = await worker.fetch(
    new Request("https://divar-mcp.example/mcp", { headers: { accept: "text/html,application/xhtml+xml" } })
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  assert.match(res.headers.get("cache-control") || "", /public, max-age=\d+/, "the page must stay cacheable");
  const body = await res.text();
  assert.ok(body.length < 60_000, `GET /mcp is ${body.length} bytes - the fonts belong at /vazirmatn-*.woff2`);
  assert.ok(!body.includes("base64,d09GMg"), "the page must link the fonts, not embed them");
  assert.match(body, /\/vazirmatn-\d{3}\.woff2/);
});

test("the fonts the MCP page links are actually served", async () => {
  for (const weight of [400, 500, 700, 800]) {
    const res = await worker.fetch(new Request(`https://divar-mcp.example/vazirmatn-${weight}.woff2`));
    assert.equal(res.status, 200, `vazirmatn-${weight}.woff2`);
    assert.equal(res.headers.get("content-type"), "font/woff2");
  }
});

// The edge can read one header without consuming the body: content-length.
// A body past the cap is refused before the SDK parses it - parity with the
// local transport, which watches the stream against the same ceiling.
test("a POST body over the cap is refused 413 before parsing", async () => {
  const res = await worker.fetch(
    new Request("https://divar-mcp.example/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", "content-length": String(MAX_BODY_BYTES + 1) },
      body: "x",
    })
  );
  assert.equal(res.status, 413);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("bodyTooLarge skips an absent or within-cap header", () => {
  assert.equal(bodyTooLarge(null), false, "chunked uploads are measured while streaming");
  assert.equal(bodyTooLarge("abc"), false);
  assert.equal(bodyTooLarge(String(MAX_BODY_BYTES)), false, "exactly at the cap is fine");
  assert.equal(bodyTooLarge(String(MAX_BODY_BYTES + 1)), true);
});

test("the Worker caps a chunked POST body that carries no content-length", async () => {
  const big = new Uint8Array(MAX_BODY_BYTES + 16);
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(big);
      c.close();
    },
  });
  const req = new Request("https://divar-mcp.example/mcp", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: stream,
    duplex: "half",
  });
  assert.equal(req.headers.get("content-length"), null, "the test must not send a length hint");
  const res = await worker.fetch(req);
  assert.equal(res.status, 413);
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
});

test("a chunked JSON-RPC POST under the cap still reaches the transport", async () => {
  const payload = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" });
  const stream = new ReadableStream({
    start(c) {
      c.enqueue(new TextEncoder().encode(payload));
      c.close();
    },
  });
  const req = new Request("https://divar-mcp.example/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
    body: stream,
    duplex: "half",
  });
  const res = await worker.fetch(req);
  assert.equal(res.status, 200);
  const text = await res.text();
  assert.match(text, /"result":\{\}/);
});
