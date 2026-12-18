// A dead ad and a throttled ad are not the same thing.
//
// get_ads_batch and compare_ads used to catch every error identically and
// report the ad as "sold or removed" - so a 429 or a timeout told the user a
// healthy ad was gone. These tests pin the split: 404 (and an empty body) is a
// missing token, anything else is a partial failure with the real reason.
// A token that is not even token-shaped is a third bucket again - the caller's
// own typo - and it must never be dressed up as Divar throttling.
// Offline: fetch is stubbed per test.
import test from "node:test";
import assert from "node:assert/strict";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";
import { TOOLS } from "../dist/tools.js";

setRetryDelayForTests(1);
setPacingForTests(0);

const realFetch = globalThis.fetch;

test.afterEach(() => {
  globalThis.fetch = realFetch;
});

const jsonRes = (txt, status = 200) =>
  new Response(JSON.stringify(txt), { status, headers: { "content-type": "application/json" } });

const DETAILS = () => ({
  sections: [
    { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "ad" } }] },
    { section_name: "LIST_DATA", widgets: [{ widget_type: "UNEXPANDABLE_ROW", data: { title: "مدل", value: "۱۳۹۹" } }] },
    { jsonld: { price: 1000000, priceCurrency: "IRR" } },
  ],
});

const tool = (name) => TOOLS.find((t) => t.name === name);

const run = async (name, args) => {
  try {
    return { isError: false, json: await tool(name).run(args) };
  } catch (err) {
    return { isError: true, text: err instanceof Error ? err.message : String(err) };
  }
};

test("get_ads_batch: a 404 token is missing, a throttled token is a partial failure", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/posts-v2/web/tokGone1")) return jsonRes({ message: "not found" }, 404);
    if (u.includes("/posts-v2/web/tokThr1")) return jsonRes({ message: "slow down" }, 429);
    return jsonRes(DETAILS());
  };
  const r = await run("get_ads_batch", { tokens: ["tokOk1", "tokGone1", "tokThr1"] });
  assert.equal(r.isError, false);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].token, "tokOk1");
  assert.deepEqual(r.json.missing_tokens, ["tokGone1"]);
  assert.ok(r.json.partial_failures.join(" ").includes("tokThr1"), "the throttle is not called sold");
  assert.ok(!r.json.missing_tokens.includes("tokThr1"));
  assert.match(String(r.json.partial_note), /retry/i);
});

test("get_ads_batch: an ad that resolves with no body counts as missing, not as a card", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/posts-v2/web/tokEmpty1")) return jsonRes({ sections: [] });
    return jsonRes(DETAILS());
  };
  const r = await run("get_ads_batch", { tokens: ["tokOk2", "tokEmpty1"] });
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.items.map((i) => i.token), ["tokOk2"]);
  assert.deepEqual(r.json.missing_tokens, ["tokEmpty1"]);
  assert.ok(!("partial_failures" in r.json), "an empty body is gone, not a throttle");
});

test("get_ads_batch: when nothing resolves and the upstream is unhealthy, the error is the answer", async () => {
  globalThis.fetch = async () => jsonRes({ message: "slow down" }, 429);
  const r = await run("get_ads_batch", { tokens: ["tokThr2", "tokThr3"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /thrott|retry|narrower/i);
});

test("get_ads_batch: no items but all tokens genuinely gone is a normal empty answer", async () => {
  globalThis.fetch = async () => jsonRes({ message: "not found" }, 404);
  const r = await run("get_ads_batch", { tokens: ["tokGone2"] });
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.items, []);
  assert.deepEqual(r.json.missing_tokens, ["tokGone2"]);
});

test("get_ads_batch: repeated tokens are fetched once", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonRes(DETAILS());
  };
  const r = await run("get_ads_batch", { tokens: ["tokDup1", "tokDup1", "tokDup2"] });
  assert.equal(r.isError, false);
  assert.equal(calls, 2);
  assert.equal(r.json.items.length, 2);
});

test("compare_ads: a throttle is never reported as a sold ad", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/posts-v2/web/tokCmpThr")) return jsonRes({ message: "slow down" }, 429);
    if (u.includes("/posts-v2/web/tokCmpGone")) return jsonRes({ message: "not found" }, 404);
    return jsonRes(DETAILS());
  };
  const r = await run("compare_ads", { tokens: ["tokCmpA", "tokCmpB", "tokCmpThr", "tokCmpGone"] });
  assert.equal(r.isError, false);
  assert.equal(r.json.ads.length, 2);
  assert.deepEqual(r.json.missing_tokens, ["tokCmpGone"]);
  assert.ok(r.json.partial_failures.join(" ").includes("tokCmpThr"));
});

test("compare_ads: fewer than two live ads names the real reason per token", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/posts-v2/web/tokOnlyThr")) return jsonRes({ message: "slow down" }, 429);
    return jsonRes({ message: "not found" }, 404);
  };
  const r = await run("compare_ads", { tokens: ["tokOnlyThr", "tokOnlyGone"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /could not be fetched right now: tokOnlyThr/);
  assert.match(r.text, /sold or removed: tokOnlyGone/);
  assert.ok(!/^Fewer than 2 of those ads are still live/.test(r.text), "the old blanket wording is gone");
});

test("compare_ads: duplicate tokens collapse instead of comparing an ad with itself", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    return jsonRes(DETAILS());
  };
  const r = await run("compare_ads", { tokens: ["tokSame1", "tokSame1"] });
  assert.equal(r.isError, true, "a single distinct token cannot be compared");
  assert.equal(calls, 0, "and no upstream request is spent finding that out");
});

// The third bucket. A malformed token used to land in partial_failures under a
// note that blamed "Divar throttling or network" and told the caller to "retry
// the failed tokens in a moment" - a blame that belongs to nobody and advice
// that can never work for a typo.
test("get_ads_batch: a typo is the caller's mistake, not a throttle and not a sold ad", async () => {
  globalThis.fetch = async () => jsonRes(DETAILS());
  const r = await run("get_ads_batch", { tokens: ["tokOk3", "xy"] });
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.invalid_tokens, ["xy"]);
  assert.ok(!("partial_failures" in r.json), "a typo is not a fetch failure");
  assert.ok(!("missing_tokens" in r.json), "and it is not a sold ad either");
  assert.match(String(r.json.invalid_note), /copy/i);
  assert.doesNotMatch(String(r.json.invalid_note), /throttl/i, "a typo is not Divar's fault");
  assert.doesNotMatch(String(r.json.invalid_note), /in a moment/i, "and it is not a 'come back later' problem");
});

test("get_ads_batch: an all-typo call is a usage error, not an empty page with a retry note", async () => {
  globalThis.fetch = async () => jsonRes(DETAILS());
  const r = await run("get_ads_batch", { tokens: ["xy", "zq"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /look like Divar ad tokens/);
  assert.doesNotMatch(r.text, /throttl/i);
});

test("get_ads_batch: a typo and a throttle in one call stay in their own buckets", async () => {
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.includes("/posts-v2/web/tokMixThr")) return jsonRes({ message: "slow down" }, 429);
    return jsonRes(DETAILS());
  };
  const r = await run("get_ads_batch", { tokens: ["tokMixOk", "xy", "tokMixThr"] });
  assert.equal(r.isError, false);
  assert.deepEqual(r.json.invalid_tokens, ["xy"]);
  assert.ok(r.json.partial_failures.join(" ").includes("tokMixThr"));
  assert.ok(!r.json.partial_failures.join(" ").includes("xy"), "the typo is not a fetch failure");
});

test("compare_ads: a typo is named as a typo, with no 'could not be fetched' in sight", async () => {
  globalThis.fetch = async () => jsonRes(DETAILS());
  const r = await run("compare_ads", { tokens: ["xy", "zq"] });
  assert.equal(r.isError, true);
  assert.match(r.text, /not Divar ad tokens: xy, zq/);
  assert.doesNotMatch(r.text, /could not be fetched right now/);
  assert.match(r.text, /copy the tokens again/i);
});

test("compare_ads: two live ads plus a typo still compares and reports the typo", async () => {
  globalThis.fetch = async () => jsonRes(DETAILS());
  const r = await run("compare_ads", { tokens: ["tokCmpX", "tokCmpY", "xy"] });
  assert.equal(r.isError, false);
  assert.equal(r.json.ads.length, 2);
  assert.deepEqual(r.json.invalid_tokens, ["xy"]);
  assert.ok(!("partial_failures" in r.json), "the typo does not masquerade as a throttle");
});
