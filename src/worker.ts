// divar-mcp (Cloudflare Workers): stateless Streamable HTTP at /mcp.
// Keyless, so there is nothing to wire per request beyond a fresh Server.
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { configureCache } from "./cache.js";
import { LANDING, MCP_PAGE } from "./landing.js";
import { OG_IMAGE } from "./og-image.js";
import { FONT_BIN } from "./fonts.js";
import { MAX_BODY_BYTES, RATE_LIMIT_WINDOW_MS } from "./config.js";
import { createRateLimiter, RATE_LIMIT_MESSAGE } from "./ratelimit.js";
import { buildServer, VERSION } from "./server.js";

// Inbound bodies past the cap are refused before the SDK parses them - the
// same ceiling index.ts enforces on its stream, applied to the one header the
// edge can read without consuming the body. A missing header (chunked upload)
// is skipped: the SDK still owns that path, and the rate limiter bounds it.
export function bodyTooLarge(contentLength: string | null): boolean {
  const n = Number(contentLength);
  return Number.isFinite(n) && n > MAX_BODY_BYTES;
}

// A content-length header is only a hint: a chunked upload has none (or a
// lying one). The whole body is counted as it streams so the cap holds either
// way; once past it the rest is cancelled and 413 is the answer.
type BodyRead = { ok: true; bytes: Uint8Array } | { ok: false; tooLarge: boolean };

async function readBodyWithinLimit(req: Request, max: number): Promise<BodyRead> {
  if (!req.body) return { ok: true, bytes: new Uint8Array(0) };
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value || value.byteLength === 0) continue;
      total += value.byteLength;
      if (total > max) {
        try {
          await reader.cancel();
        } catch {
          /* ignore */
        }
        return { ok: false, tooLarge: true };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, tooLarge: false };
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}

// Per-colo response cache via the Cache API (no binding needed). Cuts 429s
// and cold-start latency when isolates share a colo; the honesty rules
// (TTL, failures-not-cached, coalescing) live in cache.ts and are identical
// to the Node Map backend. Falls back to the in-process Map outside Workers.
configureCache({ cloudflareCache: true });

// Parity with index.ts: browser MCP clients need CORS, and the endpoint is
// keyless read-only, so a permissive allow-origin leaks nothing.
const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "content-type, mcp-session-id, mcp-protocol-version, authorization",
  "Access-Control-Max-Age": "86400",
};

function withCors(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) if (!headers.has(k)) headers.set(k, v);
  return new Response(res.body, { status: res.status, headers });
}

// The Cloudflare counter the hosted deployment carries (`[[ratelimits]]` in
// wrangler.toml): shared by every isolate of an edge location, where the window
// below only ever sees one isolate.
interface RateLimitBinding {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  MCP_RATE_LIMITER?: RateLimitBinding;
}

// Per-isolate, in code - so a deployment made from this source is guarded even
// with no binding, and the Node `--http` transport shares the same budget.
const checkRateLimit = createRateLimiter();

// One budget, two counters: the binding when the deployment has it, the window
// when it does not (a source deploy, local dev) or when the binding itself
// fails - a guard that breaks the service it guards is worse than no guard.
async function rateVerdict(
  env: Env | undefined,
  ip: string
): Promise<{ allowed: boolean; retryAfterMs: number }> {
  const limiter = env?.MCP_RATE_LIMITER;
  if (limiter) {
    try {
      const { success } = await limiter.limit({ key: ip || "unknown" });
      // The binding reports a verdict, not a clock: it counts the window in
      // RATE_LIMIT_WINDOW_MS, and that is what retry-after promises.
      return { allowed: success, retryAfterMs: RATE_LIMIT_WINDOW_MS };
    } catch {
      /* fall through to the in-isolate window */
    }
  }
  return checkRateLimit(ip || "unknown");
}

export default {
  async fetch(req: Request, env?: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }
    if (req.method === "POST" && url.pathname === "/mcp") {
      if (bodyTooLarge(req.headers.get("content-length"))) {
        return withCors(new Response("Body too large", { status: 413, headers: { "content-type": "text/plain; charset=utf-8" } }));
      }
      // Rate limit first: a client over its budget must not cost us a body
      // read, and the decision does not depend on the payload.
      const verdict = await rateVerdict(env, req.headers.get("cf-connecting-ip") ?? "unknown");
      if (!verdict.allowed) {
        try { await req.body?.cancel(); } catch { /* ignore */ }
        return withCors(
          new Response(JSON.stringify({ error: RATE_LIMIT_MESSAGE }), {
            status: 429,
            headers: {
              "content-type": "application/json; charset=utf-8",
              "retry-after": String(Math.max(1, Math.ceil(verdict.retryAfterMs / 1000))),
            },
          })
        );
      }
      const read = await readBodyWithinLimit(req, MAX_BODY_BYTES);
      if (!read.ok) {
        return withCors(
          new Response(read.tooLarge ? "Body too large" : "Bad request", {
            status: read.tooLarge ? 413 : 400,
            headers: { "content-type": "text/plain; charset=utf-8" },
          })
        );
      }
      const server = buildServer();
      const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      try {
        await server.connect(transport);
        // The body was consumed above to enforce the cap: rebuild the request
        // from the buffered bytes. content-length is dropped so the platform
        // recomputes it from the actual body.
        const headers = new Headers(req.headers);
        headers.delete("content-length");
        const body = read.bytes.byteLength
          ? (read.bytes.buffer as ArrayBuffer).slice(read.bytes.byteOffset, read.bytes.byteOffset + read.bytes.byteLength)
          : undefined;
        const buffered = new Request(req.url, { method: "POST", headers, ...(body ? { body } : {}) });
        const res = await transport.handleRequest(buffered);
        // Plain text/event-stream decodes as latin-1 in naive clients
        // (PowerShell included) - the charset keeps Persian titles intact.
        const ct = res.headers.get("content-type") || "";
        if (ct.includes("text/event-stream") && !ct.includes("charset")) {
          const headers = new Headers(res.headers);
          headers.set("content-type", `${ct}; charset=utf-8`);
          return withCors(new Response(res.body, { status: res.status, headers }));
        }
        return withCors(res);
      } catch (err) {
        // SDK parses the body itself; surface the cause in logs
        // (Workers-safe: no node: imports) and always close both.
        console.error("divar-mcp /mcp error:", err instanceof Error ? err.message : String(err));
        try { await transport.close(); } catch { /* ignore */ }
        try { await server.close(); } catch { /* ignore */ }
        return withCors(new Response("Bad request", { status: 400 }));
      }
    }
    if (req.method === "GET" && url.pathname === "/mcp") {
      // The transport rule: GET on the MCP endpoint either streams
      // `text/event-stream` or answers 405 - anything else is wrong
      // (modelcontextprotocol.io, "Listening for Messages from the Server").
      //
      // This used to be 200 + HTML, which a client does not read as an error -
      // it reads it as a stream that opened and immediately ended. The official
      // TypeScript SDK takes 200 as success, hands the HTML to an SSE parser
      // that discards every line, watches the reader finish, and schedules a
      // reconnect with its attempt counter hard-coded to 0 - so `maxRetries: 2`
      // never applies. One GET a second per client session, for as long as the
      // process lives: 213,220 requests on 2026-10-08 and 183,264 on 2026-10-11,
      // all of this account's 100,000/day. Caching never could have helped -
      // there is no edge cache in front of workers.dev, and a cache hit would
      // have been billed anyway. Every known client stops cleanly on 405; the
      // SDK handles it with `return` and the comment "This is an expected case
      // that should not trigger an error".
      //
      // A browser is the one client that asks for text/html, and it still gets
      // the page.
      const accept = (req.headers.get("accept") || "").toLowerCase();
      if (accept.includes("text/html") && !accept.includes("text/event-stream")) {
        return withCors(new Response(MCP_PAGE, {
          headers: {
            "content-type": "text/html; charset=utf-8",
            "cache-control": "public, max-age=300",
          },
        }));
      }
      return withCors(new Response("Method Not Allowed: this server is stateless, POST to /mcp.", {
        status: 405,
        headers: {
          allow: "POST",
          "content-type": "text/plain; charset=utf-8",
          "cache-control": "no-store",
        },
      }));
    }
    if (req.method === "GET" && url.pathname === "/health") {
      // The version is part of health on purpose: the docs advertise the
      // version the CHANGELOG names, so a deployment that lags the repo
      // must be visible to a single curl (and to scripts/verify-live.mjs)
      // instead of only to an MCP initialize handshake.
      return withCors(Response.json({ ok: true, service: "divar-mcp", version: VERSION }));
    }
    if (req.method === "GET" && url.pathname === "/og.png") {
      return withCors(new Response(OG_IMAGE.buffer as ArrayBuffer, { headers: { "content-type": "image/png", "cache-control": "public, max-age=86400" } }));
    }
    var font = url.pathname.match(/^\/vazirmatn-(\d{3})\.woff2$/);
    if (req.method === "GET" && font && FONT_BIN[Number(font[1])]) {
      return withCors(new Response(FONT_BIN[Number(font[1])].buffer as ArrayBuffer, { headers: { "content-type": "font/woff2", "cache-control": "public, max-age=31536000, immutable" } }));
    }
    if (req.method === "GET" && (url.pathname === "/" || url.pathname === "")) {
      return withCors(new Response(LANDING, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } }));
    }
    return withCors(new Response("Not found. POST /mcp for MCP.", { status: 404 }));
  },
};
