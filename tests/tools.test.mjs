// Tool-contract tests: unknown tools, usage errors, and the honest-data
// rules. Upstream shapes are stubbed - no network.
import test from "node:test";
import assert from "node:assert/strict";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";

setRetryDelayForTests(1);
setPacingForTests(0);

async function callTool(name, args, fetchImpl) {
  const prev = globalThis.fetch;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  // Simpler: use the real server over an in-memory call via TOOLS directly.
  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === name);
  try {
    if (!tool) {
      const names = TOOLS.map((t) => t.name).join(", ");
      return { isError: true, text: `Unknown tool '${name}'. Available: ${names}.` };
    }
    const data = await tool.run(args || {});
    return { isError: false, json: data };
  } catch (err) {
    return { isError: true, text: err instanceof Error ? err.message : String(err) };
  } finally {
    if (fetchImpl) globalThis.fetch = prev;
  }
}

test("unknown tool lists what exists", async () => {
  const r = await callTool("nope", {});
  assert.equal(r.isError, true);
  assert.match(r.text, /divar_suggest/);
});

test("empty query is a usage error, not a crash", async () => {
  const r = await callTool("divar_suggest", { query: "" });
  assert.equal(r.isError, true);
  assert.match(r.text, /word to work with/);
});

test("search with no query/category/districts is a usage error", async () => {
  const r = await callTool("search_ads", {});
  assert.equal(r.isError, true);
  assert.match(r.text, /needs a "query"/);
});

test("persian city names still resolve on input", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "car", city: "مشهد", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.city_ids, ["3"]);
});

test("several cities ride in one request", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "car", cities: ["tehran", "karaj"], limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.city_ids, ["1", "2"]);
});

test("suggest lists all known cities by English name", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("divar_suggest", { query: "car" }, async () => json({ districts: [] }));
  assert.equal(r.isError, false);
  assert.ok(r.json.cities.length >= 30);
  assert.ok(r.json.cities.some((c) => c.name === "mashhad" && c.id === "3"));
  assert.ok(!("name_fa" in (r.json.cities[0] ?? {})));
});

test("guess folds alef-madda: buy/rent apartment + buy iphone", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const guess = async (query) => {
    const r = await callTool("divar_suggest", { query }, async () => json({ districts: [] }));
    assert.equal(r.isError, false);
    return r.json.guessed_category;
  };
  assert.equal(await guess("خرید آپارتمان"), "apartment-sell");
  assert.equal(await guess("اجاره آپارتمان"), "apartment-rent");
  assert.equal(await guess("خرید آیفون"), "mobile-phones");
});

test("cars alias searches as the light leaf", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "car", category: "cars", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.equal(body.search_data.form_data.data.category.str.value, "light");
});

test("vehicles searches its own leaf - it is not an alias for cars", async () => {
  // Probed 2026-10-04: category=vehicles lists helmets, motorcycles and parts
  // that light never returns - aliasing it to cars silently narrowed the search.
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "vehicles-own-probe", category: "vehicles", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.equal(body.search_data.form_data.data.category.str.value, "vehicles");
});

test("brand_model resolves via kenar and passes the exact slug", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const kenar = { brand_models: [{ slug: "Audi Q4 e-tron", display: "آئودی کیو 4" }] };
  const r = await callTool("search_ads", { query: "audi", category: "cars", brand_model: "audi q4", limit: 1 }, async (u, init) => {
    if (String(u).includes("open-api.divar.ir")) return json(kenar);
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data.brand_model, { repeated_string: { value: ["Audi Q4 e-tron"] } });
});

test("unknown brand_model falls back to text search without the filter", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const kenar = { brand_models: [{ slug: "Audi Q4 e-tron", display: "آئودی کیو 4" }] };
  const r = await callTool("search_ads", { query: "flying carpet", category: "cars", brand_model: "flying carpet 3000", limit: 1 }, async (u, init) => {
    if (String(u).includes("open-api.divar.ir")) return json(kenar);
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.ok(!("brand_model" in (body.search_data.form_data.data ?? {})));
});

test("sort maps newest/cheapest/most_expensive to upstream values", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  for (const [given, want] of [["newest", "sort_date"], ["cheapest", "cheapest"], ["most_expensive", "most_expensive"]]) {
    let body = null;
    const r = await callTool("search_ads", { query: "car", category: "light", sort: given, limit: 1 }, async (_u, init) => {
      body = JSON.parse(init.body);
      return json({ list_widgets: [], pagination: {} });
    });
    assert.equal(r.isError, false);
    assert.deepEqual(body.search_data.form_data.data.sort, { str: { value: want } });
  }
});

// Measured live: Divar only orders by price inside a category, and it answers an
// exchange filter on a category-less search with 400 "invalid filter for ROOT".
// Both used to leave the request silently, so a caller asking for "the cheapest
// phones" got relevance order and no hint that its sort was never applied.
test("a sort with no category is declined out loud, not silently", async () => {
  let body = null;
  const json = (t) => new Response(JSON.stringify(t), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{ widget_type: "POST_ROW", data: { title: "t", token: "tokSrt1", middle_description_text: "۵,۰۰۰,۰۰۰ تومان" } }];
  const r = await callTool("search_ads", { query: "sort-no-cat-probe", sort: "cheapest", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: seen, pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.ok(!("sort" in (body.search_data.form_data.data ?? {})), "no category means no sort on the wire");
  assert.equal(r.json.filters_not_applied.sort, "cheapest");
  assert.match(r.json.sort_note, /was NOT applied/);
  assert.match(r.json.sort_note, /category/, "the note must name the one thing that fixes it");
});

test("a sort with a category that has no sort upstream is declined out loud", async () => {
  const json = (t) => new Response(JSON.stringify(t), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{ widget_type: "POST_ROW", data: { title: "t", token: "tokSrt2", middle_description_text: "۱,۰۰۰,۰۰۰ تومان" } }];
  const r = await callTool("search_ads", { query: "sort-rent-probe", category: "apartment-rent", sort: "cheapest", limit: 1 }, async () =>
    json({ list_widgets: seen, pagination: {} })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.filters_not_applied.sort, "cheapest");
  assert.match(r.json.sort_note, /apartment-rent/);
});

test("a sort that does reach the wire is not reported as missing", async () => {
  let body = null;
  const json = (t) => new Response(JSON.stringify(t), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{ widget_type: "POST_ROW", data: { title: "t", token: "tokSrt3", middle_description_text: "۱,۰۰۰ تومان" } }];
  const r = await callTool("search_ads", { query: "sort-cat-probe", category: "mobile-phones", sort: "cheapest", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: seen, pagination: {} });
  });
  assert.deepEqual(body.search_data.form_data.data.sort, { str: { value: "cheapest" } });
  assert.equal(r.json.filters_not_applied, undefined);
  assert.equal(r.json.sort_note, undefined);
});

test("an exchange filter with no category is declined out loud (Divar 400s it)", async () => {
  let body = null;
  const json = (t) => new Response(JSON.stringify(t), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{ widget_type: "POST_ROW", data: { title: "t", token: "tokEx10", middle_description_text: "۵,۰۰۰,۰۰۰ تومان" } }];
  const r = await callTool("search_ads", { query: "exchange-no-cat-probe", exchange: "only_exchanges", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: seen, pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.ok(!("exchange" in (body.search_data.form_data.data ?? {})), "exchange must never reach a category-less body");
  assert.equal(r.json.filters_not_applied.exchange, "only_exchanges");
  assert.match(r.json.exchange_note, /was NOT applied/);
});

test("bogus sort value is dropped, not sent", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{ widget_type: "POST_ROW", data: { title: "t", token: "tokZz9", middle_description_text: "1", top_description_text: "" } }];
  const r = await callTool("search_ads", { query: "car-funky-sort-probe", category: "light", sort: "funky", limit: 1 }, async (_u, init) => {
    if (body === null) body = JSON.parse(init.body);
    return json({ list_widgets: seen, pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.ok(!("sort" in (body.search_data.form_data.data ?? {})));
});

test("exchange only/exclude passes through", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  for (const v of ["only_exchanges", "exclude_exchanges"]) {
    let body = null;
    const r = await callTool("search_ads", { query: "car", category: "light", exchange: v, limit: 1 }, async (_u, init) => {
      body = JSON.parse(init.body);
      return json({ list_widgets: [], pagination: {} });
    });
    assert.equal(r.isError, false);
    assert.deepEqual(body.search_data.form_data.data.exchange, { str: { value: v.replace("_", "-") } });
  }
});

test("seller_type personal/shop map to goods-business-type; rent uses business-type", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  let body = null;
  let r = await callTool("search_ads", { query: "x", category: "mobile-phones", seller_type: "shop", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data["goods-business-type"], { repeated_string: { value: ["marketplace"] } });
  body = null;
  r = await callTool("search_ads", { category: "apartment-rent", seller_type: "real-estate-business", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data["business-type"], { repeated_string: { value: ["real-estate-business"] } });
});

test("apartment-sell (home BUY) passes size/rooms/parking/elevator upstream", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", {
    category: "apartment-sell", min_size_sqm: 100, max_size_sqm: 200,
    rooms: ["سه"], parking: true, elevator: true, limit: 1,
  }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.equal(d.category.str.value, "apartment-sell");
  assert.deepEqual(d.size, { number_range: { minimum: "100", maximum: "200" } });
  assert.deepEqual(d.rooms, { repeated_string: { value: ["سه"] } });
  assert.deepEqual(d.parking, { boolean: { value: true } });
  assert.deepEqual(d.elevator, { boolean: { value: true } });
});

test("house-villa-sell drops elevator (rejected upstream) but keeps size", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", {
    category: "house-villa-sell", min_size_sqm: 150, elevator: true, limit: 1,
  }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d.size, { number_range: { minimum: "150" } });
  assert.ok(!("elevator" in d), "elevator is not valid on house-villa-sell and must be dropped");
  // ...and the caller must be TOLD it was dropped (asserted in full below).
  assert.equal(r.json.filters_not_applied.elevator, true);
});

test("'-sale' alias folds to the '-sell' leaf", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { category: "apartment-sale", min_size_sqm: 80, limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.equal(body.search_data.form_data.data.category.str.value, "apartment-sell");
  assert.deepEqual(body.search_data.form_data.data.size, { number_range: { minimum: "80" } });
});

test("seller_type personal on apartment-sell uses business-type, not goods-business-type", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { category: "apartment-sell", seller_type: "personal", limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d["business-type"], { repeated_string: { value: ["personal"] } });
  assert.ok(!("goods-business-type" in d));
});

test("mileage window becomes usage number_range", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "car", category: "light", min_mileage_km: 1000, max_mileage_km: 100000, limit: 1 }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data.usage, { number_range: { minimum: "1000", maximum: "100000" } });
});

test("phone filters map to enum shapes; sim 3+ becomes +3; installment boolean", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", {
    query: "iphone", category: "mobile-phones", condition: "used",
    min_storage_gb: 128, max_storage_gb: 128, min_ram_gb: 8, max_ram_gb: 8,
    color: "مشکی", sim_slots: "3+", installment: true, limit: 1,
  }, async (_u, init) => {
    body = JSON.parse(init.body);
    return json({ list_widgets: [], pagination: {} });
  });
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d.status, { repeated_string: { value: ["used"] } });
  assert.deepEqual(d.internal_storage, { repeated_string: { value: ["128GB"] } });
  assert.deepEqual(d.ram_memory, { repeated_string: { value: ["8GB"] } });
  assert.deepEqual(d.base_color, { repeated_string: { value: ["مشکی"] } });
  assert.deepEqual(d.sim_card_slot, { repeated_string: { value: ["+3"] } });
  assert.deepEqual(d.has_installment_sale, { boolean: { value: true } });
});

test("unverified keys stay out of the allow-list", async () => {
  const { CATEGORY_FILTERS } = await import("../dist/config.js");
  // production-year was forbidden here until upstream started honouring it: an
  // impossible window now empties the list (re-probed 2026-10-04), so it is in.
  assert.ok((CATEGORY_FILTERS.light ?? []).includes("production-year"));
  assert.ok(!(CATEGORY_FILTERS.light ?? []).includes("has-video"));
  assert.ok(!("recent_ads" in CATEGORY_FILTERS));
});

test("bad token shape is rejected before any fetch", async () => {
  let fetched = false;
  const r = await callTool("ad_details", { token: "!!" }, async () => {
    fetched = true;
    throw new Error("must not fetch");
  });
  assert.equal(r.isError, true);
  assert.equal(fetched, false);
  assert.match(r.text, /token/);
});

test("compare needs at least 2 tokens", async () => {
  const r = await callTool("compare_ads", { tokens: ["abc12"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /2-5/);
});

test("best value needs a positive budget", async () => {
  const r = await callTool("find_best_value", { query: "car", budget_toman: 0 });
  assert.equal(r.isError, true);
  assert.match(r.text, /budget_toman/);
});

test("best value carries pagination continuation on page 2", async () => {
  const bodies = [];
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const row = (token, price) => ({
    widget_type: "POST_ROW",
    data: { title: `t ${token}`, token, middle_description_text: price, top_description_text: "", image_count: 1, has_chat: true },
  });
  const pages = [
    { list_widgets: [row("tokAa1", "۱۰۰,۰۰۰ تومان")], pagination: { has_next_page: true, data: { last_post_date: "2026-09-16T23:25:05Z", page: 2, search_uid: "uid1", viewed_tokens: "abc" } } },
    { list_widgets: [row("tokBb2", "۲۰۰,۰۰۰ تومان")], pagination: { has_next_page: false } },
  ];
  let n = 0;
  const r = await callTool("find_best_value", { query: "x", budget_toman: 999999999, limit: 10 }, async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    return json(pages[Math.min(n++, pages.length - 1)]);
  });
  assert.equal(r.isError, false);
  // Two capped pages on the walk, plus ONE uncapped page fetched as a price
  // scale (without it, a budget pool cannot tell a bargain from a broken ad).
  assert.equal(bodies.length, 3);
  assert.deepEqual(bodies[1].pagination_data, pages[0].pagination.data);
  const scaleBodies = bodies.filter((b) => b.search_data.form_data.data.price === undefined);
  assert.equal(scaleBodies.length, 1, "exactly one uncapped scale request");
  assert.equal(scaleBodies[0].pagination_data.page, 1, "the scale is page 1, not a walk");
  for (const b of bodies.filter((x) => x !== scaleBodies[0])) {
    assert.equal(b.search_data.form_data.data.price.number_range.maximum, "999999999");
  }
});

test("search_ads page 2 walks page 1 for continuation data", async () => {
  const bodies = [];
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const row = (token) => ({
    widget_type: "POST_ROW",
    data: { title: `t ${token}`, token, middle_description_text: "۱۰۰,۰۰۰ تومان", top_description_text: "", image_count: 1 },
  });
  const pages = [
    { list_widgets: [row("tokAa1")], pagination: { has_next_page: true, data: { last_post_date: "2026-09-16T23:25:05Z", page: 2, search_uid: "uid1" } } },
    { list_widgets: [row("tokBb2")], pagination: { has_next_page: false } },
  ];
  let n = 0;
  const r = await callTool("search_ads", { query: "pride", page: 2, limit: 5 }, async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    return json(pages[Math.min(n++, pages.length - 1)]);
  });
  assert.equal(r.isError, false);
  assert.equal(bodies.length, 2, "page 2 must fetch page 1 first");
  assert.deepEqual(bodies[1].pagination_data, pages[0].pagination.data);
  assert.equal(r.json.items[0].token, "tokBb2", "returns the requested page, not page 1");
  assert.equal(r.json.page, 2);
});

test("batch caps at 10 tokens", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const fetchImpl = async () => json({ sections: [] });
  const r = await callTool("get_ads_batch", { tokens: Array.from({ length: 15 }, (_, i) => `tok${i}ab`) }, fetchImpl);
  assert.equal(r.isError, false);
  assert.ok(r.json.items.length <= 10);
});

// --- ZWNJ fallback honesty -----------------------------------------------

const row = (token, price = "۱۰۰,۰۰۰ تومان") => ({
  widget_type: "POST_ROW",
  data: { title: `t ${token}`, token, middle_description_text: price, top_description_text: "", image_count: 1, has_chat: true },
});

const page = (tokens, hasNext = false, pdata = {}) => ({
  list_widgets: tokens.map((t) => row(t)),
  pagination: hasNext ? { has_next_page: true, data: { last_post_date: "d", search_uid: "u", ...pdata } } : { has_next_page: false },
});

test("empty first page retries variants with ALL filters intact, not query-only", async () => {
  const bodies = [];
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool(
    "search_ads",
    {
      query: "لپ تاپ", category: "mobile-phones", city: "mashhad", // unique per test: cache is process-wide
      max_price_toman: 50000000, min_ram_gb: 8, parking: true, sort: "cheapest", limit: 5,
    },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(bodies.length === 1 ? page([]) : page(["tokRr1"]));
    }
  );
  assert.equal(r.isError, false);
  assert.ok(bodies.length >= 2, "a variant retry actually happened");
  const first = bodies[0].search_data.form_data.data;
  const retry = bodies[1].search_data.form_data.data;
  assert.notEqual(
    bodies[1].search_data.query,
    bodies[0].search_data.query,
    "the query spelling changed between attempts"
  );
  // Everything except the query spelling must survive the fallback.
  assert.deepEqual(retry.internal_storage ?? retry.ram_memory, first.ram_memory ?? retry.ram_memory);
  assert.equal(retry.category?.str?.value, first.category?.str?.value);
  assert.deepEqual(bodies[1].city_ids, bodies[0].city_ids);
  assert.deepEqual(retry.price, first.price, "price window must survive the retry");
  assert.deepEqual(retry.sort, first.sort, "sort must survive the retry");
  // parking is not a mobile-phones key - dropped by the allow-list on BOTH calls.
  assert.ok(!("parking" in retry));
  // ram filter: min 8 GB -> enum values from 8GB up.
  assert.ok(Array.isArray(retry.ram_memory?.repeated_string?.value));
  assert.deepEqual(retry.ram_memory, first.ram_memory);
  assert.equal(r.json.items[0].token, "tokRr1");
  assert.equal(r.json.query_retried, true);
  assert.match(String(r.json.query_used), /لپ/);
  assert.match(String(r.json.note), /relaxed|variant|املای/i);
  // parking was asked for, the leaf refused it - that is a disclosure, not a
  // detail of the request body the caller never hears about.
  assert.equal(r.json.filters_not_applied.parking, true);
  assert.match(String(r.json.filters_note), /parking/);
});

test("first-try success never mentions a retry", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("search_ads", { query: "pride", limit: 1 }, async () => json(page(["tokOk1"], true)));
  assert.equal(r.isError, false);
  assert.equal(r.json.query_retried, undefined);
  assert.equal(r.json.query_used, undefined);
});

test("variant retry reports the winning spelling via query_used", async () => {
  const bodies = [];
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool(
    "search_ads",
    { query: "می خام", category: "light", limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(bodies.length === 1 ? page([]) : page(["tokWw2"]));
    }
  );
  assert.equal(r.isError, false);
  assert.ok(bodies.length >= 2);
  assert.equal(r.json.query_retried, true);
  // query_used names the exact string the winning request carried.
  assert.equal(r.json.query_used, bodies[bodies.length - 1].search_data.query);
});

// --- negotiable ads under budget -----------------------------------------

test("find_best_value keeps hiding negotiable ads by default", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool(
    "find_best_value",
    { query: "best-default-probe", budget_toman: 500000000, limit: 10 },
    async () => json({ list_widgets: [row("tokNeg1", "توافقی"), row("tokPriced1")], pagination: {} })
  );
  assert.equal(r.isError, false);
  assert.ok(!r.json.picks.some((p) => p.token === "tokNeg1"), "negotiable ad excluded by default");
  assert.ok(!("negotiable_included" in r.json));
  assert.equal(r.json.picks.length, 1);
});

test("find_best_value include_negotiable surfaces negotiable ads last, disclosed", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool(
    "find_best_value",
    { query: "best-neg-probe", budget_toman: 500000000, include_negotiable: true, limit: 10 },
    async () => json({ list_widgets: [row("tokNeg2", "توافقی"), row("tokPriced2")], pagination: {} })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.negotiable_included, true);
  assert.ok(r.json.picks.some((p) => p.token === "tokNeg2"), "the negotiable ad is surfaced");
  const neg = r.json.picks.find((p) => p.token === "tokNeg2");
  assert.equal(neg.price_toman, null, "price stays honestly null");
  assert.equal(neg.negotiable, true);
  assert.ok(neg.why.some((w) => /توافقی/.test(w)), "the why line says ask the seller");
  // Priced picks still rank first - negotiable ads go last.
  assert.equal(r.json.picks[r.json.picks.length - 1].token, "tokNeg2");
  // cheapest_toman ignores nulls rather than reporting them as the floor.
  assert.ok(r.json.cheapest_toman > 0);
});

// --- compact details -----------------------------------------------------

const DETAILS_SECTIONS = () => ({
  sections: [
    { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "پراید وانت" } }] },
    { section_name: "DESCRIPTION", widgets: [{ widget_type: "DESCRIPTION_ROW", data: { text: "ماشین تمیز بدون رنگ" } }] },
    { section_name: "IMAGE", widgets: [{ widget_type: "IMAGE_CAROUSEL", data: { items: [{ url: "a.webp" }, { url: "b.webp" }] } }] },
    { section_name: "LIST_DATA", widgets: [{ widget_type: "UNEXPANDABLE_ROW", data: { title: "مدل", value: "۱۳۹۹" } }] },
    { section_name: "TAGS", widgets: [{ widget_type: "WRAPPER_ROW", data: { chip_list: [{ title: "نمایشگاه" }] } }] },
    { jsonld: { price: 2800000000, priceCurrency: "IRR" } },
  ],
});

test("ad_details detail=compact drops description and trims media, keeps the price and url", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("ad_details", { token: "tokCmp1", detail: "compact" }, async () => json(DETAILS_SECTIONS()));
  assert.equal(r.isError, false);
  assert.ok(!("description" in r.json), "description dropped");
  assert.ok(!("tags" in r.json), "tags dropped");
  assert.ok(!("images" in r.json), "images dropped");
  assert.ok(!("specs" in r.json), "specs dropped");
  assert.equal(r.json.price_toman, 280000000);
  assert.equal(r.json.title, "پراید وانت");
  assert.equal(r.json.url, "https://divar.ir/v/tokCmp1");
  assert.match(r.json.note ?? "", /ad_details/, "the note points back to the full view");
});

test("ad_details default stays full", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("ad_details", { token: "tokFull1" }, async () => json(DETAILS_SECTIONS()));
  assert.equal(r.isError, false);
  assert.ok("description" in r.json && "specs" in r.json && "images" in r.json);
  assert.equal(r.json.detail, "full");
});

// The details payload has always carried these three facts; the server used to
// drop them, so surfacing them costs no upstream request at all.
const DETAILS_WITH_META = (over = {}) => ({
  sections: DETAILS_SECTIONS().sections,
  seo: {
    unavailable_after: "2026-10-04T20:55:13.271067",
    web_info: { city_persian: "تهران", district_persian: "ونک" },
  },
  contact: { chat_enabled: true, contact_uuid: "bf90fb02-49f8-4936-bdd2-ad228e4981fe" },
  webengage: { business_type: "personal", business_ref: "" },
  ...over,
});

test("ad_details reports expiry, chat flag and seller type from the payload it already had", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("ad_details", { token: "tokMeta1" }, async () => json(DETAILS_WITH_META()));
  assert.equal(r.isError, false);
  assert.equal(r.json.expires_at, "2026-10-04T20:55:13.271067");
  assert.equal(r.json.chat_enabled, true);
  assert.equal(r.json.seller_type, "personal");
  assert.equal(r.json.business_token, null, "a private seller has no store token, which is not the same as empty");
});

test("a store ad reports its business token", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const page = DETAILS_WITH_META({ webengage: { business_type: "marketplace", business_ref: "YlJmIThn" } });
  const r = await callTool("ad_details", { token: "tokMeta2" }, async () => json(page));
  assert.equal(r.json.seller_type, "marketplace");
  assert.equal(r.json.business_token, "YlJmIThn");
});

test("ad_details never surfaces contact_uuid, even though the payload carries it", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  for (const detail of [undefined, "compact"]) {
    const r = await callTool("ad_details", { token: "tokMeta3", detail }, async () => json(DETAILS_WITH_META()));
    const shown = JSON.stringify(r.json);
    assert.ok(!shown.includes("bf90fb02"), `contact_uuid leaked in detail=${detail ?? "full"}`);
    assert.ok(!/contact_uuid/.test(shown), "and the key name is absent too");
    assert.match(String(r.json.contact), /phone|login/i, "the contact answer is still the honest refusal");
  }
});

test("compact detail carries the expiry but not the description", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool("ad_details", { token: "tokMeta4", detail: "compact" }, async () => json(DETAILS_WITH_META()));
  assert.equal(r.json.expires_at, "2026-10-04T20:55:13.271067");
  assert.ok(!("description" in r.json));
  assert.ok(!("specs" in r.json));
});

// --- price rows: the live price source -----------------------------------
// Live payloads ship no jsonld (checked 2026-09-20 on light, mobile-phones and
// apartment-rent): the price is a LIST_DATA row. Reading only jsonld left
// price_toman null on every ad fetched from the real API.

const ROW_DETAILS = (rows, extra = {}) => ({
  sections: [
    { section_name: 'TITLE', widgets: [{ widget_type: 'LEGEND_TITLE_ROW', data: { title: 'پراید ۱۱۱' } }] },
    {
      section_name: 'LIST_DATA',
      widgets: rows.map(([title, value]) => ({ widget_type: 'UNEXPANDABLE_ROW', data: { title, value } })),
    },
  ],
  ...extra,
});

test('ad_details reads the price from the list row when the payload has no jsonld', async () => {
  const page = ROW_DETAILS([
    ['برند و مدل', 'ام‌وی‌ام X33'],
    ['قیمت پایه', '‏۸۳۰,۰۰۰,۰۰۰ تومان'],
  ]);
  const r = await callTool('ad_details', { token: 'tokRow1' }, async () => jsonRes(page));
  assert.equal(r.isError, false);
  assert.equal(r.json.price_toman, 830000000, 'the car price lives in the قیمت پایه row');
  assert.equal(r.json.price_source, "list row 'قیمت پایه'");
  assert.equal(r.json.negotiable, false, 'a priced ad is not negotiable just because jsonld is missing');
});

test('a phone price comes from the قیمت row, and jsonld still wins when present', async () => {
  const phone = ROW_DETAILS([
    ['وضعیت', 'در حد نو'],
    ['قیمت', '‏۱۹۰,۰۰۰,۰۰۰ تومان'],
  ]);
  const r = await callTool('ad_details', { token: 'tokRow2' }, async () => jsonRes(phone));
  assert.equal(r.json.price_toman, 190000000);
  assert.equal(r.json.price_source, "list row 'قیمت'");
  // jsonld is authoritative when it does show up.
  const both = ROW_DETAILS([['قیمت', '‏۱۹۰,۰۰۰,۰۰۰ تومان']], {
    sections: [
      { section_name: 'TITLE', widgets: [{ widget_type: 'LEGEND_TITLE_ROW', data: { title: 'آیفون ۱۳' } }] },
      { section_name: 'LIST_DATA', widgets: [{ widget_type: 'UNEXPANDABLE_ROW', data: { title: 'قیمت', value: '‏۱۹۰,۰۰۰,۰۰۰ تومان' } }] },
      { jsonld: { price: 2800000000, priceCurrency: 'IRR' } },
    ],
  });
  const r2 = await callTool('ad_details', { token: 'tokRow3' }, async () => jsonRes(both));
  assert.equal(r2.json.price_toman, 280000000, 'jsonld wins when both are there');
  assert.equal(r2.json.price_source, 'jsonld');
});

test('a rental price is the monthly rent, and a deposit-only ad stays null', async () => {
  const withRent = ROW_DETAILS([
    ['ودیعه', '‏۳,۵۰۰,۰۰۰,۰۰۰ تومان'],
    ['اجارهٔ ماهانه', '‏۴۵,۰۰۰,۰۰۰ تومان'],
  ]);
  const r = await callTool('ad_details', { token: 'tokRow4' }, async () => jsonRes(withRent));
  assert.equal(r.json.price_toman, 45000000, 'the rent row agrees with what the search card shows');
  assert.match(String(r.json.price_source), /اجاره/);
  // رهن کامل: a deposit is not a price in either lane.
  const depositOnly = ROW_DETAILS([['ودیعه', '‏۳,۰۰۰,۰۰۰,۰۰۰ تومان']]);
  const r2 = await callTool('ad_details', { token: 'tokRow5' }, async () => jsonRes(depositOnly));
  assert.equal(r2.json.price_toman, null);
  assert.equal(r2.json.price_source, null);
  assert.equal(r2.json.specs.find((s) => s.title === 'ودیعه').value, '‏۳,۰۰۰,۰۰۰,۰۰۰ تومان', 'the deposit is still visible in specs');
});

// --- end of the compact-detail block ------------------------------------

test("all-variants-empty still discloses the fallback attempt", async () => {
  const bodies = [];
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const r = await callTool(
    "search_ads",
    { query: "لپ تاپ", city: "tehran", min_ram_gb: 8, limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(page([]));
    }
  );
  assert.equal(r.isError, false);
  assert.ok(bodies.length >= 2, "variants were tried before giving up");
  assert.equal(r.json.query_retried, true);
  assert.ok(r.json.query_used !== undefined, "query_used names the last variant tried");
  assert.match(String(r.json.note ?? ""), /relaxed|variant|املای/i);
});

// --- seller-type routing (probe-seller-type.mjs, 2026-09-20) -------------
// Cars accept `business-type: personal` and NOTHING else: marketplace/shop live
// on goods-business-type, which the car leaf rejects outright. A store request
// on cars therefore has no upstream equivalent - it must be disclosed.

const jsonRes = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });

async function captureBody(args, payload) {
  let body = null;
  const r = await callTool("search_ads", args, async (_u, init) => {
    body = JSON.parse(init.body);
    return jsonRes(payload);
  });
  return { body, r };
}

// Queries are unique per test: the cache is process-wide, and a body without
// the seller filter would otherwise collide with an earlier light-leaf search.
test("seller_type personal on cars rides business-type, not goods-business-type", async () => {
  const { body, r } = await captureBody(
    { query: "cars-personal-probe", category: "cars", seller_type: "personal", limit: 1 },
    page(["tokCar1"])
  );
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data["business-type"], { repeated_string: { value: ["personal"] } });
  assert.ok(!("goods-business-type" in body.search_data.form_data.data));
  assert.ok(!("filters_not_applied" in r.json));
});

test("a store filter on cars rides car-business now that the leaf carries it", async () => {
  const { body, r } = await captureBody(
    { query: "cars-shop-probe", category: "cars", seller_type: "shop", limit: 1 },
    page(["tokCar2"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.ok(!("goods-business-type" in d), "the car leaf rejects that key with a 400");
  // Probed live 2026-11-13: the site's car panel offers نمایشگاه (car-business).
  assert.deepEqual(d["business-type"], { repeated_string: { value: ["car-business"] } });
  assert.equal(r.json.filters_not_applied, undefined);
});

test("seller_type with no category is disclosed, never guessed onto a leaf", async () => {
  const { body, r } = await captureBody(
    { query: "cars-nocat-probe", seller_type: "shop", limit: 1 },
    page(["tokCar3"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("goods-business-type" in body.search_data.form_data.data));
  assert.deepEqual(r.json.filters_not_applied, { seller_type: "shop" });
});

test("the disclosure also rides the empty-result path", async () => {
  const { r } = await captureBody(
    { query: "cars-shop-empty-probe", category: "cars", seller_type: "shop", limit: 1 },
    page([])
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.items, []);
  // The filter was asked for and IS applicable now - the empty page is the
  // market's answer, not a dropped filter.
  assert.deepEqual(r.json.filters_not_applied, undefined);
});

test("a store filter on a leaf without the option is still disclosed", async () => {
  // The vendored truth decides: residential-sell has business-type but no
  // car-business option, and its own seller value family is real-estate.
  const { body, r } = await captureBody(
    { query: "rent-shop-probe", category: "apartment-rent", seller_type: "shop", limit: 1 },
    page(["tokRentShop1"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("business-type" in body.search_data.form_data.data));
  assert.deepEqual(r.json.filters_not_applied, { seller_type: "shop" });
  assert.match(String(r.json.seller_type_note), /NOT applied/);
});

// --- the OTHER inputs: everything asked for that cannot be sent -----------
// sort/exchange/seller_type had their own notes from the start; the rest of
// the inputs used to be stripped by the allow-list in project.ts with no word
// at all, so "filtered by mileage" could mean an unfiltered city-wide list.

test("a numeric district id from divar_suggest reaches the wire", async () => {
  // divar_suggest emits neighbourhood ids as JS numbers (id: 68); str(68) is
  // "" and the district filter used to vanish between the two tools.
  const { body, r } = await captureBody(
    { query: "district-num-probe", category: "apartment-rent", districts: [68], limit: 1 },
    page(["tokDist1"])
  );
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data.districts, { repeated_string: { value: ["68"] } });
  assert.deepEqual(r.json.filters_not_applied, undefined);
});

test("a category filter the leaf refuses is disclosed, never silently dropped", async () => {
  const { body, r } = await captureBody(
    { query: "mileage-no-cat-probe", min_mileage_km: 50000, limit: 1 },
    page(["tokMs1"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("usage" in body.search_data.form_data.data), "no category means no usage key on the wire");
  assert.equal(r.json.filters_not_applied.min_mileage_km, 50000);
  assert.match(String(r.json.filters_note), /min_mileage_km/);
  assert.match(String(r.json.filters_note), /no category was given/);
  assert.match(String(r.json.filters_note), /light/, "the note names where the filter does work");
});

test("elevator on house-villa-sell is disclosed alongside the drop", async () => {
  const { r } = await captureBody(
    { query: "villa-elevator-probe", category: "house-villa-sell", elevator: true, limit: 1 },
    page(["tokVil1"])
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.filters_not_applied.elevator, true);
  assert.match(String(r.json.filters_note), /the 'house-villa-sell' category does not carry 'elevator'/);
});

test("brand_model on a leaf with no model list is disclosed with the fix", async () => {
  const { body, r } = await captureBody(
    { query: "brand-laptop-probe", category: "laptops", brand_model: "asus zenbook", limit: 1 },
    page(["tokBr1"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("brand_model" in body.search_data.form_data.data));
  assert.equal(r.json.filters_not_applied.brand_model, "asus zenbook");
  assert.match(String(r.json.brand_model_note), /NOT applied to 'laptops'/);
  assert.match(String(r.json.brand_model_note), /'light'/, "the note names the leaves that DO take a model");
});

// --- the building/car facts the site offers (probed value-level 2026-10-04) -

test("apartment-rent building facts reach the wire", async () => {
  const { body, r } = await captureBody(
    {
      query: "rent-facts-probe", category: "apartment-rent", limit: 1,
      min_building_age_years: 1, max_building_age_years: 10,
      min_floor: 1, max_floor: 3, rebuilt: true,
    },
    page(["tokRF1"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d["building-age"], { number_range: { minimum: "1", maximum: "10" } });
  assert.deepEqual(d.floor, { number_range: { minimum: "1", maximum: "3" } });
  assert.equal(d.rebuilt.boolean.value, true);
  assert.equal(r.json.filters_not_applied, undefined);
});

test("a negative floor (basement) survives the range builder", async () => {
  const { body } = await captureBody(
    { query: "rent-basement-probe", category: "apartment-rent", min_floor: -2, max_floor: 1, limit: 1 },
    page(["tokRF2"])
  );
  assert.deepEqual(body.search_data.form_data.data.floor, { number_range: { minimum: "-2", maximum: "1" } });
});

test("an enum filter resolves the site's own label to the upstream key", async () => {
  const { body, r } = await captureBody(
    { query: "cool-probe", category: "apartment-rent", cooling_system: ["کولر گازی"], toilet: "ایرانی", limit: 1 },
    page(["tokCool1"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d.cooling_system, { repeated_string: { value: ["air_conditioner"] } });
  assert.deepEqual(d.toilet, { str: { value: "squat" } });
  assert.equal(r.json.filters_not_applied, undefined);
});

// --- the building facts on the SELL leaves (probed value-level 2026-11-13,
// scripts/probe-home-sell.mjs: disjoint windows per key) -------------------

test("apartment-sell carries the building facts apartment-rent has", async () => {
  const { body, r } = await captureBody(
    {
      query: "sell-facts-probe", category: "apartment-sell", limit: 1,
      min_building_age_years: 1, max_building_age_years: 5,
      min_floor: 2, rebuilt: true, toilet: "ایرانی",
      cooling_system: ["کولر گازی"],
    },
    page(["tokSellF1"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  // a minimum of 0 carries no information, so the builder drops it (as it
  // does on apartment-rent) - only a positive floor reaches the wire.
  assert.deepEqual(d["building-age"], { number_range: { minimum: "1", maximum: "5" } });
  assert.deepEqual(d.floor, { number_range: { minimum: "2" } });
  assert.equal(d.rebuilt.boolean.value, true);
  assert.deepEqual(d.toilet, { str: { value: "squat" } }, "the enum resolves via the rent panel's vocabulary");
  assert.deepEqual(d.cooling_system, { repeated_string: { value: ["air_conditioner"] } });
  assert.equal(r.json.filters_not_applied, undefined);
});

test("house-villa-sell takes the villa facts and refuses the tower facts", async () => {
  const { body, r } = await captureBody(
    {
      query: "villa-facts-probe", category: "house-villa-sell", limit: 1,
      max_building_age_years: 10, heating_system: ["شوفاژ"],
      min_floor: 1, max_building_floors: 3,
    },
    page(["tokVilla1"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d["building-age"], { number_range: { maximum: "10" } });
  assert.deepEqual(d.heating_system, { repeated_string: { value: ["shoofaj"] } });
  // floor / floors_count are HTTP 400 on the villa leaf (probed) - so they
  // never reach the wire, and the caller is told instead of left guessing.
  assert.ok(!("floor" in d));
  assert.deepEqual(r.json.filters_not_applied.min_floor, 1);
  assert.deepEqual(r.json.filters_not_applied.max_building_floors, 3);
});

test("the residential-sell parent still refuses the whole building-fact family", async () => {
  const { body, r } = await captureBody(
    { query: "parent-facts-probe", category: "residential-sell", max_building_age_years: 5, rebuilt: true, limit: 1 },
    page(["tokParent1"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("building-age" in body.search_data.form_data.data));
  assert.ok(!("rebuilt" in body.search_data.form_data.data));
  assert.deepEqual(r.json.filters_not_applied.max_building_age_years, 5);
  assert.deepEqual(r.json.filters_not_applied.rebuilt, true);
});

test("car facts resolve: colour, gearbox, chassis, insurance months, installment", async () => {
  const { body, r } = await captureBody(
    {
      query: "car-facts-probe", category: "light", limit: 1,
      color: "سفید", gearbox: "اتوماتیک", chassis_status: "هر دو سالم و پلمب",
      min_insurance_months: 1, max_insurance_months: 6, installment: true,
      min_model_year: 1402, max_model_year: 1403,
    },
    page(["tokCarF1"])
  );
  assert.equal(r.isError, false);
  const d = body.search_data.form_data.data;
  assert.deepEqual(d.color, { repeated_string: { value: ["سفید"] } });
  assert.deepEqual(d.gearbox, { str: { value: "automatic" } });
  assert.deepEqual(d.chassis_status, { str: { value: "both-healthy" } });
  assert.deepEqual(d.third_party_insurance_deadline, { number_range: { minimum: "1", maximum: "6" } });
  assert.deepEqual(d["production-year"], { number_range: { minimum: "1402", maximum: "1403" } });
  assert.equal(d.has_installment_sale.boolean.value, true);
  assert.equal(r.json.filters_not_applied, undefined);
});

test("a province id searches the whole province without crying wider-area", async () => {
  let body = null;
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const seen = [{
    widget_type: "POST_ROW",
    data: {
      title: "t", token: "tokProv1", middle_description_text: "۵,۰۰۰,۰۰۰ تومان",
      action: { payload: { web_info: { city_persian: "مشهد" } } },
    },
  }];
  const r = await callTool(
    "search_ads",
    { query: "province-probe", city: "khorasan-razavi-province", category: "apartment-rent", limit: 1 },
    async (_u, init) => {
      body = JSON.parse(init.body);
      return json({ list_widgets: seen, pagination: {} });
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(body.city_ids, ["880"], "the province id goes on the wire as-is");
  // مشهد is one of the province's cities: that is the ANSWER, not a wider area.
  assert.equal(r.json.city_applied, undefined, "no false 'wider area' alarm for an intended province scope");
  assert.match(String(r.json.city_scope_note), /province/);
  assert.match(String(r.json.city_scope_note), /خراسان رضوی/);
});

test("a word that is not one of the options is disclosed with the list, never sent", async () => {
  const { body, r } = await captureBody(
    { query: "gear-bad-probe", category: "light", gearbox: "اسکاتلندی", limit: 1 },
    page(["tokGbBad1"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("gearbox" in body.search_data.form_data.data), "an unknown enum value is a 400 upstream - never send it");
  assert.equal(r.json.filters_not_applied.gearbox, "اسکاتلندی");
  assert.match(String(r.json.options_note), /دنده‌ای/, "the note lists what WOULD work");
  assert.match(String(r.json.options_note), /Nothing was filtered by it/);
});

// --- car_body_type (probed value-level 2026-11-13: suv vs sedan disjoint) ---

test("body_type resolves both spellings and reaches the wire", async () => {
  const { body, r } = await captureBody(
    { query: "body-probe", category: "light", body_type: ["شاسی بلند", "sedan"], limit: 1 },
    page(["tokBody1"])
  );
  assert.equal(r.isError, false);
  assert.deepEqual(body.search_data.form_data.data.car_body_type, {
    repeated_string: { value: ["suv", "sedan"] },
  });
  assert.equal(r.json.filters_not_applied, undefined);
});

test("an unknown body_type is disclosed with the option list, never sent", async () => {
  const { body, r } = await captureBody(
    { query: "body-bad-probe", category: "light", body_type: ["هووردار"], limit: 1 },
    page(["tokBody2"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("car_body_type" in body.search_data.form_data.data));
  assert.deepEqual(r.json.filters_not_applied.body_type, ["هووردار"]);
  assert.match(String(r.json.options_note), /شاسی بلند/, "the note lists what WOULD work");
});

test("body_type on a leaf without the key is disclosed, not silently dropped", async () => {
  const { body, r } = await captureBody(
    { query: "body-rent-probe", category: "apartment-rent", body_type: ["sedan"], limit: 1 },
    page(["tokBody3"])
  );
  assert.equal(r.isError, false);
  assert.ok(!("car_body_type" in body.search_data.form_data.data));
  assert.deepEqual(r.json.filters_not_applied.body_type, ["sedan"]);
});

// --- bounded page walk ---------------------------------------------------

test("a deep page is walked in bounded live steps and reports where it stopped", async () => {
  const { SEARCH_PAGE_WALK_MAX } = await import("../dist/config.js");
  let calls = 0;
  // Distinct continuation data per page, like the real API: identical data
  // would make the pages the same request.
  const chain = () => {
    calls++;
    return jsonRes({
      list_widgets: [row(`tokDeep${calls}`)],
      pagination: { has_next_page: true, data: { last_post_date: `d${calls}`, search_uid: `u${calls}` } },
    });
  };
  const args = { query: "bounded-walk-probe", page: 20, limit: 1 };

  const first = await callTool("search_ads", args, chain);
  assert.equal(first.isError, false);
  assert.equal(calls, SEARCH_PAGE_WALK_MAX + 1, "page 1 plus the live-walk budget, not 20 pages");
  assert.equal(first.json.page_requested, 20);
  assert.equal(first.json.page_returned, SEARCH_PAGE_WALK_MAX + 1);
  assert.equal(first.json.page, SEARCH_PAGE_WALK_MAX + 1);
  assert.match(String(first.json.page_note), /cached/);

  // The pages already fetched are cached, so a repeat continues the walk
  // instead of paying for them again - that is what makes the cap usable.
  const callsBefore = calls;
  const second = await callTool("search_ads", args, chain);
  assert.equal(second.isError, false);
  assert.equal(calls - callsBefore, SEARCH_PAGE_WALK_MAX, "only the budget-worth of new pages were fetched");
  assert.equal(second.json.page_returned, SEARCH_PAGE_WALK_MAX * 2 + 1);
});

test("a page the search does not have is reported as missing, not silently served as another", async () => {
  const payload = { list_widgets: [row("tokEnd1")], pagination: { has_next_page: false } };
  const r = await callTool("search_ads", { query: "page-shortfall-probe", page: 4, limit: 1 }, async () => jsonRes(payload));
  assert.equal(r.isError, false);
  assert.equal(r.json.page, 1);
  assert.equal(r.json.page_requested, 4);
  assert.equal(r.json.page_returned, 1);
  assert.match(String(r.json.page_note), /no page 4/);
});

// --- market_price --------------------------------------------------------
// The tool's whole value is arithmetic the caller can check, so these tests
// assert the arithmetic itself plus every honesty field around it: the sample
// size, what was excluded and why, and which comparison term produced the
// numbers.

const faDigits = (s) => String(s).replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const faPrice = (n) => `${faDigits(n.toLocaleString('en-US'))} تومان`;

const mktRow = (token, price) => ({
  widget_type: 'POST_ROW',
  data: { title: `m ${token}`, token, middle_description_text: price, top_description_text: '', image_count: 1, has_chat: true },
});

const mktPage = (rows, hasNext = false) => ({
  list_widgets: rows,
  pagination: hasNext ? { has_next_page: true, data: { last_post_date: 'd', search_uid: 'u' } } : { has_next_page: false },
});

const MKT_DETAILS = ({ leaf = 'light', city = 'کرج', district = 'گوهردشت', irr = null, description = 'ماشین تمیز', title = 'پراید وانت ۱۳۹۹' }) => ({
  sections: [
    { section_name: 'TITLE', widgets: [{ widget_type: 'LEGEND_TITLE_ROW', data: { title } }] },
    { section_name: 'DESCRIPTION', widgets: [{ widget_type: 'DESCRIPTION_ROW', data: { text: description } }] },
    {
      section_name: 'BREADCRUMB',
      widgets: [{
        data: {
          parent_items: [
            { title: 'وسایل نقلیه', action: { payload: { search_data: { form_data: { data: { category: { str: { value: 'vehicles' } } } } } } } },
            { title: 'خودرو', action: { payload: { search_data: { form_data: { data: { category: { str: { value: leaf } } } } } } } },
          ],
        },
      }],
    },
    ...(irr === null ? [] : [{ jsonld: { price: irr, priceCurrency: 'IRR' } }]),
  ],
  seo: { web_info: { city_persian: city, district_persian: district } },
  contact: { chat_enabled: true },
  webengage: { business_type: 'personal', business_ref: '' },
});

// Details lane and search lane on one stub, plus the request bodies the tool
// actually sent - the seeding rules are part of the contract.
function mktStub({ details = {}, pages = [] }) {
  const bodies = [];
  let n = 0;
  const impl = async (url, init) => {
    const u = String(url);
    if (u.includes('posts-v2')) {
      const token = u.split('/').pop();
      return jsonRes(details[token] ?? details.default);
    }
    bodies.push(JSON.parse(init.body));
    return jsonRes(pages[Math.min(n++, pages.length - 1)]);
  };
  impl.bodies = bodies;
  return impl;
}

const MKT_PRICES_M = [100, 110, 120, 130, 140, 150, 160, 170, 180, 190];
const mktRows = () => [
  ...MKT_PRICES_M.map((m, i) => mktRow(`tokMk${i}`, faPrice(m * 1000000))),
  mktRow('tokMkNeg', 'توافقی'),
  mktRow('tokMkOne', '۱ تومان'),
  // The ad under the lens appears in the list too: it must never be its own comparable.
  mktRow('tokMkt1', faPrice(120000000)),
];

test('compare_ads reports the set median, the spread and the reachability facts', async () => {
  // Two look-alike ads whose real difference is that one expires sooner and the
  // other cannot be messaged: exactly what price and spec columns miss.
  const pages = {
    tokCmpA2: DETAILS_WITH_META({
      sections: [
        ...DETAILS_SECTIONS().sections.filter((s) => !s.jsonld),
        { jsonld: { price: 2000000000, priceCurrency: 'IRR' } },
      ],
      seo: { unavailable_after: '2026-09-25T00:00:00', web_info: { city_persian: 'تهران', district_persian: 'ونک' } },
      contact: { chat_enabled: false },
      webengage: { business_type: 'marketplace', business_ref: 'St0reTok' },
    }),
    tokCmpB2: DETAILS_WITH_META({
      sections: [
        ...DETAILS_SECTIONS().sections.filter((s) => !s.jsonld),
        { jsonld: { price: 3000000000, priceCurrency: 'IRR' } },
      ],
    }),
  };
  const r = await callTool('compare_ads', { tokens: ['tokCmpA2', 'tokCmpB2'] }, mktStub({ details: pages }));
  assert.equal(r.isError, false);
  assert.equal(r.json.set_median_toman, 250000000);
  assert.equal(r.json.price_spread_toman.min, 200000000);
  assert.equal(r.json.price_spread_toman.max, 300000000);
  assert.equal(r.json.price_spread_percent, 50, 'the priciest is 50% above the cheapest');
  assert.equal(r.json.cheapest_token, 'tokCmpA2');
  assert.equal(r.json.priciest_token, 'tokCmpB2');
  assert.match(String(r.json.set_median_note), /not a market price/);
  const first = r.json.ads.find((a) => a.token === 'tokCmpA2');
  assert.equal(first.price_toman, 200000000);
  assert.equal(first.vs_set_median_percent, -20);
  assert.equal(first.chat_enabled, false, 'an ad nobody can message is a different proposition');
  assert.equal(first.expires_at, '2026-09-25T00:00:00');
  assert.equal(first.seller_type, 'marketplace');
});

test('compare_ads does not let one placeholder price drag the set median', async () => {
  const r = await callTool(
    'compare_ads',
    { tokens: ['tokCmpP1', 'tokCmpP2', 'tokCmpP3'] },
    mktStub({
      // One real-ish pair plus the "۱,۰۰۰ تومان / ask me" ad that makes the
      // middle of the set meaningless if it is counted like a price.
      details: {
        tokCmpP1: MKT_DETAILS({ irr: 1000000000 }),
        tokCmpP2: MKT_DETAILS({ irr: 2000000000 }),
        tokCmpP3: MKT_DETAILS({ irr: 10000 }),
      },
    })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.set_median_toman, 150000000, 'the middle of the two honest asks');
  assert.deepEqual(r.json.placeholder_price_tokens, ['tokCmpP3']);
  assert.match(String(r.json.placeholder_price_note), /placeholder in the price field/);
  assert.match(String(r.json.placeholder_price_note), /middle of the 2 honestly priced/);
  const ph = r.json.ads.find((a) => a.token === 'tokCmpP3');
  assert.equal(ph.price_is_placeholder, true, 'the ad is compared, its number is labelled');
  assert.equal(ph.price_toman, 1000, 'the seller number is kept as-is');
  assert.equal(ph.vs_set_median_percent, null, 'a placeholder cannot sit "100% below" a median');
  assert.equal(r.json.ads.find((a) => a.token === 'tokCmpP1').vs_set_median_percent, -33.3);
});

test('the batch and the compact card carry the placeholder flag too', async () => {
  const stub = mktStub({ details: { tokPh1: MKT_DETAILS({ irr: 10000 }), tokPh2: MKT_DETAILS({ irr: 1500000000 }) } });
  const batch = await callTool('get_ads_batch', { tokens: ['tokPh1', 'tokPh2'] }, stub);
  assert.equal(batch.isError, false);
  const flagged = batch.json.items.find((i) => i.token === 'tokPh1');
  assert.equal(flagged.price_is_placeholder, true);
  assert.equal(flagged.price_placeholder_kind, 'typed_thousand');
  assert.match(String(flagged.price_note), /ask me for the price/);
  assert.ok(!('price_is_placeholder' in batch.json.items.find((i) => i.token === 'tokPh2')));
  const compact = await callTool('ad_details', { token: 'tokPh1', detail: 'compact' }, stub);
  assert.equal(compact.json.price_is_placeholder, true, 'the compact card must not hide the one number a caller acts on');
  assert.match(String(compact.json.price_note), /ask me for the price/);
});

test('market_price places one ad against the sample and shows its arithmetic', async () => {
  const stub = mktStub({ details: { tokMkt1: MKT_DETAILS({ irr: 1200000000 }) }, pages: [mktPage(mktRows())] });
  const r = await callTool('market_price', { token: 'tokMkt1' }, stub);
  assert.equal(r.isError, false);
  // A 1-Toman listing is a placeholder, not a bargain: it is out of the median.
  assert.equal(r.json.sample.priced_ads, 10);
  assert.equal(r.json.sample.placeholder_prices_excluded, 1);
  assert.equal(r.json.sample.negotiable_ads_excluded, 1);
  assert.equal(r.json.sample.min_toman, 100000000);
  assert.equal(r.json.sample.p25_toman, 122500000);
  assert.equal(r.json.sample.median_toman, 145000000);
  assert.equal(r.json.sample.p75_toman, 167500000);
  assert.equal(r.json.sample.max_toman, 190000000);
  assert.equal(r.json.comparison.price_toman, 120000000);
  assert.equal(r.json.comparison.position, 'below_median');
  assert.equal(r.json.comparison.vs_median_percent, -17.2);
  assert.equal(r.json.comparison.percentile, 20);
  assert.match(r.json.comparison.read, /below the median of the 10/);
  // The placeholder ad is shown with its own note - out of the maths, not out of
  // the answer.
  assert.equal(r.json.sample_ads_placeholder_prices.length, 1);
  assert.equal(r.json.sample_ads_placeholder_prices[0].token, 'tokMkOne');
  assert.equal(r.json.sample_ads_placeholder_prices[0].price_is_placeholder, true);
  assert.match(String(r.json.sample_ads_placeholder_prices[0].price_note), /ask me for the price/);
  assert.match(String(r.json.placeholder_prices_note), /kept out of the median and the quartiles/);
  const shown = JSON.stringify([r.json.sample_ads_cheapest, r.json.sample_ads_near_median]);
  assert.ok(!shown.includes('tokMkt1'), 'the ad is never its own comparable');
  // The ad seeded the comparison: its own leaf, its own city, its own title.
  assert.equal(r.json.category, 'light');
  assert.equal(r.json.comparison_term_source, 'ad title');
  assert.match(String(stub.bodies[0].search_data.query), /پراید/);
  assert.deepEqual(stub.bodies[0].city_ids, ['2']);
  assert.equal(stub.bodies[0].search_data.form_data.data.category.str.value, 'light');
  assert.match(String(r.json.not_an_appraisal), /median of the ads/);
  assert.equal(r.json.enough_comparables, true);
});

test('market_price never places a placeholder-priced ad against the median', async () => {
  // The ad under the lens priced ۱,۰۰۰ (the dealer "ask me" shape): a
  // confident "-99.9% below the median" verdict on that number is nonsense,
  // and INSTRUCTIONS promises every reported price carries its flag.
  const stub = mktStub({ details: { tokPhMkt: MKT_DETAILS({ irr: 10000 }) }, pages: [mktPage(mktRows())] });
  const r = await callTool('market_price', { token: 'tokPhMkt' }, stub);
  assert.equal(r.isError, false);
  assert.equal(r.json.ad.price_is_placeholder, true, 'the flag rides the ad under the lens');
  assert.match(String(r.json.ad.price_note), /ask me for the price/);
  assert.equal(r.json.comparison.position, 'unknown');
  assert.equal(r.json.comparison.vs_median_percent, undefined, 'no percentage against a number that is not a price');
  assert.equal(r.json.comparison.percentile, undefined);
  assert.match(String(r.json.comparison.read), /placeholder/);
  assert.match(String(r.json.comparison.read), /comparable ads ask a median of/, 'the market still travels');
});

test('market_price widens to the whole category when the ad title matches too little', async () => {
  const few = mktPage([mktRow('tokFw1', faPrice(100000000)), mktRow('tokFw2', faPrice(120000000))]);
  const wide = mktPage(MKT_PRICES_M.map((m, i) => mktRow(`tokWide${i}`, faPrice(m * 1000000))));
  // Titles are unique per test: the cache is process-wide, and a search body
  // that repeats an earlier one would be served from cache instead of the stub.
  const stub = mktStub({ details: { tokFw0: MKT_DETAILS({ irr: 1000000000, title: 'سمسار فروش ویژه کاشان' }) }, pages: [few, wide] });
  const r = await callTool('market_price', { token: 'tokFw0' }, stub);
  assert.equal(r.isError, false);
  assert.equal(r.json.comparison_term_widened, true);
  assert.equal(r.json.comparison_term, null);
  assert.equal(r.json.comparison_term_source, 'whole category');
  assert.match(String(r.json.comparison_term_note), /too few for a median/);
  assert.ok(r.json.sample.priced_ads >= 8, 'the widened sample is a real one');
  assert.ok(stub.bodies[0].search_data.query !== undefined, 'first attempt carried the ad title');
  assert.equal(stub.bodies[stub.bodies.length - 1].search_data.query, undefined, 'widened attempt dropped it');
});

test('market_price refuses to dress a thin sample up as a benchmark', async () => {
  const rows = [mktRow('tokTh1', faPrice(100000000)), mktRow('tokTh2', faPrice(130000000)), mktRow('tokTh3', faPrice(160000000))];
  const r = await callTool('market_price', { category: 'mobile-phones', city: 'tehran', query: 'thin-sample-probe' }, mktStub({ pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.enough_comparables, false);
  assert.equal(r.json.sample.priced_ads, 3);
  assert.match(String(r.json.thin_sample_note), /fewer than 8/);
  assert.equal(r.json.comparison_term_source, 'query argument');
  assert.equal(r.json.comparison, undefined, 'no token means no percentile to claim');
});

test('an ad with no price line at all is reported, not left as an empty comparison', async () => {
  // رهن کامل: the payload carries a deposit row and no rent row. The breadcrumb
  // is what seeds the scope, so it rides along exactly as it does live.
  const rentScope = MKT_DETAILS({ leaf: 'apartment-rent', city: 'تهران', title: 'رهن کامل ۱۲۰ متری' });
  const details = {
    tokRahn1: {
      ...rentScope,
      sections: [
        ...rentScope.sections,
        {
          section_name: 'LIST_DATA',
          widgets: [
            {
              widget_type: 'GROUP_INFO_ROW',
              data: { items: [{ title: 'متراژ', value: '۱۲۰' }, { title: 'ودیعه', value: '‏۵,۵۰۰,۰۰۰,۰۰۰ تومان' }] },
            },
          ],
        },
      ],
    },
  };
  const rows = MKT_PRICES_M.map((m, i) => mktRow(`tokRahn${i}`, faPrice(m * 1000000)));
  const r = await callTool('market_price', { token: 'tokRahn1', max_sample: 48 }, mktStub({ details, pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.comparison.price_toman, null);
  assert.equal(r.json.comparison.position, 'unknown');
  assert.match(String(r.json.comparison.read), /no price/);
  assert.match(String(r.json.comparison.read), /deposit/, 'the deposit is named, and named as not a price');
  assert.equal(r.json.ad.deposit_toman, 5500000000);
});

test('a rent median is the median of whole units, with room shares named and counted', async () => {
  // Measured live 2026-09-21: a low-deposit Tehran rent search carried 5 room
  // shares among 30 ads, and leaving them in moved the median rent by 17.9% -
  // enough to turn an honest flat into an "above market" one.
  const row = (token, price, title) => ({
    widget_type: 'POST_ROW',
    data: { title, token, middle_description_text: faPrice(price), top_description_text: '', image_count: 1, has_chat: true },
  });
  const rows = [
    ...[100, 110, 120, 130, 140].map((m, i) => row(`tokWhole${i}`, m * 1000000, `آپارتمان ۸۰ متری ${i}`)),
    ...[2, 3, 5, 8, 10].map((m, i) => row(`tokShareR${i}`, m * 1000000, `همخونه در تهران ${i}`)),
  ];
  const r = await callTool('market_price', { category: 'apartment-rent', city: 'tehran', query: 'shared-housing-probe-a' }, mktStub({ pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.sample.priced_ads, 5, 'the median is built from the whole units');
  assert.equal(r.json.sample.shared_housing_excluded, 5);
  assert.equal(r.json.sample.median_toman, 120000000, 'not 55,000,000, which is what mixing rooms in produced');
  assert.equal(r.json.sample_ads_shared_housing.length, 3, 'the shares are shown, never hidden');
  assert.equal(r.json.sample_ads_shared_housing[0].shared_housing, true);
  assert.match(String(r.json.shared_housing_note), /room's price/);
  assert.match(String(r.json.shared_housing_note), /kept out of the median/);
});

test('a rent sample that is nothing but room shares says so instead of dressing the median up', async () => {
  const row = (token, price, title) => ({
    widget_type: 'POST_ROW',
    data: { title, token, middle_description_text: faPrice(price), top_description_text: '', image_count: 1, has_chat: true },
  });
  // A "همخونه" search is the shape this exists for: every priced ad is a room.
  const rows = [2, 3, 4, 5, 6, 7, 8, 9, 10].map((m, i) => row(`tokAllShare${i}`, m * 1000000, `همخونه در تهران ${i}`));
  const r = await callTool('market_price', { category: 'apartment-rent', city: 'tehran', query: 'shared-housing-probe-c' }, mktStub({ pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.sample.priced_ads, 9, 'the rooms are still the sample - they are real ads');
  assert.equal(r.json.sample.shared_housing_excluded, undefined, 'nothing was dropped');
  assert.match(String(r.json.shared_housing_note), /no whole unit's price is in the median/);
  assert.match(String(r.json.shared_housing_note), /median of room shares/);
  assert.equal(r.json.sample_ads_shared_housing.length, 3);
});

test('a whole unit whose price is a placeholder never anchors the rent median', async () => {
  // The cut counts whole units, and a typed ۱,۰۰۰ is not a whole unit's rent.
  // Counting it as one turned the floor inside out: six whole units typed
  // ۱,۰۰۰ beside nine room shares at 5,000,000 dropped every honest number in
  // the sample and answered "median 1,000 Toman, 9 ads excluded" - the
  // placeholder cut cannot catch them either, because it measures against a
  // median those very ads would be the whole of.
  const row = (token, price, title) => ({
    widget_type: 'POST_ROW',
    data: { title, token, middle_description_text: faPrice(price), top_description_text: '', image_count: 1, has_chat: true },
  });
  const rows = [
    ...[1, 2, 3, 4, 5, 6].map((i) => row(`tokPlaceW${i}`, 1000, `آپارتمان ۸۰ متری دوخواب ${i}`)),
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => row(`tokPlaceS${i}`, 5000000, `همخونه خانم ${i}`)),
  ];
  const r = await callTool('market_price', { category: 'apartment-rent', city: 'tehran', query: 'shared-housing-probe-d' }, mktStub({ pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.sample.median_toman, 5000000, 'the honest numbers set the median, not the typed ۱,۰۰۰');
  assert.equal(r.json.sample.shared_housing_excluded, undefined, 'nothing honest was dropped');
  assert.match(String(r.json.shared_housing_note), /no whole unit's price is in the median/);
  assert.match(String(r.json.placeholder_prices_note), /kept out of the median/);
});

test('a rent sample too thin to spare its room shares keeps them and says so', async () => {
  const row = (token, price, title) => ({
    widget_type: 'POST_ROW',
    data: { title, token, middle_description_text: faPrice(price), top_description_text: '', image_count: 1, has_chat: true },
  });
  const rows = [
    row('tokThinW1', 100000000, 'آپارتمان ۹۰ متری الف'),
    row('tokThinW2', 120000000, 'آپارتمان ۹۰ متری ب'),
    row('tokThinS1', 3000000, 'همخونه در ونک'),
  ];
  const r = await callTool('market_price', { category: 'apartment-rent', city: 'tehran', query: 'shared-housing-probe-b' }, mktStub({ pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.sample.priced_ads, 3, 'dropping the share would leave two ads, which is not a median');
  assert.equal(r.json.sample.shared_housing_excluded, undefined);
  assert.match(String(r.json.shared_housing_note), /too few to set the room shares aside/);
});

test('a negotiable ad has no percentile, and a rent sample says the compared number is the rent', async () => {
  const rows = MKT_PRICES_M.map((m, i) => mktRow(`tokNeg${i}`, faPrice(m * 1000000)));
  const details = { tokNegRent: MKT_DETAILS({ leaf: 'apartment-rent', city: 'شیراز', irr: null, description: 'قیمت توافقی' }) };
  const r = await callTool('market_price', { token: 'tokNegRent' }, mktStub({ details, pages: [mktPage(rows)] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.comparison.price_toman, null);
  assert.equal(r.json.comparison.position, 'unknown');
  assert.match(r.json.comparison.read, /توافقی/);
  assert.match(String(r.json.metric_note), /monthly rent/);
  assert.equal(r.json.category, 'apartment-rent');
});

test('market_price asks for a token or a category instead of inventing a market', async () => {
  const r = await callTool('market_price', {});
  assert.equal(r.isError, true);
  assert.match(r.text, /needs either a "token"/);
  assert.match(r.text, /or a "category"/);
});

test('a token whose payload carries no breadcrumb asks for a category, without pretending no token was given', async () => {
  const noBreadcrumb = { sections: [{ section_name: 'TITLE', widgets: [{ widget_type: 'LEGEND_TITLE_ROW', data: { title: 'بدون بردکرامب' } }] }] };
  const r = await callTool('market_price', { token: 'tokNoCrumb' }, mktStub({ details: { tokNoCrumb: noBreadcrumb }, pages: [mktPage([])] }));
  assert.equal(r.isError, true);
  assert.match(r.text, /breadcrumb/);
  assert.doesNotMatch(r.text, /needs either a "token"/, "a caller that passed a token must not be told to pass one");
});

test('market_price refuses a category that is not a Divar leaf', async () => {
  const r = await callTool('market_price', { category: 'not-a-category-xyz' });
  assert.equal(r.isError, true);
  assert.match(r.text, /is not a Divar category/);
});

test('a brand_model with no model list behind it is reported, never silently dropped', async () => {
  const rows = MKT_PRICES_M.map((m, i) => mktRow(`tokBr${i}`, faPrice(m * 1000000)));
  const r = await callTool(
    'market_price',
    { category: 'apartment-sell', city: 'تبریز', query: 'brand-note-probe', brand_model: 'pride' },
    mktStub({ pages: [mktPage(rows)] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.brand_model_not_applied, 'pride');
  assert.match(String(r.json.brand_model_note), /model list to filter by/);
});

test('a sold or removed ad is reported as such, not priced against nothing', async () => {
  // An empty payload is what Divar serves for a token whose ad is gone.
  const empty = { sections: [], seo: {}, contact: {}, webengage: {} };
  const r = await callTool('market_price', { token: 'tokGone1' }, mktStub({ details: { default: empty }, pages: [mktPage([])] }));
  assert.equal(r.isError, true);
  assert.match(r.text, /sold or removed/);
});

// --- scanning a whole page window (`pages`) ------------------------------
// Divar serves page N only through the continuation data of pages 1..N-1, so
// "show me more of this search" means walking and merging. Two things it must
// never do: claim Divar has more pages than it answered with, and spend more
// upstream fetches than the shared per-call budget.

test("`pages` merges the window and stops where Divar says the list ends", async () => {
  let calls = 0;
  const chain = () => {
    const i = calls++;
    return jsonRes({
      list_widgets: [row(`tokMerge${i + 1}`)],
      pagination:
        i < 2
          ? { has_next_page: true, data: { last_post_date: `d${i}`, search_uid: `u${i}` } }
          : { has_next_page: false },
    });
  };
  const r = await callTool("search_ads", { query: "merge-window-probe", pages: 5, limit: 10 }, chain);
  assert.equal(r.isError, false);
  assert.equal(calls, 3, "the walk stops the moment the list ends, not at the requested count");
  assert.equal(r.json.pages_requested, 5);
  assert.equal(r.json.pages_returned, 3);
  assert.equal(r.json.candidates, 3, "every merged page contributes to the pool");
  assert.equal(r.json.returned, 3);
  assert.equal(r.json.has_next_page, false, "an ended list must not be advertised as having more pages");
  assert.ok(!/More pages exist/.test(String(r.json.note ?? "")), "and no note claiming otherwise");
});

test("`pages` reports more pages only when the last fetched page really had them", async () => {
  let calls = 0;
  const chain = () => {
    calls++;
    return jsonRes({
      list_widgets: [row(`tokLong${calls}`)],
      pagination: { has_next_page: true, data: { last_post_date: `d${calls}`, search_uid: `u${calls}` } },
    });
  };
  const r = await callTool("search_ads", { query: "merge-long-probe", pages: 4, limit: 10 }, chain);
  assert.equal(r.isError, false);
  assert.equal(calls, 4);
  assert.equal(r.json.pages_returned, 4);
  assert.equal(r.json.has_next_page, true);
  assert.match(String(r.json.note ?? ""), /raise "pages"/);
});

test("a merge never exceeds the per-call page budget", async () => {
  const { SEARCH_PAGE_WALK_MAX } = await import("../dist/config.js");
  let calls = 0;
  const chain = () => {
    calls++;
    return jsonRes({
      list_widgets: [row(`tokBudget${calls}`)],
      pagination: { has_next_page: true, data: { last_post_date: `d${calls}`, search_uid: `u${calls}` } },
    });
  };
  const r = await callTool("search_ads", { query: "merge-budget-probe", pages: 5, limit: 10 }, chain);
  assert.equal(r.isError, false);
  assert.equal(calls, SEARCH_PAGE_WALK_MAX, "page 1 plus the walk budget - the same ceiling the `page` walk has");
  assert.equal(r.json.pages_returned, SEARCH_PAGE_WALK_MAX);
});

test("`pages` and a page number above 1 are refused together", async () => {
  const r = await callTool("search_ads", { query: "merge-conflict-probe", pages: 3, page: 2, limit: 1 });
  assert.equal(r.isError, true);
  assert.match(r.text, /not both/);
  assert.match(r.text, /"pages"/);
});

// --- find_best_value: category and price honesty -------------------------

test("find_best_value refuses an unknown category instead of letting Divar 400", async () => {
  const r = await callTool("find_best_value", { query: "پراید", category: "not-a-category", budget_toman: 900000000 });
  assert.equal(r.isError, true, "this used to reach Divar and come back as 'rephrase your query'");
  assert.match(r.text, /is not a Divar category/);
  assert.match(r.text, /divar_suggest/);
});

test("find_best_value folds the cars alias to the filter-capable light leaf", async () => {
  let body = null;
  const r = await callTool(
    "find_best_value",
    { query: "best-alias-probe", category: "cars", budget_toman: 900000000, limit: 1 },
    async (_u, init) => {
      body = JSON.parse(init.body);
      return jsonRes({ list_widgets: [row("tokAlias1", "۱۰۰,۰۰۰,۰۰۰ تومان")], pagination: { has_next_page: false } });
    }
  );
  assert.equal(r.isError, false);
  assert.equal(body.search_data.form_data.data.category.str.value, "light");
});

test("find_best_value labels placeholder prices and ranks them after honest asks", async () => {
  const rows = [
    ...Array.from({ length: 9 }, (_, i) => row(`tokBv${i}`, faPrice((100 + i * 10) * 1000000))),
    row("tokBvJunk", "۱,۰۰۰ تومان"),
  ];
  const r = await callTool(
    "find_best_value",
    { query: "best-placeholder-probe", budget_toman: 500000000, limit: 10 },
    async () => jsonRes({ list_widgets: rows, pagination: { has_next_page: false } })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.placeholder_price_ads, 1);
  assert.match(String(r.json.placeholder_price_note), /placeholder rather than an asking price/);
  assert.equal(r.json.honestly_priced_in_budget, 9);
  // Kept, not dropped: the listing is real, only its number is not an ask.
  const junk = r.json.picks.find((p) => p.token === "tokBvJunk");
  assert.ok(junk, "a placeholder-priced ad is a real listing and stays in the answer");
  assert.equal(junk.price_is_placeholder, true);
  assert.equal(junk.price_placeholder_kind, "typed_thousand");
  assert.match(String(junk.price_note), /1,000 Toman/);
  assert.match(String(junk.why[0]), /PLACEHOLDER/);
  assert.equal(r.json.picks[r.json.picks.length - 1].token, "tokBvJunk", "labelled, but never ahead of an honest ask");
  assert.equal(r.json.cheapest_toman, 100000000, "a placeholder cannot set the cheapest price");
  assert.equal(r.json.picks[0].token, "tokBv8", "the strongest honest ask this budget reaches leads the list");
});

test("find_best_value spends the budget instead of ranking the cheapest thing first", async () => {
  // The live shape of the failure this covers: a 50,000,000-Toman hunt for a
  // phone answered with a 4,900,000-Toman dumb phone and a 9,800,000-Toman store
  // teaser as the best value it could find. Nothing in the old ranking used the
  // budget, so "best under Y" came back as "cheapest that fits Y".
  const rows = [
    row("tokLow1", faPrice(5000000)),
    row("tokLow2", faPrice(12000000)),
    row("tokMid1", faPrice(30000000)),
    row("tokTop1", faPrice(49000000)),
  ];
  const r = await callTool(
    "find_best_value",
    { query: "best-spend-probe", budget_toman: 50000000, limit: 4 },
    async () => jsonRes({ list_widgets: rows, pagination: { has_next_page: false } })
  );
  assert.equal(r.isError, false);
  assert.deepEqual(
    r.json.picks.map((p) => p.token),
    ["tokTop1", "tokMid1", "tokLow2", "tokLow1"],
    "what the budget reaches comes first"
  );
  assert.equal(r.json.cheapest_toman, 5000000, "the floor of the same pool is still named");
  assert.match(String(r.json.picks_note), /cheapest-first/, "the ordering is stated, not implied");
  assert.match(String(r.json.picks[0].why.join(" ")), /98% of this budget/, "the why line names how much of the budget is used");
});

test("a store ad parked at the cap cannot win a price band", async () => {
  // Instalment teasers park exactly at the caller's cap: live 2026-09-21, phones
  // under a 50,000,000-Toman cap returned a wall of one-photo store ads at exactly
  // 50,000,000 reading نقد و اقساط / بدون پیش‌پرداخت, where the number is a down
  // payment. Price alone cannot tell one from a real handset - 50,000,000 is just
  // larger than 49,650,000 - so the band has to.
  const shopRow = (token) => ({
    widget_type: "POST_ROW",
    data: {
      title: `t ${token}`, token, middle_description_text: faPrice(50000000),
      top_description_text: "", image_count: 1, has_chat: true, red_text: "فروشگاه",
    },
  });
  const rows = [shopRow("tokShop"), row("tokPriv", faPrice(49650000))];
  const r = await callTool(
    "find_best_value",
    { query: "best-tie-probe", budget_toman: 50000000, limit: 2 },
    async () => jsonRes({ list_widgets: rows, pagination: { has_next_page: false } })
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.picks.map((p) => p.token), ["tokPriv", "tokShop"]);
  assert.deepEqual(r.json.picks[1].badges, ["shop"], "the store ad keeps its badge - it is ranked, not hidden");
});

test("the price band comes from the market, not the caller's round number", async () => {
  // With a 999,999,999-Toman budget the whole phone market fits inside one
  // budget-sized band, and photos deciding there would promote a 10,000,000-Toman
  // ad over the 60,000,000-Toman one the money really reaches. The band is the
  // median of the uncapped page instead: 145,000,000 -> 14,500,000.
  const withPhotos = (token, n, price) => ({
    widget_type: "POST_ROW",
    data: { title: `t ${token}`, token, middle_description_text: price, top_description_text: "", image_count: n, has_chat: true },
  });
  const rows = [withPhotos("tokReach", 2, faPrice(60000000)), withPhotos("tokManyPhotos", 5, faPrice(10000000))];
  const scaleRows = MKT_PRICES_M.map((m, i) => withPhotos(`tokMk${i}`, 1, faPrice(m * 1000000)));
  const stub = async (_u, init) => {
    const body = JSON.parse(init.body);
    const capped = body.search_data.form_data.data.price !== undefined;
    return jsonRes(mktPage(capped ? rows : scaleRows));
  };
  const r = await callTool("find_best_value", { query: "band-probe", budget_toman: 999999999, limit: 2 }, stub);
  assert.equal(r.isError, false);
  assert.equal(r.json.market_scale.median_toman, 145000000, "the uncapped page is the band's basis");
  assert.equal(r.json.picks[0].token, "tokReach", "between bands the money decides, not the photo count");
});

test("a small pool's placeholder is flagged by shape, with no market cut invented for it", async () => {
  const rows = [row("tokSm1", "۱۰۰,۰۰۰,۰۰۰ تومان"), row("tokSm2", "۱۲۰,۰۰۰,۰۰۰ تومان"), row("tokSmJunk", "۱,۰۰۰ تومان")];
  const r = await callTool(
    "find_best_value",
    { query: "best-small-pool-probe", budget_toman: 500000000, limit: 3 },
    async () => jsonRes({ list_widgets: rows, pagination: { has_next_page: false } })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.picks.length, 3, "three ads are still three ads");
  assert.equal(r.json.placeholder_price_ads, 1);
  assert.match(
    String(r.json.placeholder_price_note),
    /rank after the honestly priced picks/,
    "the flag is about this ad's own number, not about a median three ads cannot establish"
  );
  assert.doesNotMatch(String(r.json.placeholder_price_note), /under 5%/);
});

test("a budget no real ad sits under still returns the ads - labelled, with the real market beside them", async () => {
  // Live shape of the failure this covers: a hunt for a Pride with a 1,000,000
  // Toman budget returned three 1,000-Toman ads as "best value".
  const junkRows = [mktRow("tokJunk1", "۱,۰۰۰ تومان"), mktRow("tokJunk2", "۱,۰۰۰ تومان"), mktRow("tokJunk3", "۱ تومان")];
  const realRows = MKT_PRICES_M.map((m, i) => mktRow(`tokReal${i}`, faPrice(m * 1000000)));
  const stub = async (_u, init) => {
    const body = JSON.parse(init.body);
    const capped = body.search_data.form_data.data.price !== undefined;
    return jsonRes(mktPage(capped ? junkRows : realRows));
  };
  const r = await callTool("find_best_value", { query: "absurd-budget-probe", budget_toman: 5000000, limit: 3 }, stub);
  assert.equal(r.isError, false);
  assert.equal(r.json.picks.length, 3, "the ads are kept and labelled, not swallowed");
  assert.ok(r.json.picks.every((p) => p.price_is_placeholder === true));
  assert.equal(r.json.honestly_priced_in_budget, 0);
  assert.equal(r.json.cheapest_toman, null);
  assert.equal(r.json.market_scale.median_toman, 145000000, "the uncapped page supplies the scale");
  assert.match(String(r.json.budget_note), /honest asking price/);
  assert.match(String(r.json.budget_note), /5,000,000/, "the budget that failed is named");
  assert.match(String(r.json.budget_note), /145,000,000/, "the real market is named too");
  assert.match(String(r.json.market_scale_note), /WITHOUT the price cap/);
});

// --- details-lane facts that were never on the wire ----------------------

test("ad_details reports no row-only facts it never fetched", async () => {
  const r = await callTool("ad_details", { token: "tokNb2ab" }, async () => jsonRes(DETAILS_WITH_META()));
  assert.equal(r.isError, false);
  for (const k of ["badges", "has_video", "time_ago"]) {
    assert.ok(!(k in r.json), `${k} must be absent on the details lane, not false/[] - it lives on the search row`);
  }
});

test("the chat flag follows the contact block, so the two names cannot disagree", async () => {
  // A payload whose row-level has_chat says false while the seller accepts chat.
  const page = DETAILS_WITH_META({ has_chat: false });
  const r = await callTool("ad_details", { token: "tokChatSrc" }, async () => jsonRes(page));
  assert.equal(r.json.chat_enabled, true);
  assert.equal(r.json.has_chat, true);
});

test("a batch card carries the facts that decide whether an ad is still chaseable", async () => {
  // Live 2026-09-21: the batch lane returned price and specs only, so a
  // shortlist of rent ads said nothing about the seller being an agency (raw
  // business_type "premium-panel") or about the ad expiring tomorrow - both of
  // which rode the payload this call already fetched.
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const page = DETAILS_WITH_META({ webengage: { business_type: "premium-panel", business_ref: "YlJmIThn" } });
  const stub = async () => json(page);
  const batch = await callTool("get_ads_batch", { tokens: ["tokMeta5"] }, stub);
  assert.equal(batch.isError, false);
  const card = batch.json.items[0];
  assert.equal(card.expires_at, "2026-10-04T20:55:13.271067");
  assert.equal(card.chat_enabled, true);
  assert.equal(card.seller_type, "premium-panel", "Divar's raw business_type travels as it is, never translated");
  assert.equal(card.business_token, "YlJmIThn", "the ref is what proves a business identity, not the label");
  // The comparison lane names the same business, so the two cannot disagree.
  const cmp = await callTool("compare_ads", { tokens: ["tokMeta5", "tokMeta6"] }, stub);
  assert.equal(cmp.json.ads[0].business_token, "YlJmIThn");
});

test("a batch card carries a rental's deposit, and both numbers keep their own honesty flag", async () => {
  // price_toman on a rent ad is the monthly rent, so a shortlist without the
  // deposit is missing the number that decides affordability - and the deposit
  // line is read separately, so it can be a typed placeholder while the rent is
  // an honest ask.
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const rent = {
    sections: [
      { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "همخونه در تهرانپارس" } }] },
      {
        section_name: "LIST_DATA",
        widgets: [
          {
            widget_type: "GROUP_INFO_ROW",
            data: { items: [{ title: "ودیعه", value: "‏۱,۰۰۰ تومان" }, { title: "اجارهٔ ماهانه", value: "‏۱۲,۰۰۰,۰۰۰ تومان" }] },
          },
        ],
      },
    ],
    seo: { web_info: { city_persian: "تهران", district_persian: "تهرانپارس" } },
    contact: { chat_enabled: false },
  };
  const batch = await callTool("get_ads_batch", { tokens: ["tokRentB1"] }, async () => json(rent));
  assert.equal(batch.isError, false);
  const card = batch.json.items[0];
  assert.equal(card.price_toman, 12000000, "the rent is the price, exactly as the search card reports it");
  assert.equal(card.deposit_toman, 1000, "the seller's own deposit number is carried, not rewritten");
  assert.equal(card.deposit_is_placeholder, true);
  assert.match(String(card.deposit_note), /deposit/);
  assert.ok(!card.price_is_placeholder, "an honest rent stays honest beside a fake deposit");
  assert.equal(card.shared_housing, true, "the title says this is a room, not a flat");
  // A sale ad has no deposit line at all: the field must not appear as a zero.
  const sale = await callTool("get_ads_batch", { tokens: ["tokSaleB1"] }, async () => json(DETAILS_SECTIONS()));
  assert.ok(!("deposit_toman" in sale.json.items[0]));
  assert.ok(!("deposit_is_placeholder" in sale.json.items[0]));
  assert.ok(!("shared_housing" in sale.json.items[0]));
  // An honest rental deposit is not marked either: on a 358-ad probe the flag
  // fired 2 times, so it rides only when it fires rather than sitting as false
  // on every card in every list.
  const honest = await callTool("get_ads_batch", { tokens: ["tokRentB2"] }, async () =>
    json({
      sections: [
        { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "آپارتمان ۹۰ متری" } }] },
        {
          section_name: "LIST_DATA",
          widgets: [
            {
              widget_type: "GROUP_INFO_ROW",
              data: { items: [{ title: "ودیعه", value: "‏۳۰۰,۰۰۰,۰۰۰ تومان" }, { title: "اجارهٔ ماهانه", value: "‏۲۰,۰۰۰,۰۰۰ تومان" }] },
            },
          ],
        },
      ],
    })
  );
  assert.equal(honest.json.items[0].deposit_toman, 300000000);
  assert.ok(!("deposit_is_placeholder" in honest.json.items[0]));
  assert.ok(!("shared_housing" in honest.json.items[0]));
});

test("the compact details card names who is selling and whether chat is on", async () => {
  const json = (txt) => new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
  const page = DETAILS_WITH_META({
    webengage: { business_type: "premium-panel", business_ref: "AgencyTok2" },
    contact: { chat_enabled: false },
  });
  const r = await callTool("ad_details", { token: "tokCompact1", detail: "compact" }, async () => json(page));
  assert.equal(r.isError, false);
  assert.equal(r.json.seller_type, "premium-panel");
  assert.equal(r.json.business_token, "AgencyTok2", "an agency is a fact a shortlist needs, not a guess");
  assert.equal(r.json.has_chat, false);
  assert.ok(!("description" in r.json), "compact stays compact");
});

test("get_ads_batch does not invent row badges either", async () => {
  const r = await callTool("get_ads_batch", { tokens: ["tokNb1ab"] }, async () => jsonRes(DETAILS_WITH_META()));
  assert.equal(r.isError, false);
  assert.ok(!("badges" in r.json.items[0]));
  assert.equal(r.json.items[0].token, "tokNb1ab");
  assert.equal(r.json.items[0].city, "تهران");
});

// --- price_reading: the finding as evidence, not as a verdict -------------
// The legacy flag says WHAT was found; price_reading says what was measured,
// how strong the evidence is and which numbers it was judged against - so the
// caller weighs the finding instead of trusting a boolean this server chose.
// Nothing about the old fields changes: these tests assert both together.

const READING_ROWS = () => [
  ...MKT_PRICES_M.map((m, i) => mktRow(`tokSig${i}`, faPrice(m * 1000000))),
  // A real-looking number that is far under the market: no shape rule can see
  // this one - only a sample can, and a sample can be wrong, which is why the
  // signal says so instead of just being true.
  mktRow("tokSigLow", faPrice(3000000)),
];

test("a price far under the sample is a signal carrying its own evidence", async () => {
  const r = await callTool(
    "market_price",
    { category: "light", city: "tehran", query: "reading-signal-probe-a" },
    mktStub({ pages: [mktPage(READING_ROWS())] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.sample.median_toman, 145000000, "the arithmetic is untouched");
  assert.equal(r.json.sample.placeholder_prices_excluded, 1);
  const flagged = r.json.sample_ads_placeholder_prices[0];
  assert.equal(flagged.token, "tokSigLow");
  assert.equal(flagged.price_placeholder_kind, "far_below_market", "the legacy flag still fires");
  const reading = flagged.price_reading;
  assert.equal(reading.stated_toman, 3000000, "the seller's number is kept as typed");
  assert.equal(reading.read, "suspect");
  assert.equal(reading.strength, "strong", "measured, not certain: a sample can be thin");
  assert.equal(reading.because.length, 1);
  const sig = reading.because[0];
  assert.equal(sig.signal, "far_below_market");
  assert.equal(sig.evidence.median_toman, 140000000, "the median it was judged against, not the answer median");
  assert.equal(sig.evidence.share_percent, 2.14, "three significant digits, never a rounded-away 0");
  assert.equal(sig.evidence.threshold_percent, 5);
  assert.equal(sig.evidence.sample_ads, 11, "the pool the median was taken over travels with the signal");
  assert.match(String(sig.fact), /2\.14% of/);
});

test("market_price publishes the same pool under every cut it made", async () => {
  const r = await callTool(
    "market_price",
    { category: "light", city: "tehran", query: "reading-views-probe-a" },
    mktStub({ pages: [mktPage(READING_ROWS())] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.sample_view_used, "honest_asks");
  assert.equal(r.json.sample_views.as_fetched.priced_ads, 11);
  assert.equal(r.json.sample_views.as_fetched.median_toman, 140000000, "every number as typed");
  assert.equal(r.json.sample_views.as_fetched.min_toman, 3000000, "the raw reading starts at the low ad");
  assert.equal(r.json.sample_views.honest_asks.priced_ads, 10);
  assert.equal(r.json.sample_views.honest_asks.median_toman, 145000000, "the reading the sample above used");
  assert.equal(r.json.sample_views.honest_asks.left_out_ads, 1);
  assert.deepEqual(r.json.sample_views_left_out.honest_asks, ["tokSigLow"], "the dropped ad is named, not buried");
  assert.ok(!("whole_units" in r.json.sample_views), "no room shares, so no second cut to offer");
  assert.match(String(r.json.sample_views_note), /as_fetched is every priced ad as typed/);
  assert.match(String(r.json.sample_views_note), /judge for yourself/);
  assert.match(String(r.json.sample_views_note), /the caller's call/);
});

test("a rent sample offers both of its cuts to the reader", async () => {
  const row = (token, price, title) => ({
    widget_type: "POST_ROW",
    data: { title, token, middle_description_text: faPrice(price), top_description_text: "", image_count: 1, has_chat: true },
  });
  const rows = [
    ...[100, 110, 120, 130, 140].map((m, i) => row(`tokRvW${i}`, m * 1000000, `آپارتمان ۸۰ متری ${i}`)),
    ...[2, 3, 5, 8, 10].map((m, i) => row(`tokRvS${i}`, m * 1000000, `همخونه در تهران ${i}`)),
  ];
  const r = await callTool(
    "market_price",
    { category: "apartment-rent", city: "tehran", query: "reading-views-probe-b" },
    mktStub({ pages: [mktPage(rows)] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.sample_view_used, "whole_units");
  assert.equal(r.json.sample_views.as_fetched.priced_ads, 10, "rooms and flats together, as fetched");
  assert.equal(r.json.sample_views.whole_units.priced_ads, 5);
  assert.equal(r.json.sample_views.whole_units.left_out_ads, 5);
  assert.equal(r.json.sample_views.whole_units.median_toman, 120000000, "the reading the sample above used");
  assert.deepEqual(
    r.json.sample_views_left_out.whole_units,
    ["tokRvS0", "tokRvS1", "tokRvS2", "tokRvS3", "tokRvS4"],
    "the room shares are named so the caller can fetch them"
  );
  assert.equal(r.json.sample.median_toman, 120000000, "and the legacy sample is the same number as before");
});

test("a scale page with nothing to cut names one reading, not two", async () => {
  // Live 2026-09-22: a scale page held no placeholder at all, so "honest_asks"
  // carried exactly the same numbers as "as_fetched" - a choice that was not one.
  const capped = mktPage([mktRow("tokBvN1", faPrice(50000000))]);
  const scale = mktPage([
    mktRow("tokBvN2", faPrice(100000000)),
    mktRow("tokBvN3", faPrice(200000000)),
    mktRow("tokBvN4", faPrice(300000000)),
    mktRow("tokBvN5", faPrice(400000000)),
  ]);
  const r = await callTool(
    "find_best_value",
    { query: "scale-views-probe-b", budget_toman: 100000000, category: "light", city: "tehran", limit: 2 },
    mktStub({ pages: [capped, scale] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.market_scale.view_used, "as_fetched");
  assert.equal(r.json.market_scale.views, undefined, "nothing was cut, so there is no second reading to offer");
  assert.equal(r.json.market_scale.median_toman, 250000000);
});

test("find_best_value publishes both readings of the scale page", async () => {
  const capped = mktPage([mktRow("tokBvC1", faPrice(50000000)), mktRow("tokBvC2", faPrice(60000000))]);
  const scale = mktPage([
    mktRow("tokBvS0", faPrice(1000)),
    mktRow("tokBvS1", faPrice(1000000000)),
    mktRow("tokBvS2", faPrice(1100000000)),
    mktRow("tokBvS3", faPrice(1200000000)),
    mktRow("tokBvS4", faPrice(1300000000)),
  ]);
  const r = await callTool(
    "find_best_value",
    { query: "scale-views-probe", budget_toman: 100000000, category: "light", city: "tehran", limit: 2 },
    mktStub({ pages: [capped, scale] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.market_scale.view_used, "honest_asks");
  assert.equal(r.json.market_scale.views.as_fetched.priced_ads, 5);
  assert.equal(r.json.market_scale.views.as_fetched.median_toman, 1100000000, "the page as typed, placeholder and all");
  assert.equal(r.json.market_scale.views.honest_asks.priced_ads, 4);
  assert.equal(r.json.market_scale.views.honest_asks.median_toman, 1150000000);
  assert.equal(r.json.market_scale.views.honest_asks.left_out_ads, 1);
  assert.equal(r.json.market_scale.median_toman, 1150000000, "the four fields beside them are that reading");
});

test("compare_ads shows the set median both ways when a placeholder is in the set", async () => {
  const r = await callTool(
    "compare_ads",
    { tokens: ["tokCmpV1", "tokCmpV2", "tokCmpV3"] },
    mktStub({
      details: {
        tokCmpV1: MKT_DETAILS({ irr: 1000000000 }),
        tokCmpV2: MKT_DETAILS({ irr: 2000000000 }),
        tokCmpV3: MKT_DETAILS({ irr: 10000 }),
      },
    })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.set_median_toman, 150000000, "the legacy median is the honest one");
  assert.deepEqual(r.json.set_median_views, { as_fetched: 100000000, honest_asks: 150000000, left_out_ads: 1 });
  assert.match(String(r.json.placeholder_price_note), /set_median_views holds both readings/);
  const flagged = r.json.ads.find((a) => a.token === "tokCmpV3");
  assert.equal(flagged.price_placeholder_kind, "typed_thousand", "the legacy fields are untouched");
  assert.equal(flagged.price_reading.read, "ask_on_request");
  assert.equal(flagged.price_reading.because[0].signal, "typed_thousand");
  assert.ok(!("price_reading" in r.json.ads.find((a) => a.token === "tokCmpV1")), "a clean ad carries none");
});

test("the batch and compact lanes carry the reading beside the flag", async () => {
  const stub = mktStub({ details: { tokRead9: MKT_DETAILS({ irr: 10000 }) } });
  const batch = await callTool("get_ads_batch", { tokens: ["tokRead9"] }, stub);
  assert.equal(batch.isError, false);
  assert.equal(batch.json.items[0].price_reading.read, "ask_on_request");
  assert.equal(batch.json.items[0].price_reading.because[0].evidence.rule, "price <= 1000");
  const compact = await callTool("ad_details", { token: "tokRead9", detail: "compact" }, stub);
  assert.equal(compact.isError, false);
  assert.equal(compact.json.price_reading.strength, "certain");
  assert.equal(compact.json.price_reading.stated_toman, 1000);
});

test("a search page names which placeholder shapes it holds", async () => {
  const raw = { list_widgets: [mktRow("tokSp1", faPrice(1000)), mktRow("tokSp2", faPrice(280000000))], pagination: { has_next_page: false } };
  const r = await callTool("search_ads", { query: "page-reading-probe", limit: 5 }, async () => jsonRes(raw));
  assert.equal(r.isError, false);
  assert.equal(r.json.placeholder_price_ads, 1);
  assert.deepEqual(r.json.placeholder_price_kinds, ["typed_thousand"]);
  assert.equal(r.json.items.find((i) => i.token === "tokSp1").price_reading.read, "ask_on_request");
  assert.ok(!("price_reading" in r.json.items.find((i) => i.token === "tokSp2")), "nothing fired on the honest one");
});

