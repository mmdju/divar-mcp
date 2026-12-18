// Tests-first for the honesty rules: unknown cities must surface,
// not silently fall back to Tehran. Runs against dist/ like the rest.
import test from "node:test";
import assert from "node:assert/strict";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";

setRetryDelayForTests(1);
setPacingForTests(0);

const json = (txt) =>
  new Response(JSON.stringify(txt), { status: 200, headers: { "content-type": "application/json" } });
const EMPTY_PAGE = { list_widgets: [], pagination: {} };

// Same minimal harness as tools.test.mjs: run the tool directly.
async function callTool(name, args, fetchImpl) {
  const prev = globalThis.fetch;
  if (fetchImpl) globalThis.fetch = fetchImpl;
  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === name);
  try {
    if (!tool) return { isError: true, text: `Unknown tool '${name}'.` };
    const data = await tool.run(args || {});
    return { isError: false, json: data };
  } catch (err) {
    return { isError: true, text: err instanceof Error ? err.message : String(err) };
  } finally {
    if (fetchImpl) globalThis.fetch = prev;
  }
}

test("unknown city is a usage error pointing at divar_suggest, not Tehran results", async () => {
  let fetched = 0;
  const r = await callTool(
    "search_ads",
    // "آتلانتیس" is not a Divar city at all (and unlike the old fixtures, is not a
    // real Iranian city that simply fell outside the 36-entry table this server
    // used to ship). See taxonomy.test.mjs for the other direction.
    { query: "گوشی", city: "آتلانتیس", limit: 1 },
    async () => {
      fetched++;
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, true, "must not silently search Tehran");
  assert.match(r.text, /آتلانتیس/);
  assert.match(r.text, /divar_suggest/);
  assert.equal(fetched, 0, "no upstream call for a city we cannot resolve");
});

test("unknown city next to a valid one proceeds with disclosure, never Tehran-only silence", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "x-partial", cities: ["tehran", "آتلانتیس", "شهر جدیدct"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false, "the valid city keeps the search alive");
  assert.deepEqual(bodies[0].city_ids, ["1"], "only resolved ids go upstream");
  assert.deepEqual(r.json.unknown_cities, ["آتلانتیس", "شهر جدیدct"], "raw input is echoed for easy correction");
  assert.equal(r.json.city_resolved, false);
  assert.match(String(r.json.city_note), /آتلانتیس/);
  assert.match(String(r.json.city_note), /divar_suggest/);
});

test("known Persian and English city names still resolve exactly as before", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "car", cities: ["مشهد", "karaj"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(bodies[0].city_ids, ["3", "2"]);
  assert.equal(r.json.city_ids_used.length, 2);
  assert.ok(!("city_resolved" in r.json), "resolved-city answers carry no extra flag");
  assert.equal(r.json.city_ids_used.join(","), "3,2");
});

test("no city at all defaults to tehran and says so", async () => {
  const r = await callTool(
    "search_ads",
    { query: "car", limit: 1 },
    async () => json(EMPTY_PAGE)
  );
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.city_ids_used, ["1"]);
  assert.match(r.json.city_defaulted, /tehran/);
});

test("persian-looking junk with no latin or digit answer still counts as unknown", async () => {
  const r = await callTool("search_ads", { query: "x", city: "اینجا", limit: 1 }, async () => json(EMPTY_PAGE));
  assert.equal(r.isError, true);
  assert.match(r.text, /اینجا/);
});

test("valid ids pass through unchanged in legacy order (cities[] first, then city)", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "x-ids", city: "12", cities: ["34"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(bodies[0].city_ids, ["34", "12"]);
  assert.deepEqual(r.json.city_ids_used, ["34", "12"]);
  assert.ok(!("city_resolved" in r.json));
});

test("divar_suggest flags unknown cities but still answers the question", async () => {
  const r = await callTool(
    "divar_suggest",
    { query: "گوشی", city: "آتلانتیس" },
    async () => json({ districts: [] })
  );
  assert.equal(r.isError, false, "suggest never blocks on a city name");
  assert.equal(r.json.city_resolved, false);
  assert.deepEqual(r.json.unknown_cities, ["آتلانتیس"]);
  assert.ok(!("city_id" in r.json), "no fake tehran id for a city we did not resolve");
});

test("divar_suggest with a known city keeps city_id and reports resolution explicitly", async () => {
  const r = await callTool("divar_suggest", { query: "car", city: "mashhad" }, async () => json({ districts: [] }));
  assert.equal(r.isError, false);
  assert.equal(r.json.city_id, "3");
  assert.equal(r.json.city_resolved, true);
  assert.ok(!("unknown_cities" in r.json));
});

test("find_best_value takes several cities, not only 'city'", async () => {
  const bodies = [];
  const r = await callTool(
    "find_best_value",
    { query: "x-fbv-cities", budget_toman: 999999999, cities: ["tehran", "کرج"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(bodies[0].city_ids, ["1", "2"], "the declared 'cities' argument reaches the request");
});

test("find_best_value rejects an unresolvable city the same way", async () => {
  const r = await callTool(
    "find_best_value",
    { query: "pride", budget_toman: 100, city: "آتلانتیس" },
    async () => json(EMPTY_PAGE)
  );
  assert.equal(r.isError, true);
  assert.match(r.text, /آتلانتیس/);
});

test("multi-city request with at least one valid city proceeds without the bad ones", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "x-disclosure", cities: ["tehran", "ناشناخته"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false, "valid cities keep the search alive");
  assert.deepEqual(bodies[0].city_ids, ["1"]);
  assert.deepEqual(r.json.unknown_cities, ["ناشناخته"]);
  assert.equal(r.json.city_resolved, false);
  assert.match(String(r.json.city_note), /ناشناخته/);
  assert.deepEqual(r.json.city_ids_used, ["1"]);
});

test("cities past the 5-cap are dropped and named, not silently ignored", async () => {
  const bodies = [];
  const r = await callTool(
    "search_ads",
    { query: "car", cities: ["tehran", "karaj", "mashhad", "isfahan", "tabriz", "shiraz"], limit: 1 },
    async (_u, init) => {
      bodies.push(JSON.parse(init.body));
      return json(EMPTY_PAGE);
    }
  );
  assert.equal(r.isError, false);
  assert.deepEqual(bodies[0].city_ids, ["1", "2", "3", "4", "5"], "only the first five go upstream");
  assert.deepEqual(r.json.cities_ignored, ["6"], "shiraz resolved but did not fit - the caller is told");
  assert.match(String(r.json.city_note), /5-city cap/);
});
