// divar-mcp (Node): stdio by default, Streamable HTTP with --http.
import { createServer } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { MAX_BODY_BYTES, PORT } from "./config.js";
import { initFixtures } from "./fixtures.js";
import { FONT_BIN } from "./fonts.js";
import { LANDING, MCP_PAGE } from "./landing.js";
import { OG_IMAGE } from "./og-image.js";
import { createRateLimiter, RATE_LIMIT_MESSAGE } from "./ratelimit.js";
import { buildServer, VERSION } from "./server.js";

// Port override for tests/hardened deployments; config PORT stays the default.
const LISTEN_PORT = Number(process.env.PORT) || PORT;

// CORS: browser-based MCP clients (Inspector, web agents) cannot connect
// without it. The endpoint is keyless and read-only, so a permissive
// allow-origin costs nothing - there are no cookies or credentials to leak.
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, mcp-session-id, mcp-protocol-version, authorization",
  "Access-Control-Max-Age": "86400",
};

export function corsPreflight(res: import("node:http").ServerResponse): void {
  res.writeHead(204, CORS_HEADERS);
  res.end();
}

// CORS must ride the same writeHead the SDK uses - merging before send -
// and SSE responses get an explicit charset so naive clients (PowerShell)
// keep Persian titles intact. Parity with worker.ts.
export function augmentHeaders(headers: Record<string, string>): Record<string, string> {
  const out = { ...CORS_HEADERS, ...headers };
  const ct = out["content-type"];
  if (typeof ct === "string" && ct.includes("text/event-stream") && !ct.includes("charset")) {
    out["content-type"] = `${ct}; charset=utf-8`;
  }
  return out;
}

async function main() {
  // Recorded-upstream mode for offline demos (DIVAR_FIXTURES=<file|dir>);
  // a no-op unless the env var is set.
  initFixtures();
  if (process.argv.includes("--http")) {
    // Stateless: every POST is self-contained. The SDK requires a fresh
    // transport (and therefore a fresh Server) per request.
    // Same abuse guard as the Worker edge: 20 req/min per IP is ~3x a normal
    // agent session, so ordinary use never notices it.
    const checkRateLimit = createRateLimiter();
    const http = createServer((req, res) => {
      // Match the Worker's routing: match on pathname, ignoring query strings.
      const pathname = new URL(req.url || "/", "http://localhost").pathname;
      if (req.method === "OPTIONS") {
        corsPreflight(res);
      } else if (req.method === "POST" && pathname === "/mcp") {
        const verdict = checkRateLimit(req.socket.remoteAddress ?? "unknown");
        if (!verdict.allowed) {
          res
            .writeHead(429, augmentHeaders({
              "content-type": "application/json; charset=utf-8",
              "retry-after": String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))),
            }))
            .end(JSON.stringify({ error: RATE_LIMIT_MESSAGE }));
          return;
        }
        const chunks: Buffer[] = [];
        let byteLength = 0;
        let tooBig = false;
        req.on("data", (c: Buffer | string) => {
          if (tooBig) return;
          const buf = Buffer.isBuffer(c) ? c : Buffer.from(c);
          byteLength += buf.length;
          // Unbounded bodies OOM the process before routing runs. Count raw
          // bytes and keep chunks as Buffers: decoding each chunk separately
          // would split a multi-byte Persian character across two chunks.
          if (byteLength > MAX_BODY_BYTES) {
            tooBig = true;
            chunks.length = 0;
            // Do not destroy the socket before the response is flushed: the
            // client would see a connection reset instead of the 413. Close
            // the connection after this reply and swallow the rest of the body.
            if (!res.headersSent) {
              res
                .writeHead(413, augmentHeaders({ "content-type": "text/plain; charset=utf-8", "connection": "close" }))
                .end("Body too large");
            }
            return;
          }
          chunks.push(buf);
        });
        req.on("end", async () => {
          if (tooBig || res.writableEnded) return;
          const body = Buffer.concat(chunks).toString("utf8");
          let parsed: unknown;
          try {
            parsed = body ? JSON.parse(body) : undefined;
          } catch {
            if (!res.headersSent) res.writeHead(400, augmentHeaders({ "content-type": "text/plain; charset=utf-8" })).end("Bad request: invalid JSON");
            return;
          }
          const reqServer = buildServer();
          const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
          try {
            await reqServer.connect(transport);
            // The SDK writes its own headers; withCors must ride the same
            // writeHead, not after it - hence merge-before-send everywhere.
            const origWriteHead = res.writeHead.bind(res);
            (res as any).writeHead = (code: number, headers: any = {}) =>
              typeof headers === "object" && !Array.isArray(headers)
                ? origWriteHead(code, augmentHeaders(headers))
                : origWriteHead(code, headers);
            await transport.handleRequest(req, res, parsed as any);
          } catch {
            if (!res.headersSent) res.writeHead(400, augmentHeaders({ "content-type": "text/plain; charset=utf-8" })).end("Bad request");
          } finally {
            try { await transport.close(); } catch { /* ignore */ }
            try { await reqServer.close(); } catch { /* ignore */ }
          }
        });
      } else if (req.method === "GET" && pathname === "/health") {
        // Same body as the Worker: ok + service + version.
        res
          .writeHead(200, augmentHeaders({ "content-type": "application/json" }))
          .end(JSON.stringify({ ok: true, service: "divar-mcp", version: VERSION }));
      } else if (req.method === "GET" && pathname === "/mcp") {
        // Same rule as worker.ts: the transport is GET-stream-or-405, and a
        // browser is the only client that asks for text/html. Answering 200
        // with HTML here is what made the hosted worker burn its quota -
        // the SDK reads it as a stream that opened and ended, and reschedules
        // a reconnect forever.
        const accept = String(req.headers.accept || "").toLowerCase();
        if (accept.includes("text/html") && !accept.includes("text/event-stream")) {
          res
            .writeHead(200, augmentHeaders({ "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" }))
            .end(MCP_PAGE);
        } else {
          res
            .writeHead(405, augmentHeaders({ "allow": "POST", "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }))
            .end("Method Not Allowed: this server is stateless, POST to /mcp.");
        }
      } else if (req.method === "GET" && pathname === "/og.png") {
        // Parity with the Worker: the landing page's share card.
        res
          .writeHead(200, augmentHeaders({ "content-type": "image/png", "cache-control": "public, max-age=86400" }))
          .end(Buffer.from(OG_IMAGE));
      } else if (req.method === "GET" && /^\/vazirmatn-\d{3}\.woff2$/.test(pathname)) {
        // Parity with the Worker: the landing page links these files, so a
        // local --http run must serve them too (it used to 404 them).
        const weight = Number(pathname.match(/(\d{3})/)![1]);
        const font = FONT_BIN[weight];
        if (font) {
          res
            .writeHead(200, augmentHeaders({ "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" }))
            .end(Buffer.from(font));
        } else {
          res.writeHead(404, augmentHeaders({ "content-type": "text/plain; charset=utf-8" })).end("Not found.");
        }
      } else if (req.method === "GET" && pathname === "/") {
        // Parity with the Worker: a human-visible landing page.
        res
          .writeHead(200, augmentHeaders({ "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" }))
          .end(LANDING);
      } else {
        res.writeHead(404, augmentHeaders({ "content-type": "text/plain; charset=utf-8" })).end("Not found. POST /mcp for MCP, GET /health for health.");
      }
    });
    // Loopback by default: the transport is keyless and CORS-open, so a local
    // run should not expose itself to the whole LAN (or to a browser's
    // DNS-rebinding tricks). Set HOST=0.0.0.0 explicitly to share it.
    const HOST = process.env.HOST || "127.0.0.1";
    http.listen(LISTEN_PORT, HOST, () => console.error(`divar-mcp HTTP on http://${HOST}:${LISTEN_PORT}/mcp`));
  } else {
    await buildServer().connect(new StdioServerTransport());
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
