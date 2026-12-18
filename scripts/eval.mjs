// Evaluation harness - the check the test suite does not make: "can an agent
// actually do real work with these tools?". Not unit tests about internals -
// QA questions with verifiable answers, all through the real MCP surface (an
// SDK client over InMemoryTransport).
//
// 11 checks are offline and deterministic (fetch is stubbed in-process); the
// live touch at the end is opt-in, guarded by DIVAR_EVAL_LIVE=1.
//
//   npm run eval                    -> offline set
//   DIVAR_EVAL_LIVE=1 npm run eval  -> + live probe
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildServer } from "../dist/server.js";
import { CITIES, CATEGORY_FILTERS, NO_CONTACT_MSG } from "../dist/config.js";

// --- offline upstream stub ------------------------------------------------
// Same shape the unit tests use: POST_ROW widgets whose price text is parsed
// by priceFromRow. Search bodies are recorded so checks can assert what the
// tool actually sent upstream (the paper trail for the retry question).
const row = (token, priceText) => ({
  widget_type: "POST_ROW",
  data: {
    title: `t ${token}`, token, middle_description_text: priceText, top_description_text: "",
    image_count: 1, has_chat: true,
  },
});
const searchPayload = (rows, hasNext = false) => ({
  list_widgets: rows,
  pagination: hasNext ? { has_next_page: true, data: {} } : { has_next_page: false },
});
const jsonRes = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });

const sentBodies = []; // every search body the tools produced - the paper trail
// Real Toman amounts with the unit spelled out, the way the live payload writes
// them: a bare "۵۰" is 50 Toman, which is a placeholder rather than a price, and
// a fixture built from those would be measuring the wrong thing.
const TEHRAN_ROWS = [row("tokB2", "۹۰۰,۰۰۰ تومان"), row("tokB1", "۱,۵۰۰,۰۰۰ تومان"), row("tokNeg", "توافقی")];
// market_price needs a sample wide enough to have a real median: ten priced ads
// from 100M to 190M Toman, so the middle of the set is 145M.
const faNum = (s) => String(s).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const mktPrice = (m) => `${faNum((m * 1000000).toLocaleString("en-US"))} تومان`;
const MKT_ROWS = [100, 110, 120, 130, 140, 150, 160, 170, 180, 190].map((m) => row(`tokMk${m}`, mktPrice(m)));
async function stubFetch(url, init) {
  const body = init?.body ? JSON.parse(init.body) : null;
  if (typeof url === "string" && url.includes("/posts-v2/web/")) return jsonRes(DETAILS);
  if (body && typeof url === "string" && url.includes("/postlist/")) sentBodies.push(body);
  const q = body?.search_data?.query ?? "";
  const cities = JSON.stringify(body?.city_ids ?? []);
  if (q.includes("قیمت سنجی")) return jsonRes(searchPayload(MKT_ROWS));
  // A budget hunt with an absurd budget: the capped page holds one 1,000-Toman
  // placeholder, the uncapped page holds the real market.
  if (q.includes("بودجه سنجی")) {
    const capped = body?.search_data?.form_data?.data?.price !== undefined;
    return jsonRes(searchPayload(capped ? [row("tokAbsurd", "۱,۰۰۰ تومان")] : MKT_ROWS));
  }
  if (q === "گوشی زونج") return jsonRes(searchPayload([])); // original spelling: empty
  if (q.includes("زونج")) return jsonRes(searchPayload([row("tokE1", "۱,۵۰۰,۰۰۰"), row("tokE2", "۳,۵۰۰,۰۰۰")]));
  if (cities.includes(String(CITIES.tehran))) return jsonRes(searchPayload(TEHRAN_ROWS));
  return jsonRes(searchPayload([row("tokX", "۵۰۰")]));
}

// details fixture - the sections payload detailsOf reads
const DETAILS = {
  sections: [
    { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "گوشی تمیز" } }] },
    { section_name: "LIST_DATA", widgets: [{ widget_type: "UNEXPANDABLE_ROW", data: { title: "وضعیت", value: "در حد نو" } }] },
    { section_name: "DESCRIPTION", widgets: [{ widget_type: "DESCRIPTION_ROW", data: { text: "بدون خط و خش. تماس: ۰۹۱۲۰۰۰۰۰۰۰" } }] },
    { section_name: "IMAGE", widgets: [{ widget_type: "IMAGE_CAROUSEL", data: { items: [{ url: "a.webp" }] } }] },
    { jsonld: { price: 15000000, priceCurrency: "IRR" } },
  ],
  has_chat: true,
};

// --- harness ---------------------------------------------------------------
const checks = [];
let failed = 0;
// A check that opts out (live probes without DIVAR_EVAL_LIVE=1) returns
// false. Counting those as passes is how "10/10 passed" gets printed for a
// run that ran 9 - report them as skipped instead.
let skipped = 0;
const check = (name, fn) => checks.push({ name, fn });
const parse = (r) => {
  if (r.isError) return { isError: true, text: r.content.map((c) => c.text).join("\n") };
  return JSON.parse(r.content[0].text);
};
const ok = (cond, msg) => { if (!cond) throw new Error(msg); };

async function withClient(fn) {
  const realFetch = globalThis.fetch;
  globalThis.fetch = stubFetch;
  const server = buildServer();
  const client = new Client({ name: "eval", version: "0.0.0" }, { capabilities: {} });
  const [ct, st] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(st), client.connect(ct)]);
  try { await fn(client); } finally {
    await client.close(); await server.close();
    globalThis.fetch = realFetch;
  }
}

check("Q1 unknown city is refused with the raw name, no silent Tehran", async (client) => {
  // A name that is not a city at all: since the real 1177-city list is vendored,
  // a formerly-unknown town like زابل is now resolvable, and the honest test of
  // this rule needs a word no city matches.
  const r = parse(await client.callTool({ name: "search_ads", arguments: { query: "گوشی", city: "زابلستان" } }));
  ok(r.isError, "must be an error, not Tehran results");
  ok(r.text.includes("زابلستان") && r.text.includes("divar_suggest"), `error must name the input and point to divar_suggest, got: ${r.text}`);
  ok(sentBodies.length === 0, "no upstream request may fire for an unknown city");
});

check("Q2 Persian city maps to the right id via divar_suggest", async (client) => {
  const r = parse(await client.callTool({ name: "divar_suggest", arguments: { query: "گوشی", city: "تهران" } }));
  ok(!r.isError);
  ok(r.city_id === CITIES.tehran && r.city_resolved === true, `تهران must resolve to id ${CITIES.tehran}, got ${r.city_id}`);
});

check("Q3 category guess from slang ('گوشی' -> mobile-phones)", async (client) => {
  const r = parse(await client.callTool({ name: "divar_suggest", arguments: { query: "گوشی سامسونگ" } }));
  ok(!r.isError);
  ok(r.guessed_category === "mobile-phones", `slang 'گوشی' must guess mobile-phones, got ${r.guessed_category}`);
  const keys = CATEGORY_FILTERS[r.guessed_category] ?? [];
  ok(keys.includes("brand_model"), "the guessed category must expose its real filter keys");
});

check("Q4 multi-city search discloses exactly the ids it used", async (client) => {
  const r = parse(await client.callTool({ name: "search_ads", arguments: { query: "گوشی دو شهری", cities: ["tehran", "کرج"] } }));
  ok(!r.isError);
  ok(Array.isArray(r.city_ids_used) && r.city_ids_used.length === 2 && r.city_ids_used.includes(CITIES.karaj),
    `city_ids_used must carry both ids, got ${JSON.stringify(r.city_ids_used)}`);
});

check("Q5 ad_details: contact stays honest, description is the ad's own text", async (client) => {
  const r = parse(await client.callTool({ name: "ad_details", arguments: { token: "tokD" } }));
  ok(!r.isError, `details failed: ${r.text ?? ""}`);
  ok(r.contact === NO_CONTACT_MSG, "contact must carry the no-contact message");
  ok(!("phone" in r), "the server must not fabricate a phone field");
  ok(String(r.description ?? "").includes("بدون خط و خش"), "description must be the ad's own public text");
});

check("Q6 find_best_value spends the budget and still names the floor", async (client) => {
  const r = parse(await client.callTool({
    name: "find_best_value",
    arguments: { query: "گوشی ارزان", budget_toman: 3000000, limit: 10 },
  }));
  ok(!r.isError && Array.isArray(r.picks) && r.picks.length === 2, `expected both priced picks, got ${r.picks?.length}`);
  const prices = r.picks.map((p) => p.price_toman);
  ok(prices.every((p) => p !== null && p <= 3000000), `every pick must be priced and under budget, got ${prices}`);
  ok(prices[0] >= prices[1], `strongest honest ask first (what the budget reaches), got ${prices}`);
  ok(r.cheapest_toman === Math.min(...prices), `cheapest_toman must be the floor of the pool, got ${r.cheapest_toman}`);
  ok(String(r.picks_note).includes("cheapest_toman"), "the ordering must be stated, not implied");
});

check("Q7 negotiable contract: opt-in, null price, honest why, always last", async (client) => {
  const r = parse(await client.callTool({
    name: "find_best_value",
    arguments: { query: "موبایل توافقی", budget_toman: 3000000, include_negotiable: true, limit: 10 },
  }));
  ok(r.negotiable_included === true, "opt-in must be disclosed");
  const neg = r.picks.find((p) => p.price_toman === null);
  ok(neg && neg.negotiable === true, "negotiable pick must carry price null + negotiable flag");
  ok(neg.why.some((w) => w.includes("توافقی")), "why must say 'ask the seller' in Persian");
  ok(r.picks[r.picks.length - 1] === neg, "negotiable picks rank after priced ones");
});

check("Q8 error shaping: unknown tool and missing budget read like guidance", async (client) => {
  const bad = parse(await client.callTool({ name: "no_such_tool", arguments: {} }));
  ok(bad.isError && bad.text.includes("no_such_tool") && bad.text.includes("search_ads"), "unknown tool error must name it and list alternatives");
  const noBudget = parse(await client.callTool({ name: "find_best_value", arguments: { query: "گوشی" } }));
  ok(noBudget.isError && noBudget.text.includes("budget_toman"), "missing budget must say which argument is needed");
});

check("Q9 ZWNJ retry keeps every filter (bodies prove it) and discloses the swap", async (client) => {
  sentBodies.length = 0;
  const r = parse(await client.callTool({
    name: "search_ads",
    arguments: { query: "گوشی زونج", city: "tehran", max_price_toman: 2000000, only_photo: true },
  }));
  ok(r.query_retried === true, `the variant swap must be disclosed (query_retried), got ${r.query_retried}`);
  ok(typeof r.query_used === "string" && r.query_used.includes("زونج"), `query_used must name the winning spelling, got ${r.query_used}`);
  ok(sentBodies.length >= 2, `expected the original + variant request upstream, got ${sentBodies.length}`);
  for (const b of sentBodies) {
    ok(typeof b.search_data?.query === "string" && b.search_data.query.includes("زونج"), "every retry body carries the query");
    ok(Array.isArray(b.city_ids) && b.city_ids.includes(CITIES.tehran), "retry body still carries the city ids");
    const filters = JSON.stringify(b.search_data?.form_data?.data ?? {});
    ok(filters.includes("number_range") && filters.includes("has-photo"), "retry body still carries the price range and photo filters");
  }
  ok(r.items?.length === 1 && r.items[0].price_toman === 1500000,
    `the 2,000,000 cap must drop the 3,500,000 row, got ${JSON.stringify(r.items?.map((i) => i.price_toman))}`);
});

// Q11 - "is this price normal?" answered with arithmetic the caller can redo,
// and with the sample size and the exclusions stated up front.
check("Q11 market_price answers 'is this price normal?' with its own arithmetic", async (client) => {
  const r = parse(await client.callTool({
    name: "market_price",
    arguments: { token: "tokMkt", category: "mobile-phones", city: "tehran", query: "قیمت سنجی" },
  }));
  ok(!r.isError, `market_price failed: ${r.text ?? ""}`);
  ok(r.sample?.priced_ads === 10, `expected the 10 priced comparables, got ${r.sample?.priced_ads}`);
  ok(r.sample?.median_toman === 145000000, `median of 100M..190M must be 145M, got ${r.sample?.median_toman}`);
  ok(r.sample?.min_toman === 100000000 && r.sample?.max_toman === 190000000, "the range travels with the median");
  ok(r.comparison?.position === "below_median", `a 1.5M ad against a 145M median is below it, got ${r.comparison?.position}`);
  ok(r.comparison?.percentile === 0, `nothing in the sample was cheaper, got ${r.comparison?.percentile}`);
  ok(typeof r.not_an_appraisal === "string" && r.not_an_appraisal.includes("not Divar's"),
    "the answer must refuse to be mistaken for Divar's appraisal");
  ok(Array.isArray(r.sample_ads_cheapest) && r.sample_ads_cheapest.length === 3, "the cheapest comparables ride along");
});

// Q12 - an unrealistic budget must produce the market, not a confident
// recommendation built from placeholder prices. The placeholder ad itself is
// kept and labelled - it is a real listing, only its number is not an ask.
check("Q12 a budget nothing real sits under is answered with the market range", async (client) => {
  const r = parse(await client.callTool({
    name: "find_best_value",
    arguments: { query: "بودجه سنجی", budget_toman: 5000000, limit: 3 },
  }));
  ok(!r.isError, `find_best_value failed: ${r.text ?? ""}`);
  ok(Array.isArray(r.picks) && r.picks.length === 1 && r.picks[0].price_toman === 1000,
    `the placeholder ad is kept, got ${JSON.stringify(r.picks?.map((p) => p.price_toman))}`);
  ok(r.picks[0].price_is_placeholder === true && r.picks[0].price_placeholder_kind === "typed_thousand",
    "and its number is labelled as the placeholder it is, on the card");
  ok(String(r.picks[0].why?.[0]).includes("PLACEHOLDER"), "the ranking says so in words too");
  ok(r.placeholder_price_ads === 1, `the placeholder must be counted, got ${r.placeholder_price_ads}`);
  ok(r.cheapest_toman === null, "a placeholder can never set the cheapest price");
  ok(r.honestly_priced_in_budget === 0, "nothing in this budget had an asking price");
  ok(r.market_scale?.median_toman === 145000000,
    `the uncapped page must supply the scale, got ${r.market_scale?.median_toman}`);
  ok(String(r.budget_note).includes("honest asking price"), "the answer must say the picks are not asks");
  ok(String(r.budget_note).includes("5,000,000"), "it must name the budget that failed");
  ok(String(r.budget_note).includes("145,000,000"), "and the real market it failed against");
});

// Q10 - live, opt-in only: real upstream, real state, structure assertions only.
check("Q10 LIVE probe (DIVAR_EVAL_LIVE=1)", async (client) => {
  if (process.env.DIVAR_EVAL_LIVE !== "1") { console.log("    skipped (set DIVAR_EVAL_LIVE=1 to include)"); return false; }
  const r = parse(await client.callTool({ name: "search_ads", arguments: { query: "گوشی", city: "tehran", limit: 5 } }));
  ok(!r.isError, `live search failed: ${r.text ?? ""}`);
  ok(Array.isArray(r.items) && r.items.length > 0, "live search must return items");
  for (const it of r.items) ok(/^https:\/\/divar\.ir\/v\//.test(it.url), `every item needs a real divar url, got ${it.url}`);
});

// --- run -------------------------------------------------------------------
await withClient(async (client) => {
  for (const { name, fn } of checks) {
    try { if ((await fn(client)) === false) { skipped++; continue; } console.log(`  ✔ ${name}`); }
    catch (err) { failed++; console.error(`  ✖ ${name}\n      ${err.message}`); }
  }
});
const ran = checks.length - skipped;
console.log(
  `\neval: ${ran - failed}/${ran} passed` +
    (skipped ? `, ${skipped} skipped (opt-in live)` : "") +
    (failed ? ` - ${failed} FAILED` : "")
);
process.exit(failed ? 1 : 0);
