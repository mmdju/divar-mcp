// Recorded-upstream mode + structural fingerprints.
// All offline: the "recordings" are built in-memory, no network anywhere.
import test from "node:test";
import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { shapeOf } from "../dist/shape.js";
import {
  FixtureStore,
  initFixtures,
  getFixtureStore,
  resetFixturesForTests,
  requestIdentity,
} from "../dist/fixtures.js";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";

setRetryDelayForTests(1);
setPacingForTests(0);

test("fingerprint: identical shapes match, values do not matter", () => {
  const a = shapeOf({ list_widgets: [{ widget_type: "POST_ROW", data: { token: "aaa" } }] });
  const b = shapeOf({ list_widgets: [{ widget_type: "POST_ROW", data: { token: "zzz" } }] });
  assert.equal(a, b, "only the skeleton counts");
  const c = shapeOf({ list_widgets: [{ widget_type: "POST_ROW" }] });
  assert.notEqual(a, c, "a missing key is a shape change");
});

test("fingerprint: row-count changes alone are not shape changes", () => {
  const one = shapeOf({ list_widgets: [{ token: "a" }] });
  const many = shapeOf({ list_widgets: [{ token: "a" }, { token: "b" }, { token: "c" }] });
  assert.equal(one, many, "search pages legitimately vary in row count");
});

test("fingerprint: a new key or type change is detected", () => {
  const before = shapeOf({ pagination: { has_next_page: true } });
  const after = shapeOf({ pagination: { has_next_page: "yes" } }); // type flip
  assert.notEqual(before, after);
  const renamed = shapeOf({ pagination: { has_next: true } });
  assert.notEqual(before, renamed);
});

function writeFixtures(entries) {
  const dir = mkdtempSync(join(tmpdir(), "divar-fixtures-"));
  const file = join(dir, "fx.json");
  writeFileSync(file, JSON.stringify({ version: 1, recordedAt: "t", entries }));
  return dir;
}

const SEARCH_ROW = {
  list_widgets: [{ widget_type: "POST_ROW", data: { title: "t", token: "tok1" } }],
  pagination: { has_next_page: false },
};

test("FixtureStore finds GETs by path and search POSTs by exact request identity", () => {
  // A realistic recorded search: request and response are separate fields.
  const recordedSearchBody = {
    city_ids: ["1"],
    search_data: { form_data: { data: { category: { str: { value: "light" } } } }, query: "پراید ۱۳۹۹" },
    pagination_data: { page: 1 },
  };
  const dir = writeFixtures([
    { method: "GET", path: "/v8/places/cities/1/districts", status: 200, body: { districts: [] }, shape: shapeOf({ districts: [] }) },
    {
      method: "POST",
      path: "/v8/postlist/w/search",
      request: recordedSearchBody,
      requestHash: requestIdentity(recordedSearchBody),
      status: 200,
      body: SEARCH_ROW,
      shape: shapeOf(SEARCH_ROW),
    },
  ]);
  const store = new FixtureStore(dir);
  assert.equal(store.size, 2);
  const get = store.find("GET", "/v8/places/cities/1/districts", undefined);
  assert.equal(get?.body?.districts?.length, 0);

  // The same request (even rebuilt with a different key order) hits.
  const hit = store.find("POST", "/v8/postlist/w/search", {
    pagination_data: { page: 1 },
    search_data: { query: "پراید ۱۳۹۹", form_data: { data: { category: { str: { value: "light" } } } } },
    city_ids: ["1"],
  });
  assert.deepEqual(hit?.body, SEARCH_ROW, "the recorded response is replayed");

  // Same first word / shape, different spelled-out query -> miss.
  const differentQuery = store.find("POST", "/v8/postlist/w/search", {
    city_ids: ["1"],
    search_data: { form_data: { data: { category: { str: { value: "light" } } } }, query: "پراید سفید" },
    pagination_data: { page: 1 },
  });
  assert.equal(differentQuery, undefined, "a changed query must not replay another search");

  // Same shape and query but another category -> miss.
  const differentCategory = store.find("POST", "/v8/postlist/w/search", {
    city_ids: ["1"],
    search_data: { form_data: { data: { category: { str: { value: "mobile-phones" } } } }, query: "پراید ۱۳۹۹" },
    pagination_data: { page: 1 },
  });
  assert.equal(differentCategory, undefined, "a changed category must not replay another search");

  // Another page is a different request body -> miss.
  const differentPage = store.find("POST", "/v8/postlist/w/search", {
    city_ids: ["1"],
    search_data: { form_data: { data: { category: { str: { value: "light" } } } }, query: "پراید ۱۳۹۹" },
    pagination_data: { page: 2 },
  });
  assert.equal(differentPage, undefined);
});

test("divarCall replays a fixture when DIVAR_FIXTURES is active", async () => {
  const dir = writeFixtures([
    { method: "GET", path: "/v8/places/cities/1/districts", status: 200, body: { districts: [{ id: 1, name: "مارکده" }] }, shape: "x" },
  ]);
  process.env.DIVAR_FIXTURES = dir;
  try {
    initFixtures();
    assert.ok(getFixtureStore(), "the store must be active");
    const { divarCall } = await import("../dist/http.js");
    let netHits = 0;
    const orig = globalThis.fetch;
    globalThis.fetch = async () => {
      netHits++;
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    };
    try {
      const body = await divarCall("GET", "/v8/places/cities/1/districts", undefined, { lane: "search" });
      assert.equal(body.districts[0].name, "مارکده", "the recorded body is replayed verbatim");
      assert.equal(netHits, 0, "no real network when a fixture matches");
    } finally {
      globalThis.fetch = orig;
    }
  } finally {
    delete process.env.DIVAR_FIXTURES;
    resetFixturesForTests();
  }
});

test("without DIVAR_FIXTURES the store stays inactive and divarCall hits the network path", async () => {
  resetFixturesForTests();
  assert.equal(getFixtureStore(), null);
  const { divarCall } = await import("../dist/http.js");
  let netHits = 0;
  const orig = globalThis.fetch;
  globalThis.fetch = async () => {
    netHits++;
    return new Response(JSON.stringify({ districts: [] }), { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await divarCall("GET", "/v8/places/cities/1/districts", undefined, { lane: "search" });
    assert.equal(netHits, 1, "the normal network path is untouched");
  } finally {
    globalThis.fetch = orig;
  }
});
