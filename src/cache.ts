// Tiny TTL cache with in-flight request coalescing.
//
// Two storage backends, one contract:
// - Node/stdio: the in-process Map (default).
// - Workers: Cloudflare's Cache API (per-colo, shared across isolates) -
//   selected by `configureCache({ cloudflareCache: true })` from worker.ts.
//
// The honesty rules are backend-independent and never change:
// - failures are NOT cached (only fulfilled promises reach the store),
// - in-flight duplicates coalesce onto one upstream call,
// - entries expire by TTL.

type Entry = { value: unknown; expires: number };

export interface CacheBackend {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown, ttlMs: number): Promise<void>;
}

// --- backend 1: the process Map (Node/stdio, also the test default) ------

const store = new Map<string, Entry>();
const MAX_ENTRIES = 1000;

const mapBackend: CacheBackend = {
  async get<T>(key: string): Promise<T | undefined> {
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) return hit.value as T;
    if (hit) store.delete(key); // expired entry holds memory forever otherwise
    return undefined;
  },
  async set(key: string, value: unknown, ttlMs: number): Promise<void> {
    if (store.has(key)) store.delete(key); // refresh insertion order for a rewrite
    if (store.size >= MAX_ENTRIES) {
      const now = Date.now();
      for (const [k, entry] of store) {
        if (entry.expires <= now) store.delete(k);
      }
      while (store.size >= MAX_ENTRIES) {
        const oldest = store.keys().next();
        if (oldest.done) break;
        store.delete(oldest.value);
      }
    }
    store.set(key, { value, expires: Date.now() + ttlMs });
  },
};

// --- backend 2: Cloudflare Cache API (per-colo, shared across isolates) --

// No binding needed: caches.default exists in every Worker. Entries ride as
// JSON with their own expiry date; the cache URL is namespaced to this
// server so other workers on the zone can never collide with it.
const CACHE_URL = "https://cache.divar-mcp.invalid/entry";

function cfCacheBackend(caches: { default: Cache }): CacheBackend {
  const c = caches.default;
  return {
    async get<T>(key: string): Promise<T | undefined> {
      try {
        const hit = await c.match(`${CACHE_URL}?k=${encodeURIComponent(key)}`);
        if (!hit) return undefined;
        const wrap = (await hit.json()) as { value: T; expires: number };
        if (wrap.expires <= Date.now()) return undefined;
        return wrap.value;
      } catch {
        return undefined; // cache problems must never break a request
      }
    },
    async set(key: string, value: unknown, ttlMs: number): Promise<void> {
      try {
        const body = JSON.stringify({ value, expires: Date.now() + ttlMs });
        const res = new Response(body, {
          headers: {
            "content-type": "application/json",
            // Edge TTL; the wrap expiry stays authoritative for honesty.
            "cache-control": `public, max-age=${Math.max(1, Math.floor(ttlMs / 1000))}`,
          },
        });
        const url = `${CACHE_URL}?k=${encodeURIComponent(key)}`;
        await c.put(url, res);
      } catch {
        /* best effort: a failed write only costs the next call a miss */
      }
    },
  };
}

// The active backend. Node/stdio never calls configureCache and keeps the
// zero-dependency Map; worker.ts switches backends once at module load.
let backend: CacheBackend = mapBackend;

export function configureCache(opts: { cloudflareCache?: boolean } = {}): void {
  if (opts.cloudflareCache) {
    // Workers exposes { default: Cache } on globalThis.caches; DOM lib types
    // hide `default`, hence the local structural type.
    const cachesRef = (globalThis as { caches?: { default?: Cache } }).caches;
    if (cachesRef?.default) backend = cfCacheBackend(cachesRef as { default: Cache });
    // No caches global (Node, old runtimes): silently keep the Map backend.
  } else {
    backend = mapBackend;
  }
}

// Test hook: reset to the Map backend and wipe it between suites.
export function resetCacheForTests(): void {
  backend = mapBackend;
  store.clear();
  inflight.clear();
}

const inflight = new Map<string, Promise<unknown>>();

// Is this key already served without touching upstream? Used by the search
// page walk, which is allowed only a bounded number of *live* pages per call:
// a page that comes out of the cache costs no upstream request, so the walk
// may pass over it and keep going (and a repeated call resumes the walk
// instead of restarting it).
export async function isCached(key: string): Promise<boolean> {
  const hit = await backend.get(key);
  return hit !== undefined;
}

export async function cached<T>(
  key: string,
  ttlMs: number,
  fn: () => Promise<T>
): Promise<T> {
  const hit = await backend.get<T>(key);
  if (hit !== undefined) return hit;
  const ongoing = inflight.get(key);
  if (ongoing) return ongoing as Promise<T>;
  // Keep the in-flight entry until the value is actually stored: deleting it
  // before the async backend write lets a request arriving in between miss and
  // fetch the same upstream page twice.
  const p = Promise.resolve()
    .then(fn)
    .then(async (value) => {
      try {
        await backend.set(key, value, ttlMs);
      } catch {
        /* cache writes are best effort: a failed write must not fail the call */
      }
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export const MIN = 60_000;
export const HOUR = 3_600_000;
