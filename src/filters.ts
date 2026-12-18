// Single source of truth for every search filter search_ads can send upstream.
//
// An unknown filter key is silently ignored by Divar's search endpoint (HTTP
// 200, identical page), and an unknown enum value is HTTP 400 for the whole
// search. Every key listed for a leaf below was therefore verified with a
// value-level token diff (two disjoint windows must return two different pages,
// or a boolean flag must reshape the page): a status code alone proves nothing.
// The complete list was re-verified against the live endpoint on 2026-12-18,
// together with the filter widgets the site's own category pages render.
//
// The option lists (what "کولر گازی" or "تک‌برگ" translates to upstream) come
// from src/data/filter-fields.ts, which scripts/vendor-assets.mjs generates from
// those same category pages.

import { RAW_FILTER_FIELDS } from "./data/filter-fields.js";
import { faFold } from "./normalize.js";

export const CATEGORY_FILTERS: Record<string, string[]> = {
  // --- real estate: rent --------------------------------------------------
  "apartment-rent": [
    "size", // number_range sqm
    "rooms", // repeated_string: ["دو","سه"]
    "credit", // number_range deposit (rahn) in Toman
    "rent", // number_range monthly rent in Toman
    "business-type", // repeated_string: personal | real-estate-business
    "parking",
    "elevator",
    "warehouse",
    "balcony",
    "building-age", // number_range years since build
    "floor", // number_range, negative = basement
    "rebuilt",
    "floors_count",
    "unit_per_floor",
    "building_direction", // repeated_string: north/south/east/west
    "cooling_system",
    "heating_system",
    "floor_type",
    "toilet", // str: squat | seat | squat_seat
    "warm_water_provider",
  ],
  "house-villa-rent": [
    "size",
    "rooms",
    "credit",
    "rent",
    "business-type",
    "parking",
    "balcony",
    "warehouse",
    "rebuilt",
    "building-age",
    "building_direction",
    "cooling_system",
    "heating_system",
    "floor_type",
    "toilet",
    "warm_water_provider",
  ],
  "office-rent": [
    "size",
    "rooms",
    "credit",
    "rent",
    "business-type",
    "parking",
    "elevator",
    "warehouse",
    "building-age",
    "floor",
  ],
  "shop-rent": ["size", "credit", "rent", "business-type"],
  "commercial-rent": ["size", "credit", "rent", "business-type"],
  "industry-agriculture-business-rent": [
    "size",
    "rooms",
    "credit",
    "rent",
    "business-type",
    "building-age",
  ],
  // The parent still rejects the building-fact family upstream (HTTP 400);
  // only these keys were verified on the parent itself.
  "residential-rent": [
    "size",
    "rooms",
    "parking",
    "warehouse",
    "balcony",
    "credit",
    "rent",
    "business-type",
  ],

  // --- real estate: sale --------------------------------------------------
  "apartment-sell": [
    "size",
    "rooms",
    "parking",
    "elevator",
    "warehouse",
    "balcony",
    "business-type",
    "sort",
    "building-age",
    "floor",
    "floors_count",
    "unit_per_floor",
    "rebuilt",
    "toilet",
    "building_direction",
    "cooling_system",
    "heating_system",
    "floor_type",
    "warm_water_provider",
    "price_per_square", // Toman per square metre; verified against ad price/size
    "deed_type", // repeated_string: single_page | multi_page | written_agreement | other
  ],
  "house-villa-sell": [
    "size",
    "rooms",
    "parking",
    "warehouse",
    "balcony",
    "business-type",
    "sort",
    // A villa has no apartment-tower facts: floor, floors_count and
    // unit_per_floor answer HTTP 400 on this leaf.
    "building-age",
    "rebuilt",
    "toilet",
    "building_direction",
    "cooling_system",
    "heating_system",
    "floor_type",
    "warm_water_provider",
    "price_per_square",
    "deed_type",
  ],
  "residential-sell": [
    "size",
    "parking",
    "warehouse",
    "balcony",
    "business-type",
    "sort",
    "price_per_square",
  ],
  "commercial-sell": ["size", "business-type", "sort", "price_per_square"],
  "office-sell": [
    "size",
    "rooms",
    "parking",
    "elevator",
    "warehouse",
    "business-type",
    "sort",
    "building-age",
    "floor",
    "price_per_square",
  ],
  "shop-sell": [
    "size",
    "rooms",
    "business-type",
    "sort",
    "building-age",
    "price_per_square",
  ],
  // plot-old offers "parking" in the site panel and the API honours it, but it
  // always empties the list (no land ad carries parking) - deliberately left
  // out so the server never offers a filter that can only answer "none".
  "plot-old": ["size", "business-type", "sort", "price_per_square"],
  "industry-agriculture-business-sell": [
    "size",
    "rooms",
    "business-type",
    "sort",
    "building-age",
    "price_per_square",
  ],
  // The umbrella covers rent and sale alike; only the seller key is honoured
  // everywhere. Agents drop to a concrete leaf for the rest.
  "real-estate": ["business-type"],

  // --- vehicles -----------------------------------------------------------
  light: [
    "sort",
    "usage", // number_range: mileage in km
    "exchange",
    "brand_model",
    "business-type", // personal | car-business (نمایشگاه)
    "color", // repeated_string Persian names
    "fuel_type",
    "gearbox", // str: manual | automatic
    "chassis_status",
    "body_status",
    "motor_status",
    "brand_model_manufacturer_origin",
    "third_party_insurance_deadline", // number_range months left
    "has_installment_sale",
    "production-year", // number_range model year
    "car_body_type", // repeated_string: sedan/hatchback/suv/...
  ],
  vehicles: ["exchange", "sort"],
  motorcycles: ["exchange", "sort"],

  // --- goods / electronics ------------------------------------------------
  "mobile-phones": [
    "brand_model",
    "status", // new | like-new | used | repair-needed
    "internal_storage", // 128GB, 256GB, ...
    "ram_memory", // 8GB, 12GB, ...
    "base_color", // Persian colour names
    "sim_card_slot", // 1 | 2 | +3
    "has_installment_sale",
    "goods-business-type", // personal | marketplace
    "exchange",
    "sort",
    "originality", // str: original | fake
  ],
  "mobile-tablet": ["status", "goods-business-type", "exchange", "sort"],
  "electronic-devices": ["goods-business-type", "exchange", "sort"],
  computers: ["goods-business-type", "exchange", "sort"],
  laptops: ["goods-business-type", "exchange", "sort"],
};

// Which leaves have a Kenar brand_model enum worth resolving.
export const BRAND_MODEL_LEAVES = ["light", "mobile-phones"];

// Parent slugs agents type that must search as their filter-capable leaf.
// `cars` folds to `light` (the car leaf); `vehicles` deliberately does NOT,
// because it lists motorcycles, helmets and parts that `light` never returns.
// The bare `real-estate` umbrella is not aliased either: it covers rent and
// sale alike. `-sale` spellings fold to the real `-sell` leaf.
export const CATEGORY_ALIASES: Record<string, string> = {
  cars: "light",
  "apartment-sale": "apartment-sell",
  "house-villa-sale": "house-villa-sell",
  "residential-sale": "residential-sell",
  "commercial-sale": "commercial-sell",
  "office-sale": "office-sell",
  "shop-sale": "shop-sell",
  "industry-agriculture-business-sale": "industry-agriculture-business-sell",
};

// Upstream filter key -> the search_ads input name(s) the caller used for it.
// This drives BOTH the disclosure of inputs that could not be sent (the reader
// sees their own parameter name, not the upstream key) and the caller-facing
// filter list divar_suggest / resources hand out.
//
// sort, exchange and the seller keys are absent on purpose: their inputs carry
// their own notes, and their caller-facing name is listed separately below.
export const FILTER_PARAM_NAMES: Record<string, string[]> = {
  size: ["min_size_sqm", "max_size_sqm"],
  rooms: ["rooms"],
  credit: ["min_credit_toman", "max_credit_toman"],
  rent: ["min_rent_toman", "max_rent_toman"],
  parking: ["parking"],
  elevator: ["elevator"],
  warehouse: ["warehouse"],
  balcony: ["balcony"],
  usage: ["min_mileage_km", "max_mileage_km"],
  status: ["condition"],
  internal_storage: ["min_storage_gb", "max_storage_gb"],
  ram_memory: ["min_ram_gb", "max_ram_gb"],
  base_color: ["color"],
  color: ["color"],
  sim_card_slot: ["sim_slots"],
  has_installment_sale: ["installment"],
  brand_model: ["brand_model"],
  "building-age": ["min_building_age_years", "max_building_age_years"],
  floor: ["min_floor", "max_floor"],
  floors_count: ["min_building_floors", "max_building_floors"],
  unit_per_floor: ["min_units_per_floor", "max_units_per_floor"],
  rebuilt: ["rebuilt"],
  toilet: ["toilet"],
  building_direction: ["building_direction"],
  cooling_system: ["cooling_system"],
  heating_system: ["heating_system"],
  floor_type: ["floor_type"],
  warm_water_provider: ["warm_water_provider"],
  fuel_type: ["fuel_type"],
  gearbox: ["gearbox"],
  chassis_status: ["chassis_status"],
  body_status: ["body_status"],
  motor_status: ["motor_status"],
  brand_model_manufacturer_origin: ["brand_model_manufacturer_origin"],
  third_party_insurance_deadline: ["min_insurance_months", "max_insurance_months"],
  "production-year": ["min_model_year", "max_model_year"],
  car_body_type: ["body_type"],
  price_per_square: ["min_price_per_sqm_toman", "max_price_per_sqm_toman"],
  deed_type: ["deed_type"],
  originality: ["originality"],
};

// Upstream keys whose caller-facing input name is not a plain filter param.
const SPECIAL_PARAM_NAMES: Record<string, string[]> = {
  sort: ["sort"],
  exchange: ["exchange"],
  "business-type": ["seller_type"],
  "goods-business-type": ["seller_type"],
};

// Reverse index: one input name -> every upstream key it can become (a single
// param like `color` maps to phones' base_color AND cars' color).
const PARAM_TO_UPSTREAM: Map<string, string[]> = (() => {
  const out = new Map<string, string[]>();
  for (const [up, params] of Object.entries(FILTER_PARAM_NAMES)) {
    for (const p of params) out.set(p, [...(out.get(p) ?? []), up]);
  }
  return out;
})();

/** Every upstream key this input can become. */
export function upstreamKeysFor(param: string): string[] {
  return PARAM_TO_UPSTREAM.get(param) ?? [param];
}

/** Does this category leaf accept this upstream filter key? */
export function leafAcceptsFilter(leaf: string | undefined, key: string): boolean {
  if (!leaf) return false;
  return (CATEGORY_FILTERS[leaf] ?? []).includes(key);
}

/** search_ads parameter names a leaf (or its alias) honours. */
export function callerParamsForLeaf(leaf: string): string[] {
  const target = CATEGORY_ALIASES[leaf] ?? leaf;
  const out: string[] = [];
  for (const key of CATEGORY_FILTERS[target] ?? []) {
    const names = FILTER_PARAM_NAMES[key] ?? SPECIAL_PARAM_NAMES[key] ?? [];
    for (const n of names) if (!out.includes(n)) out.push(n);
  }
  return out;
}

/** Every leaf (and alias) mapped to the caller-facing search_ads parameters it honours. */
export function callerFiltersByLeaf(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const leaf of Object.keys(CATEGORY_FILTERS)) out[leaf] = callerParamsForLeaf(leaf);
  for (const alias of Object.keys(CATEGORY_ALIASES)) out[alias] = callerParamsForLeaf(alias);
  return out;
}

// ------------------------------------------------- vendored filter widgets

export interface FilterFieldSpec {
  type: string;
  options?: Array<[key: string, label: string]>;
}

// The widget snapshot carries every leaf the server wires filters on. A leaf
// without its own entry still resolves through the rent panel's vocabulary for
// the SAME key: the upstream enum vocabulary is site-wide. A direct hit wins.
const SPEC_FALLBACK_LEAF = "apartment-rent";

function specFor(leaf: string | undefined, key: string): FilterFieldSpec | null {
  if (!leaf) return null;
  const direct = RAW_FILTER_FIELDS[leaf]?.[key];
  if (direct) return direct;
  // The shared vocabulary fallback only applies when this leaf actually
  // accepts the key; an unsupported key gets no "valid options" list from
  // some other category's panel.
  if (!leafAcceptsFilter(leaf, key)) return null;
  return RAW_FILTER_FIELDS[SPEC_FALLBACK_LEAF]?.[key] ?? null;
}

export function filterFieldSpec(leaf: string | undefined, key: string): FilterFieldSpec | null {
  return specFor(leaf, key);
}

// Resolve caller text to the upstream enum key. Either spelling works: the key
// itself ("air_conditioner") or what the site shows ("کولر گازی"), folded for
// the usual Persian drift. null means "no such option" - never guessed, because
// an unknown value is HTTP 400 for the WHOLE search.
export function resolveFilterOption(leaf: string, key: string, input: unknown): string | null {
  const raw = typeof input === "string" ? input.trim() : "";
  if (!raw) return null;
  const opts = specFor(leaf, key)?.options;
  if (!opts) return raw; // no vendored list for this key - it is not an enum we know
  const fold = (s: string) => faFold(s).toLowerCase().replace(/[\s_\u200C\u200D-]+/g, "");
  const q = fold(raw);
  if (!q) return null;
  for (const [k, label] of opts) {
    if (fold(k) === q || fold(label) === q) return k;
  }
  return null;
}

/** The option list of an enum key, as "key (label)" strings for disclosures. */
export function filterOptionList(leaf: string | undefined, key: string, limit = 40): string[] {
  const opts = specFor(leaf, key)?.options;
  if (!opts) return [];
  const shown = opts.slice(0, limit).map(([k, label]) => `${k} (${label})`);
  return opts.length > limit ? [...shown, `... ${opts.length - limit} more`] : shown;
}

// Seller filter routing: the agent-facing seller_type -> the upstream key and
// option that leaf actually accepts. Derived from CATEGORY_FILTERS so it can
// never disagree with the allow-list, and returns null (rather than guessing)
// for combinations the leaf rejects - the caller discloses those.
export function sellerFilterValue(
  leaf: string,
  sellerType: string
): { key: string; value: string } | null {
  const keys = CATEGORY_FILTERS[leaf] ?? [];
  if (sellerType === "personal") {
    if (keys.includes("business-type")) return { key: "business-type", value: "personal" };
    if (keys.includes("goods-business-type")) return { key: "goods-business-type", value: "personal" };
    return null;
  }
  if (sellerType === "real-estate-business") {
    // The value must be one the leaf's own panel offers: the car leaf carries
    // `business-type` too, but only personal / car-business, so guessing this
    // option there would be HTTP 400 for the whole search.
    const opts = specFor(leaf, "business-type")?.options ?? [];
    return keys.includes("business-type") && opts.some(([k]) => k === "real-estate-business")
      ? { key: "business-type", value: "real-estate-business" }
      : null;
  }
  if (sellerType === "shop" || sellerType === "marketplace") {
    // Goods leaves use marketplace. The car leaf carries car-business (نمایشگاه)
    // among its own vendored options - read from the table, never guessed: a
    // leaf without the option stays null and the response says the filter did
    // not apply, because an unknown value is HTTP 400 for the WHOLE search.
    if (keys.includes("goods-business-type")) {
      return { key: "goods-business-type", value: "marketplace" };
    }
    const opts = RAW_FILTER_FIELDS[leaf]?.["business-type"]?.options ?? [];
    if (opts.some(([k]) => k === "car-business")) {
      return { key: "business-type", value: "car-business" };
    }
    return null;
  }
  return null;
}
