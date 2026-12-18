# Divar MCP - Classifieds intelligence for AI agents

![Divar MCP banner](assets/divar-mcp.png)

A public MCP server that gives AI agents real Divar knowledge: search **Iran's largest classifieds**, prices in Toman, categories, neighbourhoods and provinces, property filters, car and phone specs, ad details, side-by-side comparisons and a live price verdict. **Read-only, no key needed, no login, no phone numbers.**

**Live endpoint:** `https://divar-mcp.mmdju2.workers.dev/mcp` (Streamable HTTP, stateless)

**[نسخهٔ فارسی](README_FA.md)** · **[Examples](examples/sample-calls.md)** · **[Tool reference](docs/tools.md)** · **[Architecture](docs/architecture.md)** · **[Changelog](CHANGELOG.md)** · **[Security](SECURITY.md)**

## What you can ask

- "پراید زیر ۳۰۰ میلیون چیه؟"
- "یه آپارتمان دوخوابه برای اجاره تو تهران می‌خوام، پارکینگ هم داشته باشه"
- "قیمت هر متر آپارتمان سه‌خوابه تو منطقه ۵ چنده؟"
- "از این دو تا ۲۰۷ کدوم به صرفه‌تره؟"
- "این گوشی ۲۰ میلیون می‌ارزه؟"

The agent turns the question into real Divar category slugs, city and district ids, and verified filters, then returns compact cards with the ad URL.

## Tools (7)

| Tool | What it answers |
|---|---|
| `divar_suggest` | Vague wording to category slugs, city and district ids - all **236 categories**, **1177 cities** and **31 provinces** |
| `search_ads` | Free text plus city/cities, category, districts, price, photo/video, sort, exchange and seller filters; compact cards |
| `ad_details` | One ad in full: price, specs, amenities, condition scores, photos, tags, map, expiry, chat flag, seller type |
| `get_ads_batch` | Shortlist cards for up to 10 tokens with the same decision facts |
| `compare_ads` | 2 to 5 ads: price spread, only the specs that differ, and both readings of the set median |
| `find_best_value` | "Best X under Y Toman" - picks ranked by what the budget reaches, judged against the uncapped market |
| `market_price` | "Is this price normal?" - median and quartiles of a live sample, with exclusions stated |

Every tool is read-only (`readOnlyHint: true`) and needs no credentials. MCP **prompts** (`compare-ads`, `best-under-budget`) and **resources** (`divar://cities`, `divar://cities-fa`, `divar://categories`, `divar://category-filters`, `divar://category-filters/{slug}`) ride along as reference data.

## Connect in 30 seconds

Any MCP client, one URL. For Cline, Cursor or Claude Desktop (`mcp.json` style):

```json
{
  "mcpServers": {
    "divar": { "url": "https://divar-mcp.mmdju2.workers.dev/mcp" }
  }
}
```

If your client uses another shape for remote servers (`"type": "streamableHttp"` or a `url` field), keep the same URL. Browser-based MCP clients also work: the endpoint answers CORS preflights (`OPTIONS /mcp`).

## Filters wired in 0.11.0

Every filter below was tested against the live Divar endpoint with a value-level probe (two disjoint windows must return two different pages, or an unknown enum value must return HTTP 400) before it was wired.

- **Property rent**: `apartment-rent`, `house-villa-rent`, `office-rent`, `shop-rent`, `commercial-rent`, `industry-agriculture-business-rent` and the `residential-rent` parent. Size, rooms, deposit and monthly rent, verified amenities, seller type and building facts where the leaf accepts them.
- **Property sale**: `apartment-sell`, `house-villa-sell`, `residential-sell`, `commercial-sell`, `office-sell`, `shop-sell`, `plot-old`, `industry-agriculture-business-sell`. **Price per square metre** (`min_price_per_sqm_toman` / `max_price_per_sqm_toman`) works on every sale leaf above; building facts apply where the leaf supports them (all on `apartment-sell`, all but tower facts on `house-villa-sell`, age + floor on `office-sell`, age on `shop-sell` and `industry-agriculture-business-sell`); **deed type** (`deed_type`: تک‌برگ / منگوله‌دار / قول‌نامه‌ای / سایر) is only on `apartment-sell` and `house-villa-sell`.
- **Cars** (`light`): mileage, body type, colour, fuel, gearbox, chassis / motor / body condition, manufacturer origin, insurance months, model year, instalment, seller type (personal or نمایشگاه) and exchange.
- **Phones (`mobile-phones`)**: model, condition, storage, RAM, colour, SIM slots, instalment, **originality** (`اصل` / `غیر اصل`), seller type, exchange and sort. **Tablets (`mobile-tablet`)**: condition, seller type, exchange and sort.
- **Any filter a leaf cannot carry is disclosed** in `filters_not_applied` under the parameter name you used, never dropped in silence. `divar_suggest` returns `category_filters` in the same caller-facing vocabulary.

## Honest data rules

- **All prices are in Toman** (1 Toman = 10 Rials). Negotiable ads have `price_toman: null`, never 0.
- **Not every number in a price field is a price.** A seller who will not publish one may type `۱,۰۰۰ تومان` or a repeated digit. Those ads stay in every list, labelled with `price_is_placeholder`, `price_note` and `price_reading` (what fired, how strong it is, and for market signals the median, sample size and 5% threshold behind it). They never set a median or a cheapest price while enough honestly priced ads remain: at least 2 in `compare_ads`, at least 5 in `market_price`, and at least 4 on a `market_scale` page. A thinner sample keeps them in the maths and the response says so.
- **A rent ad has two numbers.** `price_toman` is the monthly rent and `deposit_toman` (ودیعه) rides beside it, each with its own honesty flag when that line is itself a placeholder. A room in a shared home (`همخونه` / `هماتاقی` / `اجاره اتاق` / `اتاق از واحد` / `اتاق مجرد`) carries `shared_housing`; a room's price is not a flat's rent and is left out of a rent median while at least five whole units remain.
- **Results are capped** (default 10, max 30); `page` goes to max 50 and `pages` merges up to 5 pages in one call. One deep-page call fetches page 1 plus at most 5 additional new pages; cached pages are free. Deeper walks are bounded and say where they stopped.
- **Unknown input is never silent.** An unknown city is refused with the nearest real names; an unknown category is named in `filters_not_applied` (unless it was the only search term, when the call is refused and the refusal names it); an enum value that matches no option is returned with `options_note` listing what would work.
- **`market_price` is not an appraisal.** It is the median of the ads this call fetched, with the sample size, every cut in `sample_views` when more than one reading applies, and what it does not control for.

## Privacy

Phone numbers need the seller's own login. This server never logs in, never asks for credentials and never returns a `phone`, `mobile` or `contact_number` field. Ads are linked, not contacted: the user opens the ad URL and talks to the seller directly. No user data is stored; the only state is a short-lived response cache (10 minutes for searches and ads, 24 hours for city/category lists and model lists) and in-memory rate-limit counters (60 seconds per IP, never persisted).

## Data source

Divar's public web listings (`api.divar.ir`, undocumented and changeable without notice). This project is not affiliated with, endorsed by, or operated by Divar.

## Run it yourself

Requires Node.js 20 or newer.

```bash
npm install
npm run build
node dist/index.js            # stdio server for local MCP clients
node dist/index.js --http     # Streamable HTTP on http://localhost:3001/mcp (health at /health)
```

Use an absolute path in your client config; agents do not share your shell working directory:

```json
{
  "mcpServers": {
    "divar": {
      "command": "node",
      "args": ["/absolute/path/to/divar-mcp/dist/index.js"]
    }
  }
}
```

The Node HTTP transport mirrors the Worker routes: `/mcp`, `/health`, `/` (landing page), `/og.png` and the font files. It binds to `127.0.0.1` by default; set `HOST=0.0.0.0` when you intentionally want other machines on your network to reach it. To deploy your own Worker, replace `account_id` in `wrangler.toml` with your Cloudflare account id (or run `npx wrangler login` and follow its prompt) and run `npx wrangler deploy`. The repository's `wrangler.toml` points at the maintainer's account because that is where the hosted copy runs.

## Check it

```bash
npm run typecheck   # tsc --noEmit
npm test            # build + offline test suite
npm run eval        # deterministic QA checks over the MCP surface
npm run fuzz        # junk-input matrix (offline, upstream stubbed)
npm run test:live   # paced live smoke against the real API (~60s)
npm run verify:remote  # drive the deployed worker end-to-end
node scripts/verify-live.mjs  # public live verifier (no install needed)
```

`node scripts/verify-live.mjs` speaks Streamable HTTP to the live endpoint, checks all 7 tools, the honest-data contract, error paths and that the live version matches the newest entry in [CHANGELOG.md](CHANGELOG.md). The same script runs hourly in CI: [![Live verify](https://github.com/mmdju/divar-mcp/actions/workflows/verify.yml/badge.svg)](https://github.com/mmdju/divar-mcp/actions/workflows/verify.yml).

## Project layout

| Path | What it holds |
|---|---|
| `src/` | Worker + Node server (TypeScript, no runtime dependencies beyond the MCP SDK and fa-text-utils) |
| `src/data/` | Generated snapshots: 236 categories, 1177 cities, 31 provinces, 251 filter widgets over 19 leaves |
| `scripts/` | Probes, data refresh, live smoke, deployed-worker verifier and the public live verifier |
| `docs/` | Tool reference, architecture notes and TypeScript card types |
| `examples/` | Copy-paste sample flows, a Python client and an `mcp.json` snippet |
| `tests/` | Offline test suite (`node --test`) |

## License

MIT. See [LICENSE](LICENSE). The licence covers the code in this repository; the ad data belongs to Divar and its users. The landing page's Vazirmatn font files (`assets/vazirmatn-*.woff2`) are by Saber Rastikerdar under the SIL Open Font License 1.1 (see `assets/OFL-Vazirmatn.txt`).
