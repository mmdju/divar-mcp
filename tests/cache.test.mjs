// Cache tests: TTL, coalescing, and error non-caching. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { cached, configureCache, resetCacheForTests, MIN } from "../dist/cache.js";

test("a fresh value is returned and then cached", async () => {
  let calls = 0;
  const key = `t1-${Date.now()}`;
  const v1 = await cached(key, MIN, async () => (++calls, "a"));
  const v2 = await cached(key, MIN, async () => (++calls, "b"));
  assert.equal(v1, "a");
  assert.equal(v2, "a");
  assert.equal(calls, 1);
});

// --- Cache API backend (Workers per-colo), exercised through a stub --------

function fakeCaches() {
  const entries = new Map();
  const stats = { puts: 0, matches: 0 };
  return {
    stats,
    // Structural type matches the Workers global: { default: Cache }.
    caches: {
      default: {
        match: async (req) => {
          stats.matches++;
          return entries.get(String(req)) ?? undefined;
        },
        put: async (req, res) => {
          stats.puts++;
          entries.set(String(req), res);
        },
      },
    },
  };
}

test("cloudflareCache backend stores and serves without re-calling upstream", async () => {
  resetCacheForTests();
  const fake = fakeCaches();
  globalThis.caches = fake.caches;
  try {
    configureCache({ cloudflareCache: true });
    let calls = 0;
    const key = `cf1-${Date.now()}`;
    const v1 = await cached(key, MIN, async () => (++calls, { items: [1, 2] }));
    const v2 = await cached(key, MIN, async () => (++calls, "never"));
    assert.deepEqual(v1, { items: [1, 2] });
    assert.deepEqual(v2, { items: [1, 2] });
    assert.equal(calls, 1);
    assert.ok(fake.stats.puts >= 1);
    assert.ok(fake.stats.matches >= 2);
  } finally {
    delete globalThis.caches;
    resetCacheForTests();
  }
});

test("cloudflareCache backend: expired wrap is treated as a miss even if edge still holds it", async () => {
  resetCacheForTests();
  const fake = fakeCaches();
  globalThis.caches = fake.caches;
  try {
    configureCache({ cloudflareCache: true });
    let calls = 0;
    const key = `cf2-${Date.now()}`;
    await cached(key, 1, async () => (++calls, "short"));
    await new Promise((r) => setTimeout(r, 8));
    const again = await cached(key, MIN, async () => (++calls, "fresh"));
    assert.equal(again, "fresh");
    assert.equal(calls, 2);
  } finally {
    delete globalThis.caches;
    resetCacheForTests();
  }
});

test("cloudflareCache backend: errors are not cached and a broken cache never fails the request", async () => {
  resetCacheForTests();
  const fake = fakeCaches();
  globalThis.caches = fake.caches;
  try {
    configureCache({ cloudflareCache: true });
    let calls = 0;
    const key = `cf3-${Date.now()}`;
    await assert.rejects(() => cached(key, MIN, async () => (++calls, Promise.reject(new Error("boom")))));
    await assert.rejects(() => cached(key, MIN, async () => (++calls, Promise.reject(new Error("boom")))));
    assert.equal(calls, 2, "failures must not poison the edge cache");
    // A backend that throws must degrade to plain calls, never crash.
    globalThis.caches = { default: { match: async () => { throw new Error("edge down"); }, put: async () => { throw new Error("edge down"); } } };
    configureCache({ cloudflareCache: true });
    const v = await cached(`cf4-${Date.now()}`, MIN, async () => "still-works");
    assert.equal(v, "still-works");
  } finally {
    delete globalThis.caches;
    resetCacheForTests();
  }
});

test("expired entries are recomputed", async () => {
  let calls = 0;
  const key = `t2-${Date.now()}`;
  await cached(key, 1, async () => (++calls, "a"));
  await new Promise((r) => setTimeout(r, 5));
  await cached(key, MIN, async () => (++calls, "b"));
  assert.equal(calls, 2);
});

test("concurrent callers share one flight", async () => {
  let calls = 0;
  const key = `t3-${Date.now()}`;
  const [a, b] = await Promise.all([
    cached(key, MIN, async () => {
      calls++;
      await new Promise((r) => setTimeout(r, 10));
      return "x";
    }),
    cached(key, MIN, async () => {
      calls++;
      return "y";
    }),
  ]);
  assert.equal(a, "x");
  assert.equal(b, "x");
  assert.equal(calls, 1);
});

test("errors are not cached", async () => {
  let calls = 0;
  const key = `t4-${Date.now()}`;
  await assert.rejects(() => cached(key, MIN, async () => (++calls, Promise.reject(new Error("boom")))));
  await assert.rejects(() => cached(key, MIN, async () => (++calls, Promise.reject(new Error("boom")))));
  assert.equal(calls, 2);
});

test("in-flight duplicates coalesce on the Cache API backend too", async () => {
  resetCacheForTests();
  const fake = fakeCaches();
  globalThis.caches = fake.caches;
  try {
    configureCache({ cloudflareCache: true });
    let calls = 0;
    const key = `cf5-${Date.now()}`;
    const [a, b] = await Promise.all([
      cached(key, MIN, async () => { calls++; await new Promise((r) => setTimeout(r, 10)); return "x"; }),
      cached(key, MIN, async () => { calls++; return "y"; }),
    ]);
    assert.equal(a, "x");
    assert.equal(b, "x");
    assert.equal(calls, 1);
  } finally {
    delete globalThis.caches;
    resetCacheForTests();
  }
});
