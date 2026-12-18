// Exercises the DEPLOYED worker end-to-end over Streamable HTTP.
// Run: node scripts/verify-remote.mjs [url]
// Default url: the production worker.
//
// Why a separate script from test-client.mjs: that one drives dist/index.js over
// stdio and only proves the code is right. This one proves the thing people
// actually connect to is reachable, wakes up, and answers the same way.
// Output is ASCII-only on purpose: PowerShell mangles Persian, and a check
// nobody can read is not a check.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const URL_ = process.argv[2] || "https://divar-mcp.mmdju2.workers.dev/mcp";
const EXPECTED = [
  "divar_suggest",
  "search_ads",
  "ad_details",
  "get_ads_batch",
  "compare_ads",
  "find_best_value",
  "market_price",
];

let passed = 0;
let failed = 0;
const check = (name, cond, detail = "") => {
  if (cond) {
    passed++;
    console.log(`PASS  ${name}${detail ? "  " + detail : ""}`);
  } else {
    failed++;
    console.log(`FAIL  ${name}${detail ? "  " + detail : ""}`);
  }
};

// Tool results arrive as a text block holding JSON; error results hold prose.
const payload = (res) => {
  const text = res?.content?.[0]?.text || "";
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};

const client = new Client({ name: "remote-verify", version: "1.0.0" }, { capabilities: {} });
await client.connect(new StreamableHTTPClientTransport(new URL(URL_)));
console.log(`target: ${URL_}`);

const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check("tools/list returns 7 tools", tools.length === 7, `got ${tools.length}`);
check(
  "tool names match",
  JSON.stringify(names) === JSON.stringify([...EXPECTED].sort()),
  names.join(",")
);
check(
  "every tool has a description",
  tools.every((t) => typeof t.description === "string" && t.description.length > 40)
);

const suggest = payload(await client.callTool({ name: "divar_suggest", arguments: { query: "apartment" } }));
check("divar_suggest answers", !!suggest);
check("divar_suggest returns categories", Array.isArray(suggest?.categories) && suggest.categories.length > 0);
check("divar_suggest returns cities without Persian labels", Array.isArray(suggest?.cities) && !("name_fa" in (suggest.cities[0] || {})));

const search = payload(
  await client.callTool({ name: "search_ads", arguments: { query: "pride", city: "tehran", limit: 3 } })
);
const items = search?.items || [];
check("search_ads returns items", items.length > 0, `items=${items.length}`);
check("cards carry a token and an ad url", items.every((i) => i.token && String(i.url).startsWith("https://divar.ir/v/")));
check(
  "price is Toman or explicitly negotiable",
  items.every((i) => i.price_toman === null || (typeof i.price_toman === "number" && i.price_toman > 0))
);
check("page reports more pages when they exist", search?.has_next_page === true);
check("no phone field anywhere in a search result", !/"(phone|mobile|contact_number)"/.test(JSON.stringify(search)));

const token = items[0].token;
const details = payload(await client.callTool({ name: "ad_details", arguments: { token } }));
check("ad_details answers", !!details, `token=${token}`);
check("ad_details has no phone field", !/"(phone|mobile|contact_number)"/.test(JSON.stringify(details)));
check("ad_details returns a url back to divar", String(details?.url || "").startsWith("https://divar.ir/v/"));

const second = items[1]?.token;
const batch = payload(
  await client.callTool({ name: "get_ads_batch", arguments: { tokens: [token, second, "zzzzzzzz"].filter(Boolean) } })
);
check("get_ads_batch returns the live ads", Array.isArray(batch?.items) && batch.items.length >= 1);
check(
  "get_ads_batch reports dead tokens instead of failing",
  Array.isArray(batch?.missing_tokens) && batch.missing_tokens.includes("zzzzzzzz")
);

if (second) {
  const cmp = payload(await client.callTool({ name: "compare_ads", arguments: { tokens: [token, second] } }));
  check("compare_ads answers for two ads", !!cmp && !cmp.error);
}

const best = payload(
  await client.callTool({ name: "find_best_value", arguments: { query: "pride", budget_toman: 300000000, city: "tehran" } })
);
check("find_best_value answers", !!best);
check(
  "find_best_value respects the budget",
  Array.isArray(best?.picks) && best.picks.every((p) => p.price_toman === null || p.price_toman <= 300000000),
  `picks=${best?.picks?.length ?? 0}`
);

// The tool that answers "is this price normal?" - median, sample size and the
// verdict all have to survive the round trip, and it must refuse to be mistaken
// for Divar's own appraisal.
const market = payload(
  await client.callTool({
    name: "market_price",
    arguments: { token, category: "light", city: "tehran", max_sample: 24 },
  })
);
check("market_price answers for a real token", !!market && !!market.sample, market?.sample ? `median=${market.sample.median_toman}` : "");
check(
  "market_price states its sample and refuses to be an appraisal",
  typeof market?.sample?.priced_ads === "number" &&
    typeof market?.not_an_appraisal === "string" &&
    market.not_an_appraisal.includes("not Divar's")
);

// New filters ride the same search path; one live check each.
const cheap = payload(
  await client.callTool({ name: "search_ads", arguments: { query: "206", category: "light", sort: "cheapest", limit: 2 } })
);
check("sort=cheapest answers on the worker", Array.isArray(cheap?.items) && cheap.items.length > 0);
const exch = payload(
  await client.callTool({ name: "search_ads", arguments: { query: "207", category: "light", exchange: "only_exchanges", limit: 2 } })
);
check("exchange=only_exchanges answers on the worker", Array.isArray(exch?.items) && exch.items.length > 0);
const miles = payload(
  await client.callTool({ name: "search_ads", arguments: { query: "pride", category: "light", max_mileage_km: 50000, limit: 2 } })
);
check("max_mileage_km answers on the worker", Array.isArray(miles?.items) && miles.items.length > 0);

// 0.11.0 filters: deed_type + price per sqm on sales, the villa-rent family,
// and phone originality all have to answer without being reported unapplied.
const deed = payload(
  await client.callTool({
    name: "search_ads",
    arguments: { category: "apartment-sell", deed_type: ["single_page"], min_price_per_sqm_toman: 80000000, max_price_per_sqm_toman: 150000000, limit: 2 },
  })
);
check(
  "deed_type + price per sqm answer on the worker",
  Array.isArray(deed?.items) && deed.items.length > 0 && !deed?.filters_not_applied
);
const villaRent = payload(
  await client.callTool({ name: "search_ads", arguments: { category: "house-villa-rent", parking: true, limit: 2 } })
);
check(
  "house-villa-rent filters answer on the worker",
  Array.isArray(villaRent?.items) && villaRent.items.length > 0 && !villaRent?.filters_not_applied
);
const originality = payload(
  await client.callTool({ name: "search_ads", arguments: { category: "mobile-phones", originality: "غیر اصل", limit: 2 } })
);
check(
  "phone originality answers on the worker",
  Array.isArray(originality?.items) && originality.items.length > 0 && !originality?.filters_not_applied
);

const dead = await client.callTool({ name: "ad_details", arguments: { token: "zzzzzzzz" } });
check("a dead token fails cleanly, not with a stack trace", dead?.isError === true);

await client.close();
console.log(`\nVERIFY-REMOTE-DONE passed=${passed} failed=${failed}`);
process.exit(failed === 0 ? 0 : 1);