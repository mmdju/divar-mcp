# Security policy

Divar MCP is a read-only public service. There is nothing to log in to and no user data is stored.

- All 7 tools are read-only. No tool can create, change, delete or publish anything.
- No API keys are needed to use the hosted endpoint.
- Nothing is persisted server-side. The only state is a short-lived response cache (in-process on Node; Cloudflare's Cache API, per colo and shared across isolates, on the hosted Worker) and in-memory per-IP rate-limit counters (60-second windows, never persisted).
- Phone numbers need the seller's own login. This server never logs in and never returns them; `contact_uuid` is never returned either.
- Request bodies on `POST /mcp` are capped at 1 MB (`content-length` checked at the edge, raw bytes counted on the Node transport) and the endpoint is rate limited (below).
- Data comes from Divar's public web listings, which are undocumented and can change without notice. This project is not affiliated with or endorsed by Divar.

## Rate limiting (fair use)

`POST /mcp` has a per-IP budget of **20 requests per 60 seconds**. Over the limit the server answers `429` with a `retry-after` header (seconds).

1. **At the edge, on the hosted deployment:** Cloudflare's rate-limit binding (`[[ratelimits]]` in `wrangler.toml`, key = client IP) counts every POST. Its counter is shared by the isolates of an edge location, so a burst cannot get around it by landing on different isolates.
2. **In the server code, wherever it runs:** the same budget as an in-code sliding window held in memory. It is the whole guard for a local run (`node dist/index.js --http`) and for a deployment made from source without the binding, and it is the fallback if the edge counter itself fails.

`/health`, `/` and `OPTIONS` preflights are not counted.

Notes:

- 20 a minute is roughly three times what an ordinary agent session uses (upstream requests are paced near one tool call a second). Ordinary use never notices it; bursts of parallel tool calls can.
- If you are rate limited, wait until `retry-after` says you may return. Hammering while refused only keeps the counter up.
- **A third `429` exists that neither counter produces:** Cloudflare's platform can refuse the whole Worker briefly with a plain-text body (`error code: 1027`), no `retry-after`, on every path including `/health`. It does not come from this code. If you hit it, wait a few minutes and retry once. The lever lives in the Cloudflare dashboard (account → Security / Logs for this Worker), not in this repository.
- The edge counter is per edge location rather than one global number, which is enough: a client's calls land in the same place. A deployment behind its own domain can add a third layer with a dashboard Rate Limiting rule; the hosted `*.workers.dev` endpoint cannot carry one because its zone belongs to Cloudflare.

## CORS

The endpoint is keyless and read-only, so it answers with `Access-Control-Allow-Origin: *` and handles `OPTIONS` preflights. There are no cookies or credentials to leak, and browser-based MCP clients need this to connect.

## Reporting a vulnerability

Please do not open a public issue. Report privately through the
[Security tab](../../security/advisories/new)
(Advisories → Report a vulnerability).
