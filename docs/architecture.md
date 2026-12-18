# Architecture

How a question becomes an answer, and how the same code runs on Cloudflare Workers and on a local machine.

```mermaid
flowchart LR
    subgraph client [Your machine or browser]
        agent[MCP client / agent]
    end
    subgraph server [divar-mcp]
        transport[Streamable HTTP or stdio]
        tools[7 read-only tools]
        data[taxonomy + filter snapshots]
        cache[short-lived response cache]
    end
    dv[(Divar public web API<br/>api.divar.ir)]
    kenar[(Divar open assets<br/>open-api.divar.ir)]

    agent -->|POST /mcp or stdio| transport
    transport --> tools
    tools --> data
    tools --> cache
    cache -->|HTTPS, paced| dv
    tools -->|brand-model lists, cached 24h| kenar
```

## Request path

1. **Transport.** `src/worker.ts` (Cloudflare Workers) and `src/index.ts` (Node) both build the same MCP server from `src/server.ts`: stateless Streamable HTTP on `POST /mcp`, with stdio for the Node binary when `--http` is not passed. Every POST is self-contained; no session, account or API key exists.
2. **Tools.** `src/tools.ts` exposes the 7 read-only tools and assembles each request from one filter registry (`src/filters.ts`). `src/project.ts` turns Divar's large widget payloads into compact cards and builds the search body; `src/taxonomy.ts` validates category, city and province names against the vendored catalogue; `src/http.ts` is the single paced upstream client.
3. **Upstream calls.** `src/http.ts` paces requests in two lanes: 800 ms between searches and 2 s between ad-detail fetches, with backoff on HTTP 429. One tool call never sleeps more than 12 s through throttles. Each upstream request has a hard timeout, including reading the response body. Cached responses (`src/cache.ts`) live in an in-process Map on Node and in Cloudflare's Cache API on Workers (per colo, shared across isolates); failures are never cached and identical in-flight requests coalesce.
4. **Answer.** Cards are capped (default 10, max 30) and carry the ad URL, price in Toman and honesty flags where a number is not an asking price. Everything the server could not send upstream (a filter a category rejects, an unknown city, an enum value matching no option) is named in the response instead of being dropped in silence.

## Data snapshots

`src/data/` is generated, never edited by hand:

- `categories.ts` - 236 categories (192 terminal leaves) in 10 top-level groups, taken from divar.ir's own navigation tree (membership and display labels) and Divar's open-API asset (parents and alternate labels).
- `cities.ts` - 1177 cities with numeric ids, slugs, Persian names, province parents and the alternate slugs Divar's canonical URLs use.
- `provinces.ts` - 31 provinces; their ids are valid `city_ids` and search the whole province.
- `filter-fields.ts` - 251 filter widgets over 19 leaves: the upstream type and the option list each enum accepts. This is what lets the server resolve `کولر گازی` to `air_conditioner` before anything is sent.

Run `npm run vendor:assets` to rebuild them from the live site. The script is paced and retries when Divar's edge answers with its small (about 27 KB) soft-block page instead of real data. `src/filters.ts` is the single source of truth for which leaf accepts which upstream key and which `search_ads` parameter names map to it; request building, disclosure, `divar_suggest` and the resources all read that one table.

## Rates, caching and limits

- **Public request budget:** 20 requests per minute per client IP on `POST /mcp`, answered with `429` and `retry-after`. The hosted Worker counts it in Cloudflare's rate-limit binding (`[[ratelimits]]` in `wrangler.toml`) shared across isolates of an edge location; an in-code sliding window is the fallback and is the whole guard for a local run or a deployment without the binding.
- **Cache lifetimes:** searches and ad details 10 minutes, city/category/district lists and Kenar model lists 24 hours.
- **Page walks:** Divar serves page N only through the continuation data of pages 1..N-1. For `search_ads`, a `page` walk fetches page 1 plus at most 5 additional new pages (up to 6 live fetches in one call; cached pages are free and let a later call continue the walk); `pages` merges up to 5 pages in one call. `market_price` runs its own walks of up to 4 pages per comparison term, and `get_ads_batch` / `compare_ads` fetch at most 10 / 5 details in one call.

## Privacy and safety

- **Read-only.** No tool can post, message, change or delete anything.
- **No login.** No credentials or cookies are stored or forwarded. Phone numbers need the seller's own login, so this server never has them and never returns them.
- **No user data.** There is no database and no analytics of users. The only state is the short-lived response cache and in-memory per-IP rate-limit counters (60-second windows, never persisted).
- **No affiliation.** Data comes from Divar's public web listings, which are undocumented and can change without notice; this project is not affiliated with or endorsed by Divar.

## Reliability checks

- `npm test` - offline suite with stubbed upstream; includes contract tests for disclosure, price honesty, rate limiting, timeouts, Worker import graph and docs sync.
- `npm run test:live` - paced smoke against the real API through the stdio server.
- `npm run verify:remote` - drives the deployed Worker end-to-end.
- `node scripts/verify-live.mjs` - public verifier (no install needed), also run hourly by GitHub Actions; it compares the live `/health` version with the newest entry in `CHANGELOG.md`.
- `npm run probe` / `npm run probe:filters` / `npm run probe:seller` - verify upstream endpoints and filter keys value-level before wiring changes.
