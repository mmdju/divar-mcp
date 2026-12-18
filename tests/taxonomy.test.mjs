// Taxonomy gates: the tree this server resolves against, and what it does
// with input it cannot send.
//
// The behaviour under test exists because Divar fails silently in two different
// ways - an unrecognized category returns ZERO ROWS, and an unrecognized city id
// returns a NATIONWIDE list - so neither can be left to upstream to reject.
import test from "node:test";
import assert from "node:assert/strict";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";
import { CATEGORIES } from "../dist/config.js";
import {
  AMBIGUOUS_NAMES,
  CATEGORY_BY_SLUG,
  CATEGORY_COUNT,
  CITY_BY_ID,
  CITY_COUNT,
  PROVINCE_COUNT,
  categoryPath,
  citiesInProvince,
  isProvinceId,
  resolveCategory,
  resolveCityText,
  searchCities,
  topLevelCategories,
} from "../dist/taxonomy.js";

setRetryDelayForTests(1);
setPacingForTests(0);

const json = (txt) =>
  new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
const EMPTY_PAGE = { list_widgets: [], pagination: {} };

async function callTool(name, args, fetchImpl) {
  const prev = globalThis.fetch;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === name);
  try {
    if (!tool) return { isError: true, text: `Unknown tool '${name}'.` };
    return { isError: false, json: await tool.run(args || {}) };
  } catch (err) {
    return { isError: true, text: err instanceof Error ? err.message : String(err) };
  } finally {
    if (fetchImpl) globalThis.fetch = prev;
  }
}

// ------------------------------------------------------------------- the tree

test("the vendored category tree is whole: no orphan parents, no cycles, 10 verticals", () => {
  assert.ok(CATEGORY_COUNT >= 230, `expected the full leaf tree, got ${CATEGORY_COUNT}`);
  const orphans = [...CATEGORY_BY_SLUG.values()].filter((c) => c.parent && !CATEGORY_BY_SLUG.has(c.parent));
  assert.deepEqual(orphans.map((c) => c.slug), [], "a parent that is not itself in the table means a broken vendor run");

  for (const c of CATEGORY_BY_SLUG.values()) {
    let node = c;
    let hops = 0;
    while (node.parent) {
      node = CATEGORY_BY_SLUG.get(node.parent);
      assert.ok(node, `${c.slug}: parent ${node} vanished mid-walk`);
      hops++;
      assert.ok(hops < 12, `${c.slug}: parent chain does not terminate (cycle?)`);
    }
  }

  const verticals = topLevelCategories().map((v) => v.slug).sort();
  // 10 is divar.ir's own nav tree, not a remembered number: the vendor script
  // takes membership from search.rootCat, and the two phantoms the open-API
  // used to ship (entertainment, temporary-shelter) are not on it.
  assert.equal(verticals.length, 10, "Divar has 10 top-level verticals");
  for (const expected of ["services", "personal", "community", "tools-materials-equipment", "real-estate", "vehicles"]) {
    assert.ok(verticals.includes(expected), `missing vertical '${expected}'`);
  }
});

test("every curated slug still exists in Divar's real tree", () => {
  // The 27 slugs in config.ts predate the full tree; they are the ones the tool
  // descriptions and divar_suggest examples are written around, so a re-vendor
  // that drops one has to fail here rather than at runtime.
  for (const slug of Object.values(CATEGORIES)) {
    assert.ok(CATEGORY_BY_SLUG.has(slug), `config CATEGORIES has '${slug}', which Divar no longer lists`);
  }
});

test("the tree matches divar.ir: ride-sharing in, the two phantoms out", () => {
  // Membership comes from the site's own nav tree (see vendor-assets.mjs): the
  // open-API used to ship entertainment and temporary-shelter (both answer
  // HTTP 400 when searched) while missing ride-sharing (live on the site).
  assert.equal(CATEGORY_COUNT, 236, "divar.ir's nav tree has 236 categories");
  assert.equal(resolveCategory("ride-sharing").slug, "ride-sharing");
  assert.equal(resolveCategory("سفر اشتراکی").slug, "ride-sharing");
  for (const gone of ["entertainment", "temporary-shelter"]) {
    assert.equal(resolveCategory(gone).slug, null, `${gone} is not on divar.ir and must not resolve`);
  }
  // A bare word that names no exact label stays unresolved - guessing is
  // divar_suggest's job (asserted next), never this resolver's.
  assert.equal(resolveCategory("سرگرمی").slug, null);
});

test("divar_suggest maps fun wording to the real vertical, never the phantom", async () => {
  // The trap the phantom set built: "سرگرمی" used to rank entertainment (7
  // chars) ahead of leisure-hobbies's "سرگرمی و فراغت", so the agent picked
  // the first match and got HTTP 400 from upstream.
  const r = await callTool("divar_suggest", { query: "سرگرمی" }, async () => json({ districts: [] }));
  assert.equal(r.isError, false);
  const matches = r.json.category_matches;
  assert.ok(matches.length > 0, "suggest must offer something for سرگرمی");
  assert.equal(matches[0].slug, "leisure-hobbies");
  assert.ok(!matches.some((m) => m.slug === "entertainment"), "the phantom must not exist to be matched");
});

test("both the site's wording and the open-API's resolve", () => {
  // name = what divar.ir shows; altName = the open-API breadcrumb's wording
  // when it differs. Agents type whichever one they saw - both must work.
  assert.equal(resolveCategory("استخدام و کاریابی").slug, "jobs"); // the site's label
  assert.equal(resolveCategory("استخدام و کاریابی (غیر رایگان)").slug, "jobs"); // open-API's
  assert.equal(resolveCategory("اجاره مسکونی").slug, "residential-rent"); // alt spelling
  assert.equal(resolveCategory("اجارهٔ مسکونی").slug, "residential-rent"); // the site's
});

test("provinces resolve as their own search scope", () => {
  // Probed 2026-10-04: city_ids=[880] answers with a page spanning مشهد،
  // گلبهار، قچان، سبزوار، شاندیز - exactly what divar.ir/s/<province> shows.
  assert.ok(PROVINCE_COUNT >= 20, `expected the province rows, got ${PROVINCE_COUNT}`);
  assert.equal(resolveCityText("khorasan-razavi-province"), "880");
  assert.equal(resolveCityText("خراسان رضوی"), "880");
  assert.equal(resolveCityText("880"), "880");
  assert.equal(isProvinceId("880"), true);
  assert.equal(isProvinceId("3"), false, "a city is not a province");
  assert.ok(citiesInProvince("880").includes("مشهد"));
  // A province is offered in matches, labelled, and only as wide as `max`.
  const matches = searchCities("خراسان", 8);
  const razavi = matches.find((c) => c.id === "880");
  assert.ok(razavi, "the province must be findable by name");
  assert.equal(razavi.level, "province");
});

test("both of Divar's spellings of a city resolve (second_slug)", () => {
  // divar.ir's own canonical URL for city 707 is /s/shahroud, while the row's
  // slug is shahrud - agents and users type whichever they saw.
  assert.equal(resolveCityText("shahrud"), "707");
  assert.equal(resolveCityText("shahroud"), "707");
});

test("every city name divar_suggest hands out resolves back to its own id", async () => {
  const r = await callTool("divar_suggest", { query: "car" }, async () => json({ districts: [] }));
  assert.equal(r.isError, false);
  assert.ok(r.json.cities.length > 0);
  for (const c of r.json.cities) {
    assert.equal(resolveCityText(c.name), c.id, `divar_suggest's '${c.name}' must resolve to ${c.id}`);
  }
});

test("categoryPath reads root-to-leaf in Persian", () => {
  assert.deepEqual(categoryPath("apartment-rent"), ["املاک", "اجارهٔ مسکونی", "آپارتمان"]);
  assert.deepEqual(categoryPath("services"), ["خدمات"]);
});

// ------------------------------------------------------------------ resolution

test("a real city outside the old 36-entry table resolves to its own id", () => {
  // زابل and اشتهارد are ordinary Divar cities that the hardcoded table simply
  // did not carry, so they used to be reported as unknown.
  assert.equal(resolveCityText("زابل"), "706");
  assert.equal(resolveCityText("اشتهارد"), "1721");
  assert.notEqual(resolveCityText("زابل"), "1", "must not collapse onto tehran");
  assert.ok(CITY_COUNT >= 1100, `expected the full city catalogue, got ${CITY_COUNT}`);
});

test("a bare number that is not a city id is refused instead of searched", () => {
  // The old resolver passed any digit string straight through, so this searched
  // the whole country while the response reported the id as the city used.
  assert.equal(resolveCityText("99999999"), null);
  assert.equal(resolveCityText("1"), "1", "a real numeric id still works");
  assert.equal(resolveCityText("tehran"), "1");
  assert.equal(resolveCityText("کابل"), null, "Divar is Iran-only again, so a foreign city is not a hit");
});

test("category resolution covers slugs, aliases, Persian names - and reports misses", () => {
  assert.equal(resolveCategory("cars").slug, "light", "the cars alias still folds to the filter-capable leaf");
  assert.equal(resolveCategory("خدمات").slug, "services");
  assert.equal(resolveCategory("بلیط").slug, "ticket");
  assert.equal(resolveCategory("zzz-not-real").unknown, "zzz-not-real");
  assert.equal(resolveCategory("").slug, null, "no category given is not an error");
});

test("an ambiguous Persian name is reported with its candidates, never guessed", () => {
  // Divar calls apartment-rent AND apartment-sell "آپارتمان"; picking one would
  // answer a rental question with for-sale ads.
  assert.ok(AMBIGUOUS_NAMES.get("اپارتمان"), "this collision is why the ambiguity path exists");
  const r = resolveCategory("آپارتمان");
  assert.equal(r.slug, null);
  assert.deepEqual(r.ambiguous, ["apartment-rent", "apartment-sell"]);
});

test("searchCities answers for a fragment, not only an exact name", () => {
  const hits = searchCities("تهر", 5).map((c) => c.id);
  assert.ok(hits.includes("1"), "tehran must be reachable from a partial spelling");
  assert.ok(searchCities("آباده", 5).some((c) => c.id === "851"));
  assert.deepEqual(searchCities("", 5), [], "an empty fragment matches nothing instead of everything");
});

// ------------------------------------------------------------- what goes upstream

test("an unknown category is disclosed and never reaches the wire", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "x-cat-unknown", category: "zzz-not-real", limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false, "an unknown category must not kill the search");
  assert.deepEqual(r.json.filters_not_applied, { category: "zzz-not-real" });
  assert.match(String(r.json.category_note), /not a Divar category/);
  assert.equal(
    bodies[0].search_data.form_data.data.category,
    undefined,
    "sending it would return zero rows upstream, which reads as 'no ads matched'"
  );
});

test("an unknown category as the only search term is refused, naming the slug", async () => {
  // Without a query or districts there is nothing left to search by, so the
  // search cannot answer - but the refusal must blame the slug, not pretend
  // the caller gave no category at all.
  const r = await callTool("search_ads", { category: "zzz-not-real", limit: 1 });
  assert.equal(r.isError, true);
  assert.match(r.text, /category "zzz-not-real" is not a Divar category/);
  assert.match(r.text, /Nothing was searched/);
  assert.match(r.text, /divar_suggest/);
});

test("an ambiguous category as the only search term names both candidates", async () => {
  const r = await callTool("search_ads", { category: "آپارتمان", limit: 1 });
  assert.equal(r.isError, true);
  assert.match(r.text, /ambiguous/);
  assert.match(r.text, /apartment-rent/);
  assert.match(r.text, /Nothing was searched/);
});

test("an unknown category with districts still searches on them", async () => {
  // The refusal above exists only when nothing else carries the search - a
  // caller who passed districts has something real to look up.
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { category: "zzz-not-real", districts: ["68"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.filters_not_applied, { category: "zzz-not-real" });
  assert.equal(bodies[0].search_data.form_data.data.districts.repeated_string.value[0], "68");
});

test("a leaf that was never wired filters for real now", async () => {
  const bodies = [];
  await callTool(
    "search_ads",
    { query: "x-services", category: "خدمات", limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(bodies[0].search_data.form_data.data.category.str.value, "services");
});

test("an ambiguous category is disclosed with both candidates and filters nothing", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "x-cat-ambiguous", category: "آپارتمان", limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.filters_not_applied, { category: "آپارتمان" });
  assert.match(String(r.json.category_note), /ambiguous/);
  assert.match(String(r.json.category_note), /apartment-rent/);
  assert.equal(bodies[0].search_data.form_data.data.category, undefined);
});

test("a category and a seller filter that both fail share one filters_not_applied map", async () => {
  const r = await callTool(
    "search_ads",
    { query: "x-both", category: "zzz-not-real", seller_type: "shop", limit: 1 },
    async () => json(EMPTY_PAGE)
  );
  assert.deepEqual(
    Object.keys(r.json.filters_not_applied).sort(),
    ["category", "seller_type"],
    "two separate spreads would let the second replace the first"
  );
});

// -------------------------------------------------- results from the right place

const pageFrom = (city) => ({
  list_widgets: [
    {
      widget_type: "POST_ROW",
      data: {
        title: "ad",
        token: "tokCity1",
        middle_description_text: "۱۰۰",
        image_count: 1,
        action: { payload: { web_info: { city_persian: city } } },
      },
    },
  ],
  pagination: {},
});

test("ads from another city than the one requested are disclosed, not passed off", async () => {
  // Divar answers a city id it does not recognize with a nationwide page. The
  // input side is validated, but this check catches the class of failure itself.
  const r = await callTool(
    "search_ads",
    { query: "x-city-guard", city: "tehran", limit: 1 },
    async () => json(pageFrom("کرج"))
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.city_ids_used, ["1"], "the id that was asked for is still reported");
  assert.equal(r.json.city_applied, false);
  assert.match(String(r.json.city_applied_note), /کرج/);
});

test("a normal single-city answer carries no city_applied warning", async () => {
  const r = await callTool(
    "search_ads",
    { query: "x-city-ok", city: "karaj", limit: 1 },
    async () => json(pageFrom("کرج"))
  );
  assert.equal(r.isError, false);
  assert.ok(!("city_applied" in r.json), "no warning when the rows are from the city that was asked for");
});

test("a multi-city answer is satisfied when the rows come from any of them", async () => {
  const r = await callTool(
    "search_ads",
    { query: "x-city-multi", cities: ["tehran", "karaj"], limit: 1 },
    async () => json(pageFrom("کرج"))
  );
  assert.equal(r.isError, false);
  assert.ok(!("city_applied" in r.json));
});

test("divar_suggest answers from the full taxonomy", async () => {
  const r = await callTool(
    "divar_suggest",
    { query: "خانه در مشهد", city: "تهران" },
    async () => json({ districts: [] })
  );
  assert.equal(r.isError, false);
  assert.equal(r.json.category_count, CATEGORY_COUNT);
  assert.equal(r.json.city_count, CITY_COUNT);
  assert.ok(r.json.category_matches.length > 0, "a vague word matches real leaves");
  assert.equal(r.json.verticals.length, 10);
  assert.equal(r.json.cities.length, 36, "the curated majors stay for clients that read 'cities' as a list");
  // The city is one word inside a sentence, which is how people write it.
  assert.ok(
    r.json.city_matches.some((c) => c.id === "3"),
    `city_matches should offer mashhad, got ${JSON.stringify(r.json.city_matches)}`
  );
  assert.equal(r.json.city_id, "1", "the explicit city argument still wins for city_id");
});
