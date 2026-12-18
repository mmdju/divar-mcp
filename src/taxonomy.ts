// The full Divar taxonomy, resolved at runtime from the vendored snapshots.
//
// Divar's own behaviour is what makes this file necessary. It answers an
// unrecognized category with HTTP 200 and zero rows, and an unrecognized city
// id with HTTP 200 and a NATIONWIDE list - neither raises an error. So "is this
// slug/id real?" has to be answered HERE, against a table we control, instead of
// being asked of upstream and believed.
//
// Both lookups accept what a person actually types: the Latin slug, the Persian
// name, or the numeric id, folded for the usual Persian spelling drift
// (ZWNJ vs space, آ vs ا, ي vs ی) by normalize.ts.

import { CATEGORY_ALIASES } from "./config.js";
import { RAW_CATEGORIES } from "./data/categories.js";
import { RAW_CITIES } from "./data/cities.js";
import { RAW_PROVINCES } from "./data/provinces.js";
import { faFold } from "./normalize.js";

// One key shape for every lookup: folded, lowercased, and with the separators
// people leave out ("apartment rent" / "apartment-rent" / "apartmentrent" all
// collapse to the same string).
export function lookupKey(input: unknown): string {
  return faFold(input).toLowerCase().replace(/[\s_\u200C\u200D-]+/g, "");
}

// ------------------------------------------------------------------ categories

export interface CategoryInfo {
  slug: string;
  parent: string | null;
  // The site's own wording (divar.ir nav) - what a user sees and types back.
  name: string;
  // The open-API breadcrumb's wording when it differs, kept so both spellings
  // resolve ("اجاره مسکونی" and "اجارهٔ مسکونی" are different strings).
  altName?: string;
}

export const CATEGORY_BY_SLUG: Map<string, CategoryInfo> = new Map(
  RAW_CATEGORIES.map(([slug, parent, name, altName]) => [slug, { slug, parent, name, ...(altName ? { altName } : {}) }])
);

export const CATEGORY_COUNT = RAW_CATEGORIES.length;

export const CATEGORY_CHILDREN: Map<string, string[]> = (() => {
  const out = new Map<string, string[]>();
  for (const [slug, parent] of RAW_CATEGORIES) {
    if (!parent) continue;
    const list = out.get(parent) ?? [];
    list.push(slug);
    out.set(parent, list);
  }
  return out;
})();

/** How deep a slug sits below its top-level vertical (0 = a vertical). */
export function categoryDepth(slug: string): number {
  let depth = 0;
  let node = CATEGORY_BY_SLUG.get(slug);
  while (node?.parent && depth < 12) {
    depth++;
    node = CATEGORY_BY_SLUG.get(node.parent);
  }
  return depth;
}

/** Root-to-leaf Persian names, e.g. apartment-rent -> ["املاک", "اجاره مسکونی", "آپارتمان"]. */
export function categoryPath(slug: string): string[] {
  const names: string[] = [];
  let node = CATEGORY_BY_SLUG.get(slug);
  let guard = 0;
  while (node && guard++ < 12) {
    names.unshift(node.name);
    node = node.parent ? CATEGORY_BY_SLUG.get(node.parent) : undefined;
  }
  return names;
}

/** Every slug under a vertical, including itself (for "what is in املاک?"). */
export function categorySubtree(slug: string): string[] {
  const out: string[] = [slug];
  for (const child of CATEGORY_CHILDREN.get(slug) ?? []) out.push(...categorySubtree(child));
  return out;
}

// Slugs and config aliases: unambiguous by construction, so one key -> one slug.
const SLUG_LOOKUP: Map<string, string> = (() => {
  const table = new Map<string, string>();
  for (const [slug] of RAW_CATEGORIES) table.set(lookupKey(slug), slug);
  for (const [key, slug] of Object.entries(CATEGORY_ALIASES)) table.set(lookupKey(key), slug);
  return table;
})();

// Persian names CAN collide, and the collision is not cosmetic: Divar calls both
// apartment-rent and apartment-sell "آپارتمان", so guessing one of them would
// silently answer a rent question with for-sale ads. Names therefore map to a
// list, and more than one candidate is reported instead of picked.
// Both wordings of a category are indexed: the site's label (name) and the
// open-API breadcrumb's (altName), because agents type whichever they saw.
const NAME_LOOKUP: Map<string, string[]> = (() => {
  const table = new Map<string, string[]>();
  const add = (slug: string, label: string | undefined) => {
    const k = label ? lookupKey(label) : "";
    if (!k) return;
    const list = table.get(k) ?? [];
    if (!list.includes(slug)) list.push(slug);
    table.set(k, list);
  };
  for (const [slug, , name, altName] of RAW_CATEGORIES) {
    add(slug, name);
    add(slug, altName);
  }
  return table;
})();

/** Persian names that map to more than one leaf, shallowest first. */
export const AMBIGUOUS_NAMES: Map<string, string[]> = new Map(
  [...NAME_LOOKUP.entries()]
    .filter(([, slugs]) => slugs.length > 1)
    .map(([key, slugs]) => [key, [...slugs].sort((a, b) => categoryDepth(a) - categoryDepth(b))])
);

export interface CategoryResolution {
  /** The upstream slug to send, or null when nothing was given/was resolved. */
  slug: string | null;
  /** The raw text that did not resolve, for disclosure. */
  unknown: string | null;
  /** Set when the text matched several leaves - the candidates, never a guess. */
  ambiguous?: string[];
}

/**
 * Resolve agent text to a real Divar category slug.
 *
 * A miss is reported, never swallowed: sending an unknown slug upstream returns
 * zero rows, and reporting that as "no ads matched" would blame the market for
 * the caller's own typo. An ambiguous Persian name is reported too, because
 * picking between "آپارتمان" rent and sale is the caller's call, not ours.
 */
export function resolveCategory(input: unknown): CategoryResolution {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) return { slug: null, unknown: null };
  const key = lookupKey(raw);
  const bySlug = SLUG_LOOKUP.get(key);
  if (bySlug) return { slug: bySlug, unknown: null };
  const names = NAME_LOOKUP.get(key);
  if (names?.length === 1) return { slug: names[0], unknown: null };
  if (names && names.length > 1) {
    return {
      slug: null,
      unknown: raw,
      ambiguous: [...names].sort((a, b) => categoryDepth(a) - categoryDepth(b)),
    };
  }
  return { slug: null, unknown: raw };
}

/** Is this exactly a real slug? Used where an alias would be wrong. */
export const isRealCategorySlug = (slug: string): boolean => CATEGORY_BY_SLUG.has(slug);

/** The top-level verticals, in a stable order. */
export function topLevelCategories(): CategoryInfo[] {
  return RAW_CATEGORIES.filter(([, parent]) => parent === null)
    .map(([slug]) => CATEGORY_BY_SLUG.get(slug)!)
    .sort((a, b) => a.slug.localeCompare(b.slug));
}

// ---------------------------------------------------------------------- cities

export interface CityInfo {
  id: string;
  slug: string;
  name: string;
  parent: string;
  // Set only on province rows (they have no parent place), so a caller can
  // tell "the whole province" from "one city" in a matches list.
  level?: "province";
}

export const CITY_BY_ID: Map<string, CityInfo> = new Map(
  RAW_CITIES.map(([id, slug, name, parent]) => [id, { id, slug, name, parent }])
);

export const CITY_COUNT = RAW_CITIES.length;

// ------------------------------------------------------------------ provinces
// Valid city_ids in their own right (probed 2026-10-04: search answers one with
// a page spanning its cities), but NOT cities - kept apart so a province never
// shows up in a city list or gets counted as one.
export interface ProvinceInfo {
  id: string;
  slug: string;
  name: string;
}

export const PROVINCE_BY_ID: Map<string, ProvinceInfo> = new Map(
  RAW_PROVINCES.map(([id, slug, name]) => [id, { id, slug, name }])
);

export const PROVINCE_COUNT = RAW_PROVINCES.length;

const PROVINCE_LOOKUP: Map<string, string> = (() => {
  const out = new Map<string, string>();
  for (const [id, slug, name] of RAW_PROVINCES) {
    for (const key of [id, slug, name]) {
      const k = lookupKey(key);
      if (k) out.set(k, id);
    }
  }
  return out;
})();

/** Is this id a province rather than a city? */
export function isProvinceId(id: string): boolean {
  return PROVINCE_BY_ID.has(id);
}

/** Persian names of the cities a province id spans (for disclosures). */
export function citiesInProvince(provinceId: string): string[] {
  return RAW_CITIES.filter(([, , , parent]) => parent === provinceId).map(([, , name]) => name);
}

// Key -> city id. Same rule as categories: an ambiguous name resolves to the
// LOWEST numeric id, which is Divar's own ordering of the major cities
// (tehran=1, karaj=2, mashhad=3) and therefore the least surprising pick.
const CITY_LOOKUP: Map<string, string> = (() => {
  const out = new Map<string, string>();
  const add = (key: string, id: string) => {
    const k = lookupKey(key);
    if (!k) return;
    const existing = out.get(k);
    if (!existing || Number(id) < Number(existing)) out.set(k, id);
  };
  for (const [id, slug, name, , secondSlug] of RAW_CITIES) {
    add(id, id);
    add(slug, id);
    add(name, id);
    // Divar's own canonical URL slug for 32 cities (shahroud, varamin, ...)
    if (secondSlug) add(secondSlug, id);
  }
  return out;
})();

/** Numeric id / Latin slug / Persian name -> Divar city id, or null.
 *  Provinces resolve too: their ids are valid city_ids and search answers one
 *  with a page spanning the whole province (probed 2026-10-04). */
export function resolveCityText(input: unknown): string | null {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) return null;
  const key = lookupKey(raw);
  return CITY_LOOKUP.get(key) ?? PROVINCE_LOOKUP.get(key) ?? null;
}

/** Persian display name for a city id (what the ad rows themselves report).
 *  For a province id, the province's own name. */
export function cityName(id: string): string | null {
  return CITY_BY_ID.get(id)?.name ?? PROVINCE_BY_ID.get(id)?.name ?? null;
}

/**
 * Cities matching a fragment, best first. Lets divar_suggest answer for any of
 * the 1177 cities instead of the 36 someone typed into a config file, and lets
 * an agent recover from a typo without a second round-trip.
 */
export function searchCities(fragment: unknown, max = 8): CityInfo[] {
  const q = lookupKey(fragment);
  if (!q) return [];
  // Provinces ride along, marked: "خراسان" should offer the province as well
  // as the cities inside it - a province is a valid search scope.
  const all: CityInfo[] = [
    ...RAW_CITIES.map(([id, slug, name, parent]) => ({ id, slug, name, parent })),
    ...RAW_PROVINCES.map(([id, slug, name]) => ({ id, slug, name, parent: "", level: "province" as const })),
  ];
  const out: CityInfo[] = [];
  const seen = new Set<string>();
  // Exact hits first, then prefix hits, then substring - each pass stops as soon
  // as max is reached, so a common fragment cannot return a huge list.
  for (const test of [
    (c: CityInfo) => lookupKey(c.name) === q || lookupKey(c.slug) === q || c.id === q,
    (c: CityInfo) => lookupKey(c.name).startsWith(q) || lookupKey(c.slug).startsWith(q),
    (c: CityInfo) => lookupKey(c.name).includes(q) || lookupKey(c.slug).includes(q),
  ]) {
    for (const city of all) {
      if (seen.has(city.id) || !test(city)) continue;
      seen.add(city.id);
      out.push(city);
      if (out.length >= max) return out;
    }
  }
  return out;
}
