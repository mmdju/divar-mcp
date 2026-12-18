// Kenar brand_model resolver: agent text -> exact upstream enum slug.
//
// The web search endpoint only honours brand_model with the FULL Kenar slug
// ("Audi Q4 e-tron" returns 10/10 Audi Q4; bare "Audi" matches nothing).
// These slugs live in the keyless Kenar assets endpoint
// (/v1/open-platform/assets/brand-model/{leaf}), cached 24h. Matching is
// substring on folded text (Persian + English), longest slug wins so
// "audi q4" resolves to "Audi Q4 e-tron" rather than "Audi". No match ->
// null, and the caller falls back to plain text search (never guess).

import { BRAND_MODEL_LEAVES, KENAR_API, KENAR_TTL, KENAR_TIMEOUT_MS, UA } from "./config.js";
import { cached } from "./cache.js";
import { faFold, str } from "./normalize.js";

interface BrandEntry {
  slug: string;
  display: string;
}

function fold(s: unknown): string {
  return faFold(s).toLowerCase().replace(/[\s_\u200C\u200D-]+/g, "");
}

// Tests shrink the timeout so the hung-upstream case runs in milliseconds.
let testKenarTimeoutMs: number | null = null;
export function setKenarTimeoutForTests(ms: number | null): void {
  testKenarTimeoutMs = ms;
}
const kenarTimeout = () => testKenarTimeoutMs ?? KENAR_TIMEOUT_MS;

async function fetchEnum(leaf: string): Promise<BrandEntry[]> {
  const res = await fetch(`${KENAR_API}/v1/open-platform/assets/brand-model/${leaf}`, {
    headers: { "User-Agent": UA, Accept: "application/json" },
    // Same discipline as divarCall: a hung Kenar must time out, and the
    // caller degrades to plain text search instead of failing the search.
    signal: AbortSignal.timeout(kenarTimeout()),
  });
  if (!res.ok) throw new Error(`Kenar brand-model ${leaf}: HTTP ${res.status}`);
  const j = (await res.json()) as { brand_models?: Array<{ slug?: unknown; display?: unknown }> };
  return (j.brand_models ?? [])
    .map((e) => ({ slug: str(e.slug), display: str(e.display) }))
    .filter((e) => e.slug);
}

function brandModels(leaf: string): Promise<BrandEntry[]> {
  if (!BRAND_MODEL_LEAVES.includes(leaf)) return Promise.resolve([]);
  return cached(`kenar:brand-model:${leaf}`, KENAR_TTL, () => fetchEnum(leaf));
}

// Best exact-slug match for free text, or null. Longest slug wins.
export async function resolveBrandModel(leaf: string, text: unknown): Promise<string | null> {
  const q = fold(text);
  if (!q || q.length < 2) return null;
  let entries: BrandEntry[];
  try {
    entries = await brandModels(leaf);
  } catch {
    return null; // Kenar down -> caller falls back to text search
  }
  let best: string | null = null;
  for (const e of entries) {
    const slugF = fold(e.slug);
    const dispF = fold(e.display);
    if (!slugF || slugF.length < 2) continue;
    // Either direction: query holds the slug ("audi q4 e-tron" typed fully)
    // or the slug holds the query ("audi q4" prefixes "audiq4etron").
    // Short queries (<4 chars) only match outward - "s24" must not match
    // every slug containing those digits by accident.
    const tail = slugF.split(fold(e.slug.split(" ")[0]))[1] ?? "";
    const slugHit =
      q.includes(slugF) ||
      (q.length >= 4 && (slugF.includes(q) || (tail.length >= 3 && (q.includes(tail) || tail.includes(q)))));
    const dispHit = dispF.length >= 3 && q.length >= 3 && (dispF.includes(q) || q.includes(dispF));
    if (slugHit || dispHit) {
      if (!best || e.slug.length > best.length) best = e.slug;
    }
  }
  return best;
}
