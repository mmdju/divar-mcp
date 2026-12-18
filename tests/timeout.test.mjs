// Offline test for the fetch-timeout hardening: a hung
// upstream must answer as a retryable network error, never hang the tool.
import test from "node:test";
import assert from "node:assert/strict";
import {
  divarCall,
  getTimeoutForTests,
  setPacingForTests,
  setRetryDelayForTests,
  setTimeoutForTests,
} from "../dist/http.js";

setRetryDelayForTests(1);
setPacingForTests(0);

test("rawCall arms an AbortSignal timeout on every Divar request", async () => {
  // AbortSignal.timeout's timer is unref'd, so a loaded runner can drain the
  // event loop while the fake upstream hangs and kill the file mid-test; this
  // ref'd timer holds the loop open until the await is done.
  const keepalive = setInterval(() => {}, 10_000);
  const orig = globalThis.fetch;
  const signals = [];
  // A hung upstream: never resolves; rejects only when the abort fires,
  // exactly like undici does for a timed-out request.
  globalThis.fetch = async (_url, init) => {
    const signal = init?.signal ?? null;
    signals.push(signal);
    return new Promise((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")));
    });
  };
  try {
    setTimeoutForTests(20);
    const t0 = Date.now();
    await assert.rejects(
      divarCall("POST", "/v8/postlist/w/search", { search_data: {} }, { lane: "search" }),
      (err) => err.kind === "network",
      "a hung upstream must end as a retryable network error, not an infinite wait"
    );
    const elapsed = Date.now() - t0;
    assert.ok(elapsed < 5_000, `hung upstream must not wedge the call (took ${elapsed}ms)`);
    assert.ok(signals.length >= 1, "fetch received a signal");
    assert.ok(signals.every((s) => s?.aborted === true), "every attempt's signal aborted while hanging");
  } finally {
    clearInterval(keepalive);
    setTimeoutForTests(null);
    globalThis.fetch = orig;
  }
});

test("a failure while reading the response body is retried like a network error", async () => {
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) {
      const stream = new ReadableStream({
        start(c) {
          c.error(new Error("body read timed out"));
        },
      });
      return new Response(stream, { status: 200, headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const body = await divarCall("GET", "/v8/test", undefined, { lane: "search" });
    assert.deepEqual(body, { ok: true });
    assert.equal(calls, 2, "the first failed body read was retried");
  } finally {
    globalThis.fetch = orig;
  }
});

test("body read failures exhaust the retry budget as a network UpstreamError", async () => {
  const orig = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    const stream = new ReadableStream({
      start(c) {
        c.error(new TypeError("terminated"));
      },
    });
    return new Response(stream, { status: 200, headers: { "content-type": "application/json" } });
  };
  try {
    await assert.rejects(
      () => divarCall("GET", "/v8/test", undefined, { lane: "search" }),
      (err) => err.kind === "network" && /Could not read Divar/.test(err.message)
    );
    assert.equal(calls, 4, "one attempt plus the three retries");
  } finally {
    globalThis.fetch = orig;
  }
});

test("the configured timeout knob exists and the test setter restores it", () => {
  const def = getTimeoutForTests();
  assert.equal(typeof def, "number");
  assert.ok(def >= 1_000, "default timeout is seconds-scale");
  setTimeoutForTests(555);
  assert.equal(getTimeoutForTests(), 555);
  setTimeoutForTests(null);
  assert.equal(getTimeoutForTests(), def);
});

test("kenar fetchEnum arms a timeout and degrades to text search, never a crash", async () => {
  // Same unref'd-timer hazard as above: hold the loop open while hanging.
  const keepalive = setInterval(() => {}, 10_000);
  const orig = globalThis.fetch;
  const signals = [];
  globalThis.fetch = async (_url, init) => {
    const signal = init?.signal ?? null;
    signals.push(signal);
    return new Promise((_resolve, reject) => {
      signal?.addEventListener("abort", () => reject(signal.reason ?? new Error("aborted")));
    });
  };
  try {
    const { resolveBrandModel, setKenarTimeoutForTests } = await import("../dist/kenar.js");
    setKenarTimeoutForTests(20);
    const hit = await resolveBrandModel("light", "audi q4");
    assert.equal(hit, null, "kenar timeout falls back to plain text search");
    assert.ok(signals.length >= 1 && signals.every((s) => s?.aborted === true), "kenar signal aborted");
  } finally {
    clearInterval(keepalive);
    const { setKenarTimeoutForTests } = await import("../dist/kenar.js");
    setKenarTimeoutForTests(null);
    globalThis.fetch = orig;
  }
});
