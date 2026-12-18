// divar-mcp tools. Seven read-only tools; contact info is deliberately absent:
// phone numbers need the seller's own login, and this server never logs in.

import {
  ATTRIBUTION,
  CATEGORIES,
  CATEGORY_ALIASES,
  CATEGORY_FILTERS,
  CITIES,
  FILTER_PARAM_NAMES,
  NO_CONTACT_MSG,
  SEARCH_PAGE_WALK_MAX,
  callerFiltersByLeaf,
  filterFieldSpec,
  filterOptionList,
  leafAcceptsFilter,
  resolveFilterOption,
  sellerFilterValue,
  upstreamKeysFor,
} from "./config.js";

// Human-readable leaf list for a parameter description, built from the same
// allow-list the request builder uses so the copy cannot drift from the wire.
const leavesTaking = (key: string): string =>
  Object.entries(CATEGORY_FILTERS)
    .filter(([, keys]) => keys.includes(key))
    .map(([slug]) => slug)
    .join(", ");
import { UpstreamError } from "./http.js";
import { isCached } from "./cache.js";
import { clampLimit, clampPage, faFold, num, str } from "./normalize.js";
import {
  detailsOf,
  detailsRaw,
  districtsRaw,
  emptyList,
  filterCards,
  flagFarBelowMarket,
  searchKey,
  searchRaw,
  type AdCard,
} from "./project.js";
import {
  CATEGORY_BY_SLUG,
  CATEGORY_COUNT,
  CITY_COUNT,
  categoryPath,
  citiesInProvince,
  cityName,
  isProvinceId,
  lookupKey,
  resolveCategory,
  resolveCityText,
  searchCities,
  topLevelCategories,
} from "./taxonomy.js";

// openWorldHint: false is declared (not left to the MCP default of true):
// results depend on Divar's live state, and the checklist for tools touching
// the outside world wants that explicit.
export const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export interface ToolDef {
  name: string;
  // Human-readable title per the MCP spec (distinct from the wire `name`).
  title: string;
  description: string;
  inputSchema: Record<string, unknown>;
  run: (args: Record<string, unknown>) => Promise<unknown>;
}

// Resolution outcome for one city input: id, or the raw text that failed.
interface CityResolution {
  ids: string[];
  unknown: string[];
  // Resolved inputs past the 5-city cap. Dropped - but never silently: the
  // disclosure names them, because "up to 5 cities" was something only the
  // input schema knew.
  ignored: string[];
}

// Every city Divar has is resolvable now, from the vendored snapshot (taxonomy).
// The old table was 36 hardcoded majors, and both ways of missing it were bad:
// a Latin slug (the shape Kenar's asset ships) was silently ignored upstream and
// came back as a NATIONWIDE list, and a bare number was passed through
// unchecked - so `city: "99999999"` searched the whole country while the
// response still claimed that id. resolveCityText() validates instead, so a
// number that is not a real city id is reported as unknown exactly like an
// unrecognized name.
function resolveCities(city: unknown, cities: unknown): CityResolution {
  const raw = [...(Array.isArray(cities) ? cities : []), city];
  const resolved: string[] = [];
  const unknown: string[] = [];
  for (const c of raw) {
    const text = str(c).trim();
    if (!text) continue;
    const id = resolveCityText(text);
    if (id) resolved.push(id);
    else unknown.push(text);
  }
  const deduped = [...new Set(resolved)];
  return {
    ids: deduped.slice(0, 5),
    unknown: [...new Set(unknown)],
    ignored: deduped.slice(5),
  };
}

// The usage error for city names nothing resolves. Names divar_suggest,
// because that tool is how an agent recovers (real id, category, districts).
function unknownCityError(names: string[]): UpstreamError {
  const list = names.map((n) => `'${n}'`).join(", ");
  // Name the closest real cities: a typo is the common case, and the answer the
  // caller needs is the right spelling, not a lecture about 1177 cities.
  const near: string[] = [];
  const seen = new Set<string>();
  for (const n of names) {
    for (const c of searchCities(n, 3)) {
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      near.push(`'${c.name}' (id ${c.id})`);
      if (near.length >= 3) break;
    }
  }
  return new UpstreamError(
    `Unknown Divar cit${names.length > 1 ? "ies" : "y"}: ${list}. ` +
      `Divar has ${CITY_COUNT} cities and none of these matched one. ` +
      (near.length ? `Did you mean ${near.join(", ")}? ` : "") +
      "Nothing was searched, so no results below are from the wrong city. Call divar_suggest for the exact id.",
    "usage"
  );
}

// Shared disclosure shape for responses where some city input did not resolve.
function cityDisclosure(res: CityResolution, defaulted: boolean): Record<string, unknown> {
  const out: Record<string, unknown> = {
    city_ids_used: res.ids.length ? res.ids : defaulted ? [CITIES.tehran] : [],
  };
  // A province id is a valid scope (probed: search answers it with a page
  // spanning its cities) - but it is NOT one city, and the caller should know
  // which of their ids widened the answer.
  const provinces = res.ids.filter(isProvinceId).map((id) => cityName(id) ?? id);
  if (provinces.length) {
    out.city_scope_note =
      `${provinces.join(", ")} ${provinces.length > 1 ? "are provinces" : "is a province"}: Divar answers ` +
      `${provinces.length > 1 ? "them" : "it"} with a page spanning that province's cities, so the results below ` +
      "cover a wider area than one city.";
  }
  if (defaulted) out.city_defaulted = "no city given - defaulted to tehran (id 1)";
  if (res.unknown.length) {
    out.city_resolved = false;
    out.unknown_cities = res.unknown;
    out.city_note =
      `These were not recognized as Divar cities: ${res.unknown.map((n) => `'${n}'`).join(", ")}. ` +
      (res.ids.length
        ? `Results cover only: ${res.ids.join(", ")}. `
        : "Nothing was searched for those names. ") +
      "Use divar_suggest for the right city id.";
  }
  if (res.ignored.length) {
    out.cities_ignored = res.ignored;
    out.city_note =
      (out.city_note ? `${out.city_note} ` : "") +
      `${res.ignored.length} more cit${res.ignored.length > 1 ? "ies were" : "y was"} given past the 5-city cap ` +
      `and dropped: ${res.ignored.join(", ")}. Run a second search for the rest, or narrow with a province id.`;
  }
  return out;
}

function withAttribution(obj: Record<string, unknown>): Record<string, unknown> {
  return { ...obj, attribution: ATTRIBUTION };
}

const errText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

// A token that cannot even be shaped like a Divar token ("xy") is the caller's
// typo, not an upstream problem. It is the one failure retrying can never fix,
// so it must never share a bucket with a throttle.
const isBadToken = (err: unknown): boolean => err instanceof UpstreamError && err.kind === "usage";

// Re-raise an upstream failure with the token that caused it, keeping its kind
// and status so callers still see a throttle as a throttle.
function asUpstreamError(err: unknown, token: string): UpstreamError {
  return err instanceof UpstreamError
    ? new UpstreamError(`token ${token}: ${err.message}`, err.kind, { status: err.status })
    : new UpstreamError(`Could not fetch token ${token} (${errText(err)}).`, "network");
}
const suggestTool: ToolDef = {
  name: "divar_suggest",
  title: "Suggest Divar search terms",
  description:
    `Turn vague wording into real Divar search terms: any of Divar's ${CATEGORY_COUNT} categories (${topLevelCategories().length} top-level ones in 'verticals'), ` +
    `any of its ${CITY_COUNT} cities and that city's neighbourhoods. ` +
    "Call this first when the wording is vague instead of guessing an id - search_ads refuses an unknown city and names an " +
    "unknown category in filters_not_applied. Also lists category_filters: the search_ads parameter names each category " +
    "honours beyond the universal ones (query, city, price, districts, only_photo, pages). " +
    "Next step: pass the slug and city id to search_ads.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "What the user typed." },
      city: { type: "string", description: "City name or id. Default tehran." },
    },
    required: ["query"],
  },
  run: async (args) => {
    const q = faFold(args.query);
    if (!q) throw new UpstreamError("Give me a word to work with - 'query' was empty.", "usage");
    // Suggest never blocks on a city name: it reports what failed instead, so
    // the agent still gets categories/filters help and can fix the city.
    const cityRes = resolveCities(args.city, undefined);
    const defaulted = cityRes.ids.length === 0 && cityRes.unknown.length === 0;
    const cid = cityRes.ids[0] ?? CITIES.tehran;
    const cats = [
      { slug: "vehicles", title: "vehicles", hint: "cars, motorcycles" },
      { slug: CATEGORIES.cars, title: "cars", hint: "pride, peugeot 206/207, dena, tiba" },
      { slug: CATEGORIES.light, title: "light cars", hint: "same as cars - the filter-capable leaf" },
      { slug: CATEGORIES.motorcycles, title: "motorcycles", hint: "honda, benelli" },
      { slug: CATEGORIES.realEstate, title: "real estate", hint: "buy, sell, deposit and rent homes" },
      { slug: CATEGORIES.apartmentRent, title: "apartment rent", hint: "deposit (rahn), monthly rent, sqm, rooms, amenities, building facts" },
      { slug: CATEGORIES.houseVillaRent, title: "house and villa rent", hint: "rent a house/villa: sqm, rooms, deposit, rent, parking, building facts" },
      { slug: CATEGORIES.apartmentSell, title: "apartment buy/sell", hint: "buy a home: sqm, rooms, price, price per sqm, deed type, parking/elevator, building facts" },
      { slug: CATEGORIES.houseVillaSell, title: "house and villa buy", hint: "buy house/villa: sqm, rooms, price, price per sqm, deed type, parking (no elevator/floor)" },
      { slug: CATEGORIES.officeSell, title: "office buy", hint: "office buy: sqm, rooms, price per sqm, age, floor, parking/elevator" },
      { slug: CATEGORIES.officeRent, title: "office rent", hint: "office rent: sqm, rooms, deposit, rent, age, floor, parking/elevator" },
      { slug: CATEGORIES.commercialSell, title: "commercial buy", hint: "office/shop/land buy: sqm and price per sqm everywhere; seller type and sort; leaf-specific extras via category_filters" },
      { slug: CATEGORIES.electronicDevices, title: "electronics", hint: "phones, computers, audio-video" },
      { slug: CATEGORIES.mobilePhones, title: "mobile phones", hint: "iphone, samsung, xiaomi" },
      { slug: CATEGORIES.laptops, title: "laptops", hint: "asus, lenovo, hp" },
      { slug: CATEGORIES.furniture, title: "furniture", hint: "sofa, table, bedroom set" },
      { slug: CATEGORIES.pianoKeyboard, title: "piano and keyboard", hint: "piano, guitar, violin" },
      { slug: CATEGORIES.jobs, title: "jobs and hiring", hint: "job ads, employer, job seeker" },
      { slug: CATEGORIES.transportation, title: "transport jobs", hint: "driver, delivery, logistics work" },
    ];
    const folded = q.replace(/[\u200C\u200D\s]+/g, " ");
    const isBuy = /خرید|بخرم|فروش|بفروشم|for sale|buy|purchase/i.test(folded);
    const isVilla = /ویلا|ویلایی|villa/i.test(folded);
    const isOffice = /دفتر|اداری|مطب|office/i.test(folded);
    const isShop = /مغازه|غرفه|store|shop/i.test(folded);
    const isPlot = /زمین|کلنگی|plot|land/i.test(folded);
    const isHome = /اپارتمان|خونه|خانه|ویلایی|ویلا|متر|اتاق|سوییت|زمین|مغازه|اداری|apartment|house|villa|home|land/i.test(folded);
    const guess =
      /موتور|هوندا|بنلی|motor/i.test(folded) ? CATEGORIES.motorcycles
      : /ماشین|خودرو|پراید|پژو|دنا|206|207|تیبا|ساینا|car/i.test(folded) ? CATEGORIES.cars
      : isBuy && isPlot ? CATEGORIES.plotOld
      : isBuy && isVilla ? CATEGORIES.houseVillaSell
      : isBuy && isOffice ? CATEGORIES.officeSell
      : isBuy && isShop ? CATEGORIES.shopSell
      : isBuy && isHome ? CATEGORIES.apartmentSell
      : isVilla ? CATEGORIES.houseVillaRent
      : isOffice ? CATEGORIES.officeRent
      : isShop ? CATEGORIES.shopRent
      : /اجاره|رهن|ودیعه|اپارتمان|خونه|متر|اتاق|سوییت|rent|apartment/i.test(folded) ? CATEGORIES.apartmentRent
      : /گوشی|موبایل|ایفون|سامسونگ|شیائومی|phone|mobile/i.test(folded) ? CATEGORIES.mobilePhones
      : /لپ.?تاپ|ایسوس|لنوو|laptop/i.test(folded) ? CATEGORIES.laptops
      : /مبل|میز|صندلی|سرویس خواب|furniture/i.test(folded) ? CATEGORIES.furniture
      : /پیانو|کیبورد|گیتار|ویولن|ساز|piano/i.test(folded) ? CATEGORIES.pianoKeyboard
      : /استخدام|کاریابی|راننده|منشی|کارگر|job/i.test(folded) ? CATEGORIES.jobs
      : null;
    let neighbourhoods: Array<{ id: number; name: string }> = [];
    try {
      const raw = await districtsRaw(cid);
      // Live shape: {districts:[{id,name,...}]}, not a bare array.
      const list = Array.isArray(raw) ? raw : (raw?.districts ?? []);
      const words = folded.split(" ").filter((w) => w.length > 2);
      for (const d of list) {
        const name = str(d?.name);
        if (name && words.some((w) => name.includes(w))) {
          neighbourhoods.push({ id: num(d?.id, 0), name });
          if (neighbourhoods.length >= 5) break;
        }
      }
    } catch {
      // districts catalog is a bonus; suggest works without it
    }
    // The full taxonomy is searchable now, so a vague word is answered against
    // the real tree instead of a 14-line list someone typed into this file.
    // Anything that matched is reported with its path - "خانه" lands in
    // خانه و آشپزخانه, and the caller can see which leaf that is.
    //
    // Word by word, for the same reason the cities are: the query is a sentence
    // ("خانه در مشهد"), so matching a whole category name against the whole
    // sentence would match nothing at all.
    const queryWords = q.split(" ").filter((w) => w.length > 2);
    const catSeen = new Set<string>();
    const catMatches: Array<{ slug: string; name: string; path: string[] }> = [];
    for (const word of queryWords) {
      const key = lookupKey(word);
      if (!key) continue;
      const hits = [...CATEGORY_BY_SLUG.values()]
        .filter((c) => lookupKey(c.name).includes(key) || lookupKey(c.slug).includes(key))
        .sort((a, b) => a.name.length - b.name.length);
      for (const c of hits) {
        if (catSeen.has(c.slug)) continue;
        catSeen.add(c.slug);
        catMatches.push({ slug: c.slug, name: c.name, path: categoryPath(c.slug) });
        if (catMatches.length >= 8) break;
      }
      if (catMatches.length >= 8) break;
    }
    // Cities that match the wording: the recovery path for a name outside the
    // majors, and cheaper than making the agent guess an id from a long list.
    // Matched word by word, not against the whole string - "خانه در مشهد" is how
    // people actually write, and the city is never the entire sentence.
    const cityMatches: Array<{ id: string; name: string; level?: "province" }> = [];
    const seenCityIds = new Set<string>();
    for (const word of folded.split(" ").filter((w) => w.length > 2)) {
      for (const c of searchCities(word, 6)) {
        if (seenCityIds.has(c.id)) continue;
        seenCityIds.add(c.id);
        // Provinces carry level: "province" - a wider scope than one city, and
        // search accepts their id as-is.
        cityMatches.push({ id: c.id, name: c.name, ...(c.level === "province" ? { level: "province" as const } : {}) });
        if (cityMatches.length >= 8) break;
      }
      if (cityMatches.length >= 8) break;
    }
    return withAttribution({
      query: q,
      // Known or defaulted: carry the id. Unknown: no fake id - the
      // disclosure below names the failure instead.
      ...(cityRes.ids.length || defaulted ? { city_id: cid } : {}),
      city_resolved: cityRes.unknown.length === 0,
      ...cityDisclosure(cityRes, defaulted),
      city_count: CITY_COUNT,
      city_matches: cityMatches,
      // The short list, because a tool response has to stay small. Every one of
      // the 1177 cities resolves by name, slug or id, so this is a convenience
      // list and NOT the catalogue - cities_note says so, and divar://cities
      // carries all of them.
      cities: Object.entries(CITIES).map(([name, id]) => ({ name, id })),
      cities_note: `These are the ${Object.keys(CITIES).length} most-requested cities, not the full set: Divar has ${CITY_COUNT} and they all resolve by name, slug or id. Read divar://cities for the whole list.`,
      category_count: CATEGORY_COUNT,
      categories: cats,
      categories_note: `These are ${cats.length} common entry points, not the taxonomy: Divar has ${CATEGORY_COUNT} categories. Use category_matches for what the wording matched, verticals for the ${topLevelCategories().length} top-level ones, or read divar://categories for the whole tree.`,
      category_matches: catMatches,
      verticals: topLevelCategories().map((v) => ({ slug: v.slug, name: v.name })),
      guessed_category: guess,
      // Caller-facing parameter names, not upstream keys: an agent should be
      // able to copy a name from here straight into search_ads.
      category_filters: callerFiltersByLeaf(),
      filter_help:
        "Universal search_ads inputs: query, city/cities, category, districts, min/max_price_toman, only_photo, only_video, pages, limit, page. " +
        "Per-category and alias inputs are listed in category_filters (e.g. sort, exchange, seller_type, rooms, credit/rent, building facts, " +
        "price per sqm, deed_type, car/phone specs). Anything a leaf cannot carry comes back in filters_not_applied. See inputSchema.",
      neighbourhoods,
    });
  },
};

const searchTool: ToolDef = {
  name: "search_ads",
  title: "Search Divar ads",
  description:
    "Search Divar classifieds: free text plus city/cities, category, district ids, price range (Toman), photo/video, sort, exchange and seller filters. " +
    "Returns compact cards (token, title, price, district, badges, has_video, url) - never full pages. " +
    "Prices are Toman; negotiable ads have price_toman null; a placeholder price (e.g. \"۱,۰۰۰ تومان\") is labelled " +
    "price_is_placeholder with price_note and price_reading. " +
    "brand_model narrows cars/phones to an exact model ('audi q4', 'galaxy s24'). " +
    "Home filters cover the rent leaves and sale leaves where each leaf carries them: size everywhere, rent adds deposit/credit and rent, sale adds price per square metre; rooms, seller_type, amenities and building facts appear only on the leaves category_filters lists. deed_type is apartment-sell/house-villa-sell only. " +
    "Cars add mileage, body_type, fuel, gearbox, colour and condition facts. Phones add condition, storage, RAM, colour, SIM, instalment and originality; tablets take condition, seller_type, exchange and sort (phones also do). " +
    "Anything a category cannot carry is named in filters_not_applied. " +
    "Use '-sell' slugs for purchases ('apartment-sale' folds to 'apartment-sell'); sort/exchange/seller_type need a category whose leaf carries them. " +
    "Use this to browse; for 'best X under Y' use find_best_value, to judge one ad's price use market_price.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "Free-text search, Persian or English." },
      city: { type: "string", description: "City name or id. Default tehran. Accepts several via 'cities'." },
      cities: { type: "array", items: { type: "string" }, description: "Up to 5 cities at once, names or ids. Combined with 'city'." },
      category: { type: "string", description: "Category slug, e.g. 'cars', 'apartment-rent', 'mobile-phones'." },
      brand_model: { type: "string", description: "Exact model for cars/phones, e.g. 'audi q4', 'galaxy s24'. Resolved to Divar's model list; falls back to text search when unknown." },
      districts: { type: "array", items: { type: "string" }, description: "District ids from divar_suggest, e.g. ['68']." },
      min_price_toman: { type: "number", description: "Price floor in Toman (not Rial). Ads with no price never pass a price filter." },
      max_price_toman: { type: "number", description: "Price ceiling in Toman (not Rial). Ads with no price never pass a price filter." },
      only_photo: { type: "boolean", description: "Only ads with real photos of the item." },
      only_video: { type: "boolean", description: "Only ads with a video (client-side filter on the fetched page)." },
      sort: { type: "string", enum: ["newest", "cheapest", "most_expensive"], description: "Upstream result order. Needs a category: Divar only sorts inside one. Default: Divar relevance." },
      exchange: { type: "string", enum: ["only_exchanges", "exclude_exchanges"], description: "Keep or drop exchange ads. Needs a category with an exchange filter (goods, electronics, cars)." },
      seller_type: {
        type: "string",
        enum: ["personal", "shop", "marketplace", "real-estate-business"],
        description:
          "personal (private) or shop (store; 'marketplace' is the same thing upstream, and on cars it means " +
          "نمایشگاه). Real-estate leaves use personal or real-estate-business instead. A value the leaf does not " +
          "carry is reported in filters_not_applied.",
      },
      min_mileage_km: { type: "number", description: "cars only: minimum mileage in km." },
      max_mileage_km: { type: "number", description: "cars only: maximum mileage in km." },
      condition: { type: "string", enum: ["new", "like-new", "used", "repair-needed"], description: "mobile-phones and mobile-tablet only: new, like-new, used or repair-needed." },
      min_storage_gb: { type: "number", description: "mobile-phones only: minimum storage in GB." },
      max_storage_gb: { type: "number", description: "mobile-phones only: maximum storage in GB." },
      min_ram_gb: { type: "number", description: "mobile-phones only: minimum RAM in GB." },
      max_ram_gb: { type: "number", description: "mobile-phones only: maximum RAM in GB." },
      color: { type: "string", description: "mobile-phones and cars: Persian colour name (e.g. سفید, مشکی). Resolved against the site's colour list; an unknown value is disclosed, never sent." },
      sim_slots: { type: "string", enum: ["1", "2", "3+"], description: "mobile-phones only: SIM count." },
      installment: { type: "boolean", description: `Cars and phones (${leavesTaking("has_installment_sale")}): installment sale (نقد و اقساط).` },
      originality: { type: "string", description: "mobile-phones only: brand originality - 'اصل'/'original' or 'غیر اصل'/'fake'." },
      min_size_sqm: { type: "number", description: `Home and property leaves (${leavesTaking("size")}): minimum area in sqm.` },
      max_size_sqm: { type: "number", description: `Home and property leaves (${leavesTaking("size")}): maximum area in sqm.` },
      rooms: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("rooms")}): room-count words in Persian, e.g. ["دو","سه"].` },
      min_credit_toman: { type: "number", description: `Rent leaves (${leavesTaking("credit")}): minimum deposit (rahn) in Toman.` },
      max_credit_toman: { type: "number", description: `Rent leaves (${leavesTaking("credit")}): maximum deposit (rahn) in Toman.` },
      min_rent_toman: { type: "number", description: `Rent leaves (${leavesTaking("rent")}): minimum monthly rent in Toman.` },
      max_rent_toman: { type: "number", description: `Rent leaves (${leavesTaking("rent")}): maximum monthly rent in Toman.` },
      min_price_per_sqm_toman: { type: "number", description: `Sale leaves (${leavesTaking("price_per_square")}): minimum price per square metre in Toman (قیمت هر متر).` },
      max_price_per_sqm_toman: { type: "number", description: `Sale leaves (${leavesTaking("price_per_square")}): maximum price per square metre in Toman (قیمت هر متر).` },
      deed_type: { type: "array", items: { type: "string" }, description: "apartment-sell and house-villa-sell: deed type - 'تک‌برگ'/'single_page', 'منگوله‌دار'/'multi_page', 'قول‌نامه‌ای'/'written_agreement', 'سایر'/'other'." },
      parking: { type: "boolean", description: `Leaves (${leavesTaking("parking")}): must have parking.` },
      elevator: { type: "boolean", description: `Leaves (${leavesTaking("elevator")}): must have elevator.` },
      warehouse: { type: "boolean", description: `Leaves (${leavesTaking("warehouse")}): must have storage.` },
      balcony: { type: "boolean", description: `Leaves (${leavesTaking("balcony")}): must have balcony.` },
      min_building_age_years: { type: "number", description: `Leaves (${leavesTaking("building-age")}): building age in years, minimum (سن بنا).` },
      max_building_age_years: { type: "number", description: `Leaves (${leavesTaking("building-age")}): building age in years, maximum.` },
      min_floor: { type: "number", description: `Leaves (${leavesTaking("floor")}): the unit's floor, minimum (negative = basement).` },
      max_floor: { type: "number", description: `Leaves (${leavesTaking("floor")}): the unit's floor, maximum (negative = basement).` },
      min_building_floors: { type: "number", description: `Leaves (${leavesTaking("floors_count")}): floors in the building, minimum.` },
      max_building_floors: { type: "number", description: `Leaves (${leavesTaking("floors_count")}): floors in the building, maximum.` },
      min_units_per_floor: { type: "number", description: `Leaves (${leavesTaking("unit_per_floor")}): flats per floor, minimum.` },
      max_units_per_floor: { type: "number", description: `Leaves (${leavesTaking("unit_per_floor")}): flats per floor, maximum.` },
      rebuilt: { type: "boolean", description: `Leaves (${leavesTaking("rebuilt")}): only renovated units (بازسازی‌شده).` },
      toilet: { type: "string", description: `Leaves (${leavesTaking("toilet")}): 'ایرانی' / 'فرنگی' / 'ایرانی و فرنگی' (or squat/seat/squat_seat).` },
      building_direction: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("building_direction")}): ['شمالی','جنوبی','شرقی','غربی'] (north/south/east/west).` },
      cooling_system: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("cooling_system")}): any of کولر گازی, کولر آبی, داکت اسپلیت, اسپلیت, فن کوئل.` },
      heating_system: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("heating_system")}): any of بخاری, شوفاژ, فن کوئل, از کف, داکت اسپلیت, اسپلیت, شومینه.` },
      floor_type: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("floor_type")}): any of سرامیک, پارکت چوب, پارکت لمینت, سنگ, کف‌پوش PVC, موکت, موزائیک.` },
      warm_water_provider: { type: "array", items: { type: "string" }, description: `Leaves (${leavesTaking("warm_water_provider")}): any of پکیج, آبگرم‌کن, موتورخانه.` },
      fuel_type: { type: "array", items: { type: "string" }, description: "cars (light): any of بنزین, گازوئیل, برقی, هیبرید, پلاگین هیبرید, دوگانه‌سوز شرکتی, دوگانه‌سوز دستی." },
      body_type: { type: "array", items: { type: "string" }, description: "cars (light): Persian or English body type - سدان, هاچ بک, شاسی بلند, کوپه, وانت, ون, استیشن (sedan/hatchback/suv/coupe/pickup/van/wagon/...)." },
      gearbox: { type: "string", description: "cars (light): 'دنده‌ای' or 'اتوماتیک' (manual/automatic)." },
      chassis_status: { type: "string", description: "cars (light): e.g. 'هر دو سالم و پلمب', 'جلو رنگ‌شده', 'هردو ضربه‌خورده' (see the options error for the full list)." },
      motor_status: { type: "string", description: "cars (light): 'سالم', 'نیاز به تعمیر' or 'تعویض شده' (healthy/needs-repair/replaced)." },
      body_status: { type: "array", items: { type: "string" }, description: "cars (light): any of سالم و بی‌خط و خش, خط و خش جزیی, تمام‌رنگ, تصادفی, اوراقی ..." },
      brand_model_manufacturer_origin: { type: "array", items: { type: "string" }, description: "cars (light): ['داخلی'] or ['وارداتی'] or ['مونتاژ'] (domestic/foreign/assembly)." },
      min_insurance_months: { type: "number", description: "cars (light): third-party insurance months left, minimum." },
      max_insurance_months: { type: "number", description: "cars (light): third-party insurance months left, maximum." },
      min_model_year: { type: "number", description: "cars (light): model/production year, minimum (e.g. 1402, Persian calendar)." },
      max_model_year: { type: "number", description: "cars (light): model/production year, maximum (e.g. 1403)." },
      limit: { type: "number", description: "How many cards (default 10, max 30)." },
      page: { type: "number", description: "1-based page (24 ads each, 1..50; higher is clamped and disclosed). Page 2+ walks the earlier pages internally because Divar needs the previous page's continuation data - so deeper pages cost extra requests." },
      pages: {
        type: "number",
        description:
          "How many pages of 24 to search through and merge into one answer (default 1, max 5) - use this instead of " +
          "repeating page+1 calls when you want to see more of a search. Divar serves page N only through the " +
          "continuation data of pages 1..N-1, so this walks them (at most 5 new upstream fetches per call; pages " +
          "already fetched are cached and free) and returns the union, deduplicated by token. Mutually exclusive with " +
          "'page' above 1.",
      },
    },
  },
  run: async (args) => {
    const limit = clampLimit(args.limit);
    // The caller's own number, kept before the clamp: page_note has to report
    // what THEY asked for, not the ceiling this server quietly settled on.
    const pageAsked = Math.max(1, Math.floor(num(args.page, 1)) || 1);
    const page = clampPage(args.page);
    // Deep-window mode: `pages` picks how many pages of the list to scan and
    // merge. Above SEARCH_PAGE_WALK_MAX it is clamped, not refused - the walk
    // budget is the real limit and the response says what actually happened.
    const mergePages = Math.min(Math.max(Math.floor(num(args.pages, 1)) || 1, 1), SEARCH_PAGE_WALK_MAX);
    if (mergePages > 1 && page > 1) {
      throw new UpstreamError(
        'Use either "pages" (scan pages 1..N and merge them) or "page" (one specific page), not both - ' +
          'passing both would give results from two different windows with no way to tell which is which.',
        "usage"
      );
    }
    // Resolve the category against the full vendored tree BEFORE anything else.
    // An unrecognized slug does not error upstream - it returns zero rows - so a
    // typo would otherwise be reported as "no ads matched", blaming the market
    // for the caller's spelling. `leaf` is the slug that goes on the wire, with
    // the cars -> light alias already applied so the filter allow-list, the
    // seller routing and the brand-model routing all agree on one category.
    const catRes = resolveCategory(args.category);
    const leaf = catRes.slug ? (CATEGORY_ALIASES[catRes.slug] ?? catRes.slug) : undefined;
    const minPrice = args.min_price_toman !== undefined ? num(args.min_price_toman, 0) : undefined;
    const maxPrice = args.max_price_toman !== undefined ? num(args.max_price_toman, 0) : undefined;
    // Numbers are accepted on purpose: divar_suggest itself hands neighbourhood
    // ids back as JS numbers (id: 68), and str(68) is "" - the district filter
    // used to vanish between the two tools with no disclosure at all.
    const districts = (Array.isArray(args.districts) ? args.districts : [])
      .map((d) => (typeof d === "number" && Number.isFinite(d) ? String(Math.trunc(d)) : str(d)))
      .filter(Boolean);
    const filters: Record<string, unknown> = {};
    // Inputs that resolved against no option land here and are disclosed below.
    const enumFailed: Record<string, { key: string; asked: string }> = {};
    const rangeFailures: Array<{ param: string; asked: string; key: string }> = [];
    const range = (lo: unknown, hi: unknown) => {
      const o: Record<string, string> = {};
      const a = num(lo, 0);
      const b = num(hi, 0);
      if (a > 0) o.minimum = String(Math.round(a));
      if (b > 0) o.maximum = String(Math.round(b));
      return Object.keys(o).length ? { number_range: o } : null;
    };
    const sizeR = range(args.min_size_sqm, args.max_size_sqm);
    if (sizeR) filters.size = sizeR;
    const creditR = range(args.min_credit_toman, args.max_credit_toman);
    if (creditR) filters.credit = creditR;
    const rentR = range(args.min_rent_toman, args.max_rent_toman);
    if (rentR) filters.rent = rentR;
    if (args.parking === true) filters.parking = { boolean: { value: true } };
    if (args.elevator === true) filters.elevator = { boolean: { value: true } };
    if (args.warehouse === true) filters.warehouse = { boolean: { value: true } };
    if (args.balcony === true) filters.balcony = { boolean: { value: true } };
    const SORT_MAP: Record<string, string> = { newest: "sort_date", cheapest: "cheapest", most_expensive: "most_expensive" };
    const sortRaw = str(args.sort).trim();
    const sortKey = SORT_MAP[sortRaw];
    const sortInvalid = sortRaw.length > 0 && sortKey === undefined;
    if (sortKey) filters.sort = { str: { value: sortKey } };
    const EXCHANGE_MAP: Record<string, string> = {
      only_exchanges: "only-exchanges",
      exclude_exchanges: "exclude-exchanges",
    };
    const exch = str(args.exchange).trim();
    const exchKey = EXCHANGE_MAP[exch];
    const exchangeInvalid = exch.length > 0 && exchKey === undefined;
    if (exchKey) filters.exchange = { str: { value: exchKey } };
    // Both of these live inside a category body, so they are only sent when the
    // request carries that category (see leafAcceptsFilter). Without a category
    // Divar ignores `sort` and rejects `exchange`; a leaf that does not list
    // the key ignores it too. A value outside the documented enum is also not
    // sent, and - like the unsupported cases - is named in the response.
    const sortUnapplied = sortInvalid || (sortKey !== undefined && !leafAcceptsFilter(leaf, "sort"));
    const exchangeUnapplied = exchangeInvalid || (!!exchKey && !leafAcceptsFilter(leaf, "exchange"));
    // Seller filter goes through sellerFilterValue() so only the key/option a
    // leaf actually accepts reaches the wire. A request with no upstream
    // equivalent - a store filter on cars, where Divar's business-type takes
    // `personal` and nothing else - is disclosed below instead of dropped.
    const sellerType = str(args.seller_type).trim();
    let sellerTypeUnsupported = false;
    if (sellerType) {
      const routed = leaf ? sellerFilterValue(leaf, sellerType) : null;
      if (routed) filters[routed.key] = { repeated_string: { value: [routed.value] } };
      else sellerTypeUnsupported = true;
    }
    const usageR = range(args.min_mileage_km, args.max_mileage_km);
    if (usageR) filters.usage = usageR;
    if (args.installment === true) filters.has_installment_sale = { boolean: { value: true } };

    // --- the building facts (apartment-rent) and car facts (light) --------
    // Every key below was verified value-level against the live endpoint
    // (config.ts, 2026-10-04). Ranges and booleans are shaped directly; enums
    // go through applyEnum so the caller's text becomes the site's own key -
    // and a word that matches no option is disclosed, never sent as a 400.
    const applyEnum = (param: string, key: string, multi: boolean): void => {
      const rawAsked = args[param];
      const members = Array.isArray(rawAsked)
        ? multi
          ? rawAsked
          : []
        : rawAsked === undefined || rawAsked === null || rawAsked === ""
          ? []
          : [rawAsked];
      if (!members.length) return;
      const asked: string[] = [];
      for (const m of members) {
        const s =
          typeof m === "number" && Number.isFinite(m)
            ? String(m)
            : typeof m === "string"
              ? m.trim()
              : "";
        if (!s) {
          // A null/empty/object member is an invalid value, not a smaller
          // filter: disclose the whole parameter instead of silently dropping
          // that member (all-or-nothing).
          enumFailed[param] = { key, asked: JSON.stringify(rawAsked) };
          return;
        }
        asked.push(s);
      }
      if (!leaf) {
        // No category to resolve against; the disclosure below strips it anyway
        // (per-category filters with no category are never sent).
        filters[key] = multi ? { repeated_string: { value: asked } } : { str: { value: asked[0] } };
        return;
      }
      // A leaf that does not carry the key is disclosed as an unsupported
      // filter; resolving it against another leaf's option list would name the
      // wrong problem (or list options from a category the caller did not ask
      // for).
      if (!leafAcceptsFilter(leaf, key)) return;
      const resolved: string[] = [];
      for (const v of asked) {
        const hit = resolveFilterOption(leaf, key, v);
        if (!hit) {
          enumFailed[param] = { key, asked: asked.join(", ") };
          return; // all-or-nothing: a half-applied multi-filter lies about the list
        }
        resolved.push(hit);
      }
      filters[key] = multi ? { repeated_string: { value: resolved } } : { str: { value: resolved[0] } };
    };

    const pairRange = (loParam: string, hiParam: string, key: string, allowNegative = false): void => {
      const o: Record<string, string> = {};
      const a = args[loParam] !== undefined ? num(args[loParam], NaN) : NaN;
      const b = args[hiParam] !== undefined ? num(args[hiParam], NaN) : NaN;
      if (Number.isFinite(a) && (allowNegative || a > 0)) o.minimum = String(Math.round(a));
      if (Number.isFinite(b) && (allowNegative || b > 0)) o.maximum = String(Math.round(b));
      if (Object.keys(o).length) filters[key] = { number_range: o };
    };
    pairRange("min_building_age_years", "max_building_age_years", "building-age");
    pairRange("min_floor", "max_floor", "floor", true); // negative = basement
    pairRange("min_building_floors", "max_building_floors", "floors_count");
    pairRange("min_units_per_floor", "max_units_per_floor", "unit_per_floor");
    pairRange("min_insurance_months", "max_insurance_months", "third_party_insurance_deadline");
    pairRange("min_model_year", "max_model_year", "production-year");
    pairRange("min_price_per_sqm_toman", "max_price_per_sqm_toman", "price_per_square");
    if (args.rebuilt === true) filters.rebuilt = { boolean: { value: true } };
    applyEnum("toilet", "toilet", false);
    applyEnum("gearbox", "gearbox", false);
    applyEnum("chassis_status", "chassis_status", false);
    applyEnum("motor_status", "motor_status", false);
    applyEnum("building_direction", "building_direction", true);
    applyEnum("cooling_system", "cooling_system", true);
    applyEnum("heating_system", "heating_system", true);
    applyEnum("floor_type", "floor_type", true);
    applyEnum("warm_water_provider", "warm_water_provider", true);
    applyEnum("fuel_type", "fuel_type", true);
    applyEnum("body_status", "body_status", true);
    applyEnum("brand_model_manufacturer_origin", "brand_model_manufacturer_origin", true);
    applyEnum("body_type", "car_body_type", true);
    applyEnum("deed_type", "deed_type", true);
    applyEnum("originality", "originality", false);
    applyEnum("rooms", "rooms", true);

    // Condition is a repeated_string on the wire, unlike the single-value str
    // enums applyEnum shapes; resolve its label the same way so Persian "نو"
    // works and an unknown value is disclosed instead of silently dropped.
    const cond = str(args.condition).trim();
    if (cond && leaf && leafAcceptsFilter(leaf, "status")) {
      const hit = resolveFilterOption(leaf, "status", cond);
      if (hit) filters.status = { repeated_string: { value: [hit] } };
      else enumFailed.condition = { key: "status", asked: cond };
    }

    // Storage/RAM are enum lists upstream, not free numbers: sending "1024GB"
    // or "13GB" (values Divar does not offer) is HTTP 400 for the whole search.
    // Pick from the vendored options instead, and disclose a range that matches
    // none of them.
    const optionGb = (v: string): number | null => {
      const m = /^(\d+(?:\.\d+)?)(MB|GB|TB)$/i.exec(v.trim());
      if (!m) return null;
      const n = Number(m[1]);
      if (!Number.isFinite(n)) return null;
      const unit = m[2].toUpperCase();
      return unit === "TB" ? n * 1024 : unit === "MB" ? n / 1024 : n;
    };
    const applyStorageRange = (loParam: string, hiParam: string, key: string): void => {
      const a = args[loParam] !== undefined ? num(args[loParam], NaN) : NaN;
      const b = args[hiParam] !== undefined ? num(args[hiParam], NaN) : NaN;
      const hasLo = Number.isFinite(a) && a > 0;
      const hasHi = Number.isFinite(b) && b > 0;
      if (!hasLo && !hasHi) return;
      if (!leaf || !leafAcceptsFilter(leaf, key)) return; // the disclosure loop names the input
      const opts = filterFieldSpec(leaf, key)?.options ?? [];
      const picked = opts
        .filter(([optKey]) => {
          const gb = optionGb(optKey);
          if (gb === null) return false;
          if (hasLo && gb < a) return false;
          if (hasHi && gb > b) return false;
          return true;
        })
        .map(([optKey]) => optKey);
      if (!picked.length) {
        const asked = hasLo && hasHi ? `${a}-${b} GB` : hasLo ? `>= ${a} GB` : `<= ${b} GB`;
        // Both bounds the caller gave are part of the refusal (the old path
        // only named one and let the other vanish).
        if (args[loParam] !== undefined) rangeFailures.push({ param: loParam, asked, key });
        if (args[hiParam] !== undefined) rangeFailures.push({ param: hiParam, asked, key });
        return;
      }
      if (opts.length > 0 && picked.length === opts.length) return; // no effective bound
      filters[key] = { repeated_string: { value: picked } };
    };
    applyStorageRange("min_storage_gb", "max_storage_gb", "internal_storage");
    applyStorageRange("min_ram_gb", "max_ram_gb", "ram_memory");

    // SIM count: resolve against the vendored options; "3+" and "3" both mean
    // the site's "+3" option. Anything else is disclosed instead of vanishing.
    const sim = str(args.sim_slots).trim();
    if (sim && leaf && leafAcceptsFilter(leaf, "sim_card_slot")) {
      const normalized = sim === "3+" || sim === "3" ? "+3" : sim;
      const hit = resolveFilterOption(leaf, "sim_card_slot", normalized);
      if (hit) filters.sim_card_slot = { repeated_string: { value: [hit] } };
      else enumFailed.sim_slots = { key: "sim_card_slot", asked: sim };
    }

    // Colour: phones use base_color and cars use color - both are validated
    // against the vendored option list now (an unknown colour used to be sent
    // raw on phones and came back as a 400 for the whole search).
    if (str(args.color)) {
      if (leaf === "mobile-phones") applyEnum("color", "base_color", true);
      else if (leaf) applyEnum("color", "color", true);
      else filters.color = { repeated_string: { value: [str(args.color)] } };
    }
    // brand_model: resolve agent text to the exact Kenar enum slug for the
    // leaf category (cars -> light). Unknown text resolves to null and the
    // plain query still searches - never send a guessed slug upstream. Every
    // other way this filter can miss the wire gets a note: a leaf with no
    // model list, a model Divar does not list, or no category at all.
    let brandNote: Record<string, unknown> = {};
    if (str(args.brand_model)) {
      const brandLeaf = leaf === "light" || leaf === "mobile-phones";
      let slug: string | null = null;
      if (brandLeaf) {
        const { resolveBrandModel } = await import("./kenar.js");
        slug = await resolveBrandModel(leaf!, args.brand_model);
        if (slug) filters.brand_model = { repeated_string: { value: [slug] } };
      }
      const brandSent = "brand_model" in filters && leafAcceptsFilter(leaf, "brand_model");
      if (!brandSent) {
        brandNote = {
          brand_model_note:
            !leaf && !catRes.unknown
              ? `brand_model needs a category: Divar keeps per-model lists inside 'light' (cars) and 'mobile-phones', so a model filter with no category body is dropped. Pass one of those as 'category' - the search below ran without it.`
              : catRes.unknown
                ? catRes.ambiguous
                  ? `category "${catRes.unknown}" is ambiguous (${catRes.ambiguous.join(", ")}), so brand_model could not be resolved - pass 'light' (cars) or 'mobile-phones', or drop brand_model.`
                  : `category "${catRes.unknown}" is not a Divar category, so brand_model could not be resolved - pass 'light' (cars) or 'mobile-phones', or drop brand_model.`
                : !brandLeaf
                  ? `Only 'light' (cars) and 'mobile-phones' carry a model list, so brand_model was NOT applied to '${leaf}' - the search below spans every model in that category. Pass category 'light' or 'mobile-phones', or drop brand_model.`
                  : `"${str(args.brand_model)}" did not match Divar's model list, so no model filter was sent - the search ran as plain text. Try the full model name ('Audi Q4', 'Galaxy S24'), or drop brand_model.`,
        };
      }
    }
    const cityRes = resolveCities(args.city, args.cities);
    // An unknown city must never quietly become Tehran results. If NOTHING
    // resolved, that is a usage error; if some city resolved, the search
    // proceeds on the good ids and the response discloses the dropped ones.
    if (cityRes.ids.length === 0 && cityRes.unknown.length > 0) throw unknownCityError(cityRes.unknown);
    const defaulted = cityRes.ids.length === 0 && cityRes.unknown.length === 0;
    const cityFields = () =>
      defaulted
        ? { city_ids_used: [CITIES.tehran], city_defaulted: "no city given - defaulted to tehran (id 1)" }
        : cityDisclosure(cityRes, false);
    const opts = {
      query: faFold(args.query) || undefined,
      city: cityRes.ids[0],
      cities: cityRes.ids,
      category: leaf,
      districts: districts.length ? districts : undefined,
      minPrice: minPrice !== undefined && minPrice > 0 ? Math.round(minPrice) : undefined,
      maxPrice: maxPrice !== undefined && maxPrice > 0 ? Math.round(maxPrice) : undefined,
      onlyPhoto: args.only_photo === true,
      filters: Object.keys(filters).length ? filters : undefined,
    };
    // A category that resolved to nothing cannot carry a search alone - with no
    // query and no districts project.searchRaw refuses, but its generic message
    // hides the real mistake (the slug). Name it here, the way unknownCityError
    // names a bad city, so the refusal points at what to fix.
    if (catRes.unknown && !opts.query && !opts.category && !opts.districts) {
      throw new UpstreamError(
        catRes.ambiguous
          ? `category "${catRes.unknown}" is ambiguous in Divar - it names ${catRes.ambiguous.length} leaves ` +
            `(${catRes.ambiguous.join(", ")}), and with no "query" or "districts" there is nothing left to search. ` +
            "Nothing was searched. Pass one of those slugs, or call divar_suggest."
          : `category "${catRes.unknown}" is not a Divar category (it has ${CATEGORY_COUNT}), and with no "query" or "districts" ` +
            "there is nothing left to search. Nothing was searched. Call divar_suggest to get a real slug.",
        "usage"
      );
    }
    let raw = await searchRaw(opts, 1);
    // Divar only honours a page number when the PREVIOUS response's
    // pagination.data rides along (last_post_date/search_uid/viewed_tokens);
    // a bare page number silently re-serves page 1. So page N is fulfilled by
    // walking 1..N and keeping the last response. Every step is cached, so a
    // repeat of the same page costs nothing - and the walk only spends
    // SEARCH_PAGE_WALK_MAX live fetches per call, passing over cached pages for
    // free. One call can therefore not turn a page-50 request into 49 upstream
    // requests and ~40s of pacing; calling again resumes where it stopped.
    let liveWalk = 0;
    let reached = 1;
    let capped = false;
    for (let p = 2; p <= page; p++) {
      if (raw?.pagination?.has_next_page !== true) break; // ran out of pages
      const next = { ...opts, paginationData: raw?.pagination?.data };
      if (!(await isCached(searchKey(next, p)))) {
        if (liveWalk >= SEARCH_PAGE_WALK_MAX) {
          capped = true;
          break;
        }
        liveWalk++;
      }
      raw = await searchRaw(next, p);
      reached = p;
    }
    // Two different reasons a requested page is not the page returned, and both
    // have to be visible: the walk hit its per-call budget, or the search does
    // not have that page at all.
    const returnedPage = reached < page ? reached : page;
    const clampedPage = pageAsked !== page;
    const pageNote =
      returnedPage === page && !clampedPage
        ? {}
        : {
            page_requested: pageAsked,
            page_returned: returnedPage,
            page_note:
              (clampedPage
                ? `page ${pageAsked} is past the maximum of ${page}, so only page ${page} was walked. `
                : "") +
              (returnedPage === page
                ? ""
                : capped
                  ? `Divar serves page ${page} only through the continuation data of every page before it, ` +
                    `so ${returnedPage} page(s) were walked in this call. The pages already fetched are cached for ` +
                    "10 minutes - call again to continue the walk, or narrow with city/category/price/photo filters."
                  : `This search has no page ${page}: Divar returned no continuation beyond page ${returnedPage}.`),
          };
    const cardFilters = {
      minPrice: minPrice !== undefined && minPrice > 0 ? minPrice : undefined,
      maxPrice: maxPrice !== undefined && maxPrice > 0 ? maxPrice : undefined,
      onlyPhoto: args.only_photo === true,
      onlyVideo: args.only_video === true,
    };
    let items = filterCards(raw, cardFilters);
    // `pages` mode: keep walking the list and merge what comes back, using the
    // same bounded-walk rule as `page` (the live budget is shared, so a merge can
    // never turn one tool call into a burst against Divar).
    const pagesMerged = { count: 1, capped: false };
    let lastRaw = raw;
    if (mergePages > 1) {
      let cursor = raw;
      const merged = [...items];
      const seenTokens = new Set(merged.map((c) => c.token));
      for (let p = 2; p <= mergePages; p++) {
        if (cursor?.pagination?.has_next_page !== true) break;
        const next = { ...opts, paginationData: cursor?.pagination?.data };
        if (!(await isCached(searchKey(next, p)))) {
          if (liveWalk >= SEARCH_PAGE_WALK_MAX) {
            pagesMerged.capped = true;
            break;
          }
          liveWalk++;
        }
        cursor = await searchRaw(next, p);
        lastRaw = cursor;
        pagesMerged.count = p;
        for (const card of filterCards(cursor, cardFilters)) {
          if (seenTokens.has(card.token)) continue;
          seenTokens.add(card.token);
          merged.push(card);
        }
      }
      items = merged;
    }
    // What the merge mode actually did, on every path (empty results included) -
    // "I asked for 5 pages" and "5 pages were merged" are different claims.
    const pagesNote =
      mergePages > 1
        ? {
            pages_requested: mergePages,
            pages_returned: pagesMerged.count,
            ...(pagesMerged.capped
              ? {
                  pages_note:
                    `Divar only serves page N through the continuation data of the pages before it, and one call ` +
                    `fetches at most ${SEARCH_PAGE_WALK_MAX} new pages - ${pagesMerged.count} of the ${mergePages} ` +
                    "requested were merged. Call again to continue: the pages already fetched are cached.",
                }
              : {}),
          }
        : {};
    // ZWNJ fallback: "لپ تاپ" vs "لپ‌تاپ" are different queries upstream.
    // The retry keeps EVERY option - only the query spelling changes - and
    // the response says so (query_retried/query_used). Silently dropping the
    // filters here would hand the user results that break their terms.
    let lastVariant: string | undefined;
    // Only a plain first-page search can be replayed as a spelling variant: a
    // retry always fetches page 1, so doing it for page N or a merged window
    // would hand back page 1 under the requested page's label.
    if (!items.length && args.query && page === 1 && mergePages === 1) {
      const { faSearchVariants } = await import("./normalize.js");
      for (const v of faSearchVariants(args.query).slice(1)) {
        lastVariant = v;
        const retryRaw = await searchRaw({ ...opts, query: v }, 1);
        const retryItems = filterCards(retryRaw, cardFilters);
        if (retryItems.length) {
          raw = retryRaw;
          items = retryItems;
          break;
        }
      }
    }
    // Everything asked for that could not be sent must be visible, never silent -
    // and every one of them shares a SINGLE filters_not_applied map, because two
    // objects that each carry that key would let the second replace the first.
    const categoryNote = catRes.unknown
      ? {
          category_note: catRes.ambiguous
            ? `category "${catRes.unknown}" is ambiguous in Divar - it names ${catRes.ambiguous.length} leaves ` +
              `(${catRes.ambiguous.join(", ")}), so nothing was filtered and these results span ALL categories. ` +
              "Pass one of those slugs to actually filter."
            : `category "${catRes.unknown}" is not a Divar category, so nothing was filtered and these results span ` +
              `ALL categories. Divar has ${CATEGORY_COUNT} - call divar_suggest with the wording to get a real slug.`,
        }
      : {};
    // sort/exchange/seller_type carry their own notes above; this loop covers
    // the REST of the inputs - every category-specific key the active leaf
    // refuses (project.ts strips it at build time), named with the input the
    // caller actually used, not the upstream key.
    // Read from the INPUTS, not from `filters`: a param that never made it
    // into `filters` (wrong leaf, unresolvable enum, no category) is exactly
    // the case this loop exists for. sort/exchange/seller_type/brand_model
    // carry their own notes and are not in this table.
    const unsupported: Record<string, unknown> = {};
    for (const param of new Set(Object.values(FILTER_PARAM_NAMES).flat())) {
      if (param === "brand_model") continue;
      const value = args[param];
      if (value === undefined || value === null || value === false) continue;
      if (Array.isArray(value) && !value.length) continue;
      // A param is fine when ANY of its upstream keys fits the leaf (`color`
      // is base_color on phones and color on cars).
      if (upstreamKeysFor(param).some((up) => leafAcceptsFilter(leaf, up))) continue;
      unsupported[param] = value;
    }
    // An enum whose text matched no option is a different failure from a leaf
    // that does not carry the key: it goes in filters_not_applied too, but
    // with options_note (what WOULD work) instead of a "category lacks key"
    // filters_note that would contradict the leaf's own allow-list.
    const dropped: Record<string, unknown> = { ...unsupported };
    for (const [param] of Object.entries(enumFailed)) dropped[param] = args[param];
    for (const f of rangeFailures) dropped[f.param] = args[f.param];
    const rangeNote: Record<string, unknown> =
      rangeFailures.length > 0
        ? {
            range_note:
              rangeFailures
                .map((f) => {
                  const opts = (filterFieldSpec(leaf, f.key)?.options ?? []).map(([k]) => k);
                  return `${f.param} (${f.asked}) matched none of the sizes ${leaf ? `for '${leaf}'` : ""}` +
                    (opts.length ? ` - available: ${opts.join(", ")}` : "");
                })
                .join(". ") +
              ". Nothing was filtered by it - resend with a bound in GB that includes at least one of those sizes.",
          }
        : {};
    const optionsNote: Record<string, unknown> =
      Object.keys(enumFailed).length > 0
        ? {
            options_note:
              Object.entries(enumFailed)
                .map(([param, info]) => {
                  const opts = filterOptionList(leaf, info.key);
                  return (
                    `'${param}': '${info.asked}' is not one of the options ${leaf ? `for '${leaf}'` : ""}` +
                    (opts.length ? ` - ${opts.join(", ")}` : "")
                  );
                })
                .join(" ") + " Nothing was filtered by it - resend with one of those values.",
          }
        : {};
    const droppedNote: Record<string, unknown> = (() => {
      const params = Object.keys(unsupported);
      if (!params.length) return {};
      const upstreams = [...new Set(params.flatMap((p) => upstreamKeysFor(p)))];
      const leaves = [
        ...new Set(
          upstreams.flatMap((k) =>
            Object.entries(CATEGORY_FILTERS)
              .filter(([, keys]) => keys.includes(k))
              .map(([slug]) => slug)
          )
        ),
      ];
      const shown = leaves.slice(0, 6);
      const rest = leaves.length - shown.length;
      return {
        filters_note:
          `${params.map((p) => `'${p}'`).join(", ")} ${params.length > 1 ? "were" : "was"} asked for but not sent: ` +
          (catRes.unknown
            ? catRes.ambiguous
              ? `the category given ("${catRes.unknown}") is ambiguous (${catRes.ambiguous.join(", ")}), so per-category filters had nowhere to go. `
              : `the category given ("${catRes.unknown}") is not a Divar category, so per-category filters had nowhere to go. `
            : leaf
              ? `the '${leaf}' category does not carry ${upstreams.map((k) => `'${k}'`).join("/")}. `
              : "no category was given, and these keys only exist inside one. ") +
          (leaves.length
            ? `${params.length > 1 ? "They work" : "It works"} on: ${shown.join(", ")}${rest > 0 ? ` and ${rest} more` : ""} - pass one of those as 'category', or drop ${
                params.length > 1 ? "them" : "it"
              }. `
            : "") +
          "Divar would have dropped the key without a word; this says so instead.",
      };
    })();
    if (Object.keys(brandNote).length && args.brand_model !== undefined) dropped.brand_model = args.brand_model;
    const notApplied = {
      ...(catRes.unknown ? { category: catRes.unknown } : {}),
      ...(sellerTypeUnsupported ? { seller_type: sellerType } : {}),
      ...(sortUnapplied ? { sort: str(args.sort) } : {}),
      ...(exchangeUnapplied ? { exchange: exch } : {}),
      ...dropped,
    };
    const failedFilters = Object.keys(notApplied).length
      ? { filters_not_applied: notApplied, ...droppedNote, ...optionsNote, ...rangeNote }
      : {};
    // A seller filter with no upstream equivalent must be visible too.
    const sellerTypeInvalid =
      sellerType.length > 0 &&
      !["personal", "shop", "marketplace", "real-estate-business"].includes(sellerType);
    // What seller_type values this specific leaf actually offers (for the note).
    const sellerAllowed = (() => {
      if (!leaf) return [];
      if (leafAcceptsFilter(leaf, "goods-business-type")) return ["personal", "shop", "marketplace"];
      if (leafAcceptsFilter(leaf, "business-type")) {
        return [...new Set(
          (filterFieldSpec(leaf, "business-type")?.options ?? [])
            .map(([k]) => k)
            .map((k) => (k === "car-business" ? "shop" : k))
        )];
      }
      return [];
    })();
    const sellerTypeNote = sellerTypeUnsupported
      ? {
          seller_type_note: sellerTypeInvalid
            ? `seller_type "${sellerType}" is not one of personal | shop | marketplace | real-estate-business, ` +
              "so it was NOT applied. Pass one of those values, or drop seller_type."
            : `seller_type "${sellerType}" was NOT applied` +
              (leaf
                ? sellerAllowed.length
                  ? `: the '${leaf}' category carries a seller filter, but not the "${sellerType}" option - it accepts ` +
                    `${sellerAllowed.map((v) => `"${v}"`).join(" or ")}. `
                  : ": the category has no seller filter upstream. "
                : " because no category was given (or the one given was not a Divar category), so the upstream " +
                  "seller key was unknown. ") +
              "The goods categories take \"personal\" or \"shop\", cars take \"personal\" or \"shop\" (=نمایشگاه), " +
              "and real-estate leaves take \"personal\" or \"real-estate-business\". Pass a value this category " +
              "supports, or drop seller_type.",
        }
      : {};
    // Same rule as seller_type: what did not reach the wire is stated, with the
    // one thing the caller can change to make it reach the wire.
    const sortNote = sortUnapplied
      ? {
          sort_note: sortInvalid
            ? `sort "${sortRaw}" is not one of newest | cheapest | most_expensive, so it was NOT applied - ` +
              "these results are in Divar's own order."
            : `sort "${sortRaw}" was NOT applied - these results are in Divar's own order. ` +
              (leaf
                ? `The '${leaf}' category has no price sort upstream, so there is nothing to pass for it.`
                : "Divar only sorts by price once a category is selected, and this search had none. Pass a category " +
                  "slug (divar_suggest returns one for your wording) and the same sort takes effect."),
        }
      : {};
    const exchangeNote = exchangeUnapplied
      ? {
          exchange_note: exchangeInvalid
            ? `exchange "${exch}" is not one of only_exchanges | exclude_exchanges, so it was NOT applied.`
            : `exchange "${exch}" was NOT applied. ` +
              (leaf
                ? `The '${leaf}' category has no exchange filter upstream - real-estate leaves do not, goods, ` +
                  "electronics and cars do."
                : "Divar rejects an exchange filter on a search with no category (HTTP 400 \"invalid filter for " +
                  "ROOT: exchange\"), so it was left off the request. Pass a category slug - goods, electronics " +
                  "and cars carry it."),
        }
      : {};
    const variantTried = lastVariant !== undefined;
    if (!items.length) {
      const extra: Record<string, unknown> = {
        ...cityFields(),
        ...failedFilters,
        ...categoryNote,
        ...sellerTypeNote,
        ...brandNote,
        ...sortNote,
        ...exchangeNote,
        ...pageNote,
        ...pagesNote,
      };
      if (variantTried) {
        extra.query_retried = true;
        extra.query_used = lastVariant;
        extra.note =
          "Empty result: Persian spelling variants were tried with the same filters - all empty. Try a simpler spelling (املای ساده‌تر).";
      }
      return emptyList(
        "No ads matched. Try a simpler word, another city, or drop the price limits.",
        "Call divar_suggest first - it turns vague wording into real search terms.",
        extra
      );
    }
    // Belt to the input validation's suspenders. Divar answers a city id it does
    // not recognize with a NATIONWIDE page, so "are these rows even from the city
    // I asked for?" is the one check that catches that class of failure no matter
    // how the id got in. It costs nothing: every card already carries its own
    // city, straight from the payload.
    const requestedNames = [
      ...new Set(
        (cityRes.ids.length ? cityRes.ids : [CITIES.tehran]).flatMap((id) =>
          // A province scope expects its own cities back - comparing against
          // the province's NAME would flag every honest answer as "wider area".
          isProvinceId(id) ? citiesInProvince(id) : cityName(id) ? [cityName(id) as string] : []
        )
      ),
    ];
    const returnedCities = [...new Set(items.map((i) => i.city).filter(Boolean) as string[])];
    const cityApplied =
      requestedNames.length === 0 || returnedCities.length === 0 || returnedCities.some((c) => requestedNames.includes(c));
    const cityAppliedNote = cityApplied
      ? {}
      : {
          city_applied: false,
          city_applied_note:
            `The requested city (${requestedNames.join(", ")}) is not among the cities these ads came from ` +
            `(${returnedCities.slice(0, 5).join(", ")}) - Divar answered with a wider area instead of refusing. ` +
            "Verify on divar.ir before treating the location as filtered.",
        };
    // Last page actually fetched on this call: in merge mode that is the cursor
    // the walk stopped on, and on every other path it is `raw` (which the ZWNJ
    // variant retry below may have replaced). `has_next_page` is read from here -
    // guessing it from the requested count claimed "more pages exist" for
    // searches that had already ended.
    const lastPageRaw = mergePages > 1 ? lastRaw : raw;
    const hasNext = lastPageRaw?.pagination?.has_next_page === true;
    const notes: string[] = [];
    if (hasNext) {
      notes.push(
        mergePages > 1
          ? `More pages exist - raise "pages" above ${pagesMerged.count}, or pass page ${pagesMerged.count + 1}.`
          : "More pages exist - call again with page+1."
      );
    }
    if (variantTried) {
      notes.push(
        `Results use the relaxed spelling '${lastVariant}' - the original spelling returned nothing. All other filters still applied.`
      );
    }
    return withAttribution({
      ...cityFields(),
      items: items.slice(0, limit),
      returned: Math.min(items.length, limit),
      // How many distinct ads this answer was chosen from - with `pages` above 1
      // that is the whole merged window, not one page of 24.
      candidates: items.length,
      page: returnedPage,
      has_next_page: hasNext,
      ...pagesNote,
      note: notes.length ? notes.join(" ") : undefined,
      ...(variantTried ? { query_retried: true, query_used: lastVariant } : {}),
      ...failedFilters,
      ...categoryNote,
      ...sellerTypeNote,
      ...brandNote,
      ...sortNote,
      ...exchangeNote,
      ...cityAppliedNote,
      ...pageNote,
      // Placeholder prices are labelled on the card, never hidden: the cheapest
      // page of a car or phone search is usually entirely "۱,۰۰۰ تومان" ads that
      // dealers list to invite نقد و اقساط, and a caller looking at tiny numbers
      // needs to know that is what they are.
      ...placeholderPageNote(items),
      // A rent list mixes two products in one column of numbers; the ones priced
      // as a room are counted here as well as flagged on their own card.
      ...sharedHousingPageNote(items),
    });
  },
};

const detailsTool: ToolDef = {
  name: "ad_details",
  title: "Get one ad's details",
  description:
    "Everything about one ad: price, description, specs, photos, tags and map location, plus the facts that decide " +
    "whether it is still worth chasing - expires_at (when Divar takes it down), chat_enabled (can the seller be " +
    "messaged at all) and seller_type (private seller or store, with business_token for a store). " +
    "The full lane also mines caption_specs from the free-text caption. " +
    "Give it the token from search results (or the letters after divar.ir/v/). " +
    "Never returns phone numbers - those need the seller's own login on divar.ir. " +
    "For several ads at once use get_ads_batch, and to judge one ad's price against the market use market_price.",
  inputSchema: {
    type: "object",
    properties: {
      token: { type: "string", description: "Ad token, e.g. 'gaqahlP2'." },
      detail: { type: "string", enum: ["compact", "full"], description: "compact = decision facts only: price (and deposit for a rental, with deposit_is_placeholder when that number is fake), city, expires_at, who is selling (seller_type, business_token, has_chat) and url (default full)." },
    },
    required: ["token"],
  },
  run: async (args) => {
    const token = str(args.token).trim();
    const raw = await detailsRaw(token);
    const d = detailsOf(raw, token);
    if (!d.title) {
      throw new UpstreamError(
        `Ad '${token}' came back empty - it is probably sold or removed. Search again for a live one.`,
        "http"
      );
    }
    // detail=compact: just the decision facts. Agents scanning many ads
    // rarely need the full description, photo list and tags.
    if (str(args.detail) === "compact") {
      return withAttribution({
        detail: "compact",
        token: d.token, title: d.title, price_toman: d.price_toman, negotiable: d.negotiable,
        city: d.city, district: d.district, url: d.url, contact: NO_CONTACT_MSG,
        // A placeholder price belongs in the compact set too: it is the one
        // number a caller might act on, and it is not an asking price.
        ...(d.price_is_placeholder
          ? {
              price_is_placeholder: true,
              price_placeholder_kind: d.price_placeholder_kind,
              price_note: d.price_note,
              ...(d.price_reading ? { price_reading: d.price_reading } : {}),
            }
          : {}),
        // Expiry belongs in the compact set: an ad that comes down in two days is
        // a different decision from one that runs another month, and it costs no
        // extra request to say so.
        expires_at: d.expires_at,
        // For a rental the deposit is the number that decides whether it is
        // affordable, so the compact card carries it whenever there is one - and
        // its own honesty flag, because that line can be a placeholder in its own
        // right (the rent and the deposit arrive as two independent fields).
        ...(d.deposit_toman !== null
          ? {
              deposit_toman: d.deposit_toman,
              ...(d.deposit_is_placeholder ? { deposit_is_placeholder: true, deposit_note: d.deposit_note } : {}),
            }
          : {}),
        // Who is selling, and whether they can be messaged at all: for a rental
        // these decide the call as much as the price does, and both ride the
        // payload this lane already fetched.
        has_chat: d.has_chat,
        seller_type: d.seller_type,
        business_token: d.business_token,
        // A room share is not a flat; the title says so or nothing does.
        ...(d.shared_housing ? { shared_housing: true, shared_housing_note: d.shared_housing_note } : {}),
        note: "Compact card. Call ad_details with detail=full for description, photos, specs and tags.",
      });
    }
    return withAttribution({ ...d, detail: "full", contact: NO_CONTACT_MSG });
  },
};

const batchTool: ToolDef = {
  name: "get_ads_batch",
  title: "Fetch several ads at once",
  description:
    "Cards for up to 10 ad tokens in one call - build a shortlist from search, " +
    "then hand 2-5 of them to compare_ads. Each card carries what decides whether an ad is still " +
    "chaseable: expires_at, chat_enabled and seller_type (with business_token when the seller is a " +
    "business, since that ref - not the label - is what proves it), plus a rental's deposit_toman and " +
    "shared_housing when the title says it is a room share. Sold/dead tokens are reported, not dropped.",
  inputSchema: {
    type: "object",
    properties: {
      tokens: { type: "array", items: { type: "string" }, description: "Up to 10 ad tokens." },
    },
    required: ["tokens"],
  },
  run: async (args) => {
    const tokens = [...new Set((Array.isArray(args.tokens) ? args.tokens : []).map((t) => str(t)).filter(Boolean))].slice(0, 10);
    if (!tokens.length) throw new UpstreamError('Give me "tokens" - an array of up to 10 ad tokens from search.', "usage");
    const items: unknown[] = [];
    const invalid: string[] = [];
    const missing: string[] = [];
    const failed: Array<{ token: string; err: unknown }> = [];
    for (const t of tokens) {
      try {
        const raw = await detailsRaw(t);
        const d = detailsOf(raw, t);
        // An ad that resolves to no title is gone (ad_details says the same).
        if (!d.title) {
          missing.push(t);
          continue;
        }
        items.push({
          token: t, title: d.title, price_toman: d.price_toman, negotiable: d.negotiable,
          specs: d.specs.slice(0, 12), tags: d.tags.slice(0, 12), city: d.city, district: d.district, url: d.url,
          // Same price honesty as the search rows: a placeholder number is
          // reported with what it is, never passed off as an asking price.
          ...(d.price_is_placeholder
            ? {
                price_is_placeholder: true,
                price_placeholder_kind: d.price_placeholder_kind,
                price_note: d.price_note,
                ...(d.price_reading ? { price_reading: d.price_reading } : {}),
              }
            : {}),
          // The facts ad_details reports and compare_ads already carried: a card
          // is only decision-ready if it says whether the ad can still be
          // messaged, how long it runs, and whether the seller is a business.
          // All three ride the payload this call already fetched.
          expires_at: d.expires_at,
          chat_enabled: d.chat_enabled,
          seller_type: d.seller_type,
          // seller_type is Divar's own `business_type`, so it is not the
          // vocabulary the search filter accepts (a real-estate agency answers
          // "premium-panel", which no filter named); the ref is what makes the
          // business identity checkable instead of a label to guess at.
          business_token: d.business_token,
          // A rental's other half: price_toman is the monthly rent, so the
          // deposit - usually the larger figure, and the one that decides
          // affordability - has to travel beside it, with its own honesty flag
          // (the two lines are independent fields on the wire).
          ...(d.deposit_toman !== null
            ? {
                deposit_toman: d.deposit_toman,
                // Absent unless the deposit line is itself a placeholder: the
                // flag fires on 3 ads out of 358, and a field that is false on
                // every other card is context nobody asked for.
                ...(d.deposit_is_placeholder ? { deposit_is_placeholder: true, deposit_note: d.deposit_note } : {}),
              }
            : {}),
          // A room share is a different product from a flat, and the ad's own
          // title is the only signal there is.
          ...(d.shared_housing ? { shared_housing: true, shared_housing_note: d.shared_housing_note } : {}),
        });
      } catch (err) {
        // A 404 is genuinely gone. Anything else - a throttle, a timeout, a
        // blocked body - is about US, not the ad, and must not be reported as
        // "sold" (that is the difference between a missing token and a
        // partial failure, and the response keeps them apart). A token that is
        // not even token-shaped is a third thing again: the caller's typo,
        // which no amount of retrying will fix - so it never shares the note
        // that tells the caller to retry in a moment.
        if (isBadToken(err)) invalid.push(t);
        else if (err instanceof UpstreamError && err.status === 404) missing.push(t);
        else failed.push({ token: t, err });
      }
    }
    // Every token was junk: the input is the answer, and "retry in a moment"
    // would be a lie. (A real upstream failure still wins - see below.)
    if (!items.length && !missing.length && !failed.length && invalid.length) {
      throw new UpstreamError(
        `None of those ${invalid.length} look like Divar ad tokens (e.g. 'gaqahlP2'): ${invalid.join(", ")}. ` +
          "Copy the token from the search results, or the letters after divar.ir/v/ - the same text will fail again.",
        "usage"
      );
    }
    // Nothing resolved and something actually broke: the failure is the answer.
    if (!items.length && failed.length) throw asUpstreamError(failed[0].err, failed[0].token);
    return withAttribution({
      items,
      returned: items.length,
      ...(invalid.length
        ? {
            invalid_tokens: invalid,
            invalid_note:
              "These do not look like Divar ad tokens, so they were never fetched: copy them from the search " +
              "results, or the letters after divar.ir/v/. Retrying them as-is cannot help.",
          }
        : {}),
      ...(missing.length
        ? { missing_tokens: missing, missing_note: "These tokens resolved to nothing upstream - sold, removed, or mistyped." }
        : {}),
      ...(failed.length
        ? {
            partial_failures: failed.map((f) => `${f.token}: ${errText(f.err)}`),
            partial_note:
              "Some tokens could not be fetched right now (Divar throttling or network). The cards above are valid - " +
              "retry the failed tokens in a moment.",
          }
        : {}),
    });
  },
};

// Percentile/median helpers. Both the side-by-side comparison and market_price
// ask the same question - "where does this number sit in a set?" - and both have
// to answer it with arithmetic the caller can redo by hand.
function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return lo === hi ? sorted[lo] : sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo);
}

const medianOf = (sorted: number[]): number => quantile(sorted, 0.5);
const thousands = (n: number): string => n.toLocaleString("en-US");

// Price scale of ONE uncapped page for the same query - the thing that tells a
// bargain from a broken listing. find_best_value fetches it because a pool that
// already fits the caller's budget cannot judge itself; a hunt that finds
// nothing is exactly when "what does this actually cost?" is the useful answer.
interface MarketScale {
  priced_ads: number;
  min_toman: number;
  median_toman: number;
  max_toman: number;
  // Which reading of the scale page the four numbers above are, and - only when
  // the two readings actually differ - the same page read both ways.
  view_used: "as_fetched" | "honest_asks";
  views?: {
    as_fetched: Pick<MarketScale, "priced_ads" | "min_toman" | "median_toman" | "max_toman">;
    honest_asks: Pick<MarketScale, "priced_ads" | "min_toman" | "median_toman" | "max_toman"> & {
      left_out_ads: number;
    };
  };
}

// Page-level disclosure for a list that mixes whole units with rooms in shared
// homes. The flag rides on every card; this is the count a caller sees even when
// the shared ones are not in the first rows.
function sharedHousingPageNote(cards: AdCard[]): Record<string, unknown> {
  const n = cards.filter((c) => c.shared_housing === true).length;
  if (!n) return {};
  return {
    shared_housing_ads: n,
    // This counts the ads the call SCANNED, which with `pages` above 1 is a wider
    // window than the cards returned (`limit`) - live, a rent search reported 6
    // room shares while the returned 10 cards held none of them, because the walk
    // had scanned 48. The count is about the search, so the note says which set
    // it counted instead of letting "here" mean two different things.
    shared_housing_note:
      `${n} of the ${cards.length} ad(s) this search scanned say in their own title that they are a room in a ` +
      "shared home (همخونه / هماتاقی / اجاره اتاق). Each one carries shared_housing / shared_housing_note, and its " +
      "number is a room's price, not a flat's rent. They are real listings and stay in every list; market_price is " +
      "what keeps them out of a rent median.",
  };
}

// Page-level disclosure for a list that contains placeholder prices. The flag
// rides on every card (price_is_placeholder / price_note); this is the summary an
// agent sees even if it only reads the top of the response.
function placeholderPageNote(cards: AdCard[]): Record<string, unknown> {
  const n = cards.filter((c) => c.price_is_placeholder).length;
  if (!n) return {};
  // Which reading fired, so a caller scanning the page sees the shape of the
  // problem before opening any card (the signals themselves are per-card).
  const kinds = [...new Set(cards.filter((c) => c.price_is_placeholder).map((c) => c.price_placeholder_kind))];
  return {
    placeholder_price_ads: n,
    placeholder_price_kinds: kinds,
    placeholder_price_note:
      `${n} of the ${cards.length} ad(s) this search scanned are priced with a placeholder, not an asking price - ` +
      "see price_is_placeholder / price_note on each card that carries one, and price_reading for the same finding as " +
      "evidence (what fired, how strong it is, and the numbers it was judged against). The count covers everything the call " +
      "scanned - with `pages` above 1 that is wider than the cards returned, which `returned` and `candidates` state. " +
      "They stay in the list because they are real listings (dealers list cars this way to invite نقد و اقساط), " +
      "but their price_toman is not a number to compare or budget with. Whether to read such an ad as a product to chase is " +
      "the caller's call - nothing here was hidden or ranked away.",
  };
}

function marketScaleFields(scale: MarketScale | null): Record<string, unknown> {
  if (!scale) return {};
  return {
    market_scale: scale,
    market_scale_note:
      "market_scale is one page of the same search WITHOUT the price cap, fetched only for scale: it is what this " +
      "query actually costs, and the range this budget is being judged against. Its four numbers are the reading " +
      "named in market_scale.view_used; when the two readings differ, market_scale.views holds the same page both " +
      "ways (as_fetched / honest_asks, with left_out_ads for the one that dropped placeholder prices).",
  };
}
const percentOff = (value: number, base: number): number =>
  base > 0 ? Math.round(((value - base) / base) * 1000) / 10 : 0;

const compareTool: ToolDef = {
  name: "compare_ads",
  title: "Compare 2-5 ads side by side",
  description:
    "Compare 2-5 ads side by side: price spread, specs and what actually differs. " +
    "Identical attributes are dropped - they do not help anyone choose. " +
    "The median reported here is the middle of these few ads only - to place one ad against a real market sample, use market_price.",
  inputSchema: {
    type: "object",
    properties: {
      tokens: { type: "array", items: { type: "string" }, description: "2 to 5 ad tokens." },
    },
    required: ["tokens"],
  },
  run: async (args) => {
    const tokens = [...new Set((Array.isArray(args.tokens) ? args.tokens : []).map((t) => str(t)).filter(Boolean))].slice(0, 5);
    if (tokens.length < 2) throw new UpstreamError('Compare needs 2-5 "tokens". Search first, then pass the tokens here.', "usage");
    const ads = [];
    const invalid: string[] = [];
    const missing: string[] = [];
    const failed: Array<{ token: string; err: unknown }> = [];
    for (const t of tokens) {
      try {
        const raw = await detailsRaw(t);
        const d = detailsOf(raw, t);
        if (!d.title) missing.push(t);
        else ads.push(d);
      } catch (err) {
        // Same three-way split as get_ads_batch: gone (404), the caller's typo
        // (usage), or us (throttle/network).
        if (isBadToken(err)) invalid.push(t);
        else if (err instanceof UpstreamError && err.status === 404) missing.push(t);
        else failed.push({ token: t, err });
      }
    }
    if (ads.length < 2) {
      // Name what actually happened instead of blaming every missing ad on the
      // seller: a throttled token is not a sold ad, and a typo is neither.
      const parts: string[] = [];
      if (missing.length) parts.push(`sold or removed: ${missing.join(", ")}`);
      if (failed.length) parts.push(`could not be fetched right now: ${failed.map((f) => f.token).join(", ")}`);
      if (invalid.length) parts.push(`not Divar ad tokens: ${invalid.join(", ")}`);
      // With nothing but typos to report the advice has to be "re-copy the
      // token", not "retry in a moment", and the kind belongs to the caller.
      const onlyTypos = invalid.length > 0 && !missing.length && !failed.length;
      throw new UpstreamError(
        `Only ${ads.length} of those ${tokens.length} tokens resolved to a live ad - ${parts.join("; ")}. ` +
          (onlyTypos
            ? "Copy the tokens again from the search results - the same text will fail again."
            : "Search again for replacements, or retry in a moment."),
        onlyTypos ? "usage" : "http"
      );
    }
    const placeholderAds = ads.filter((a) => a.price_is_placeholder);
    const honestPrices = ads
      .filter((a) => a.price_toman !== null && !a.price_is_placeholder)
      .map((a) => a.price_toman as number);
    // The median of THIS set, so "the middle one of the ads you handed me" is a
    // number rather than a feeling. It is deliberately not called a market price:
    // two to five ads cannot price a market, and market_price exists for that.
    // One 1,000-Toman placeholder among five ads is enough to drag the middle of
    // the set to nonsense, so the middle is taken over the honest numbers
    // whenever at least two of them are left; otherwise there is nothing to
    // compute honestly anyway and every number in the set is used, with the flag
    // on each placeholder saying why the result is soft.
    const priced = (honestPrices.length >= 2
      ? honestPrices
      : ads.map((a) => a.price_toman).filter((p): p is number => p !== null)
    ).sort((a, b) => a - b);
    // Same rule for naming who is cheapest: with a placeholder in the set, the
    // token next to "cheapest" must be the honestly priced ad, not the one whose
    // number is a "call me".
    const pricedAds = honestPrices.length >= 2 ? ads.filter((a) => !a.price_is_placeholder) : ads;
    const setMedian = priced.length ? Math.round(medianOf(priced)) : null;
    // The other reading of the same few ads: every number as typed. It only rides
    // the answer when it differs - i.e. when a placeholder actually moved it.
    const allPrices = ads
      .map((a) => a.price_toman)
      .filter((p): p is number => p !== null)
      .sort((a, b) => a - b);
    const rawSetMedian = allPrices.length ? Math.round(medianOf(allPrices)) : null;
    const byTitle = new Map<string, Map<string, string[]>>();
    for (const a of ads) {
      for (const s of a.specs) {
        if (!byTitle.has(s.title)) byTitle.set(s.title, new Map());
        const m = byTitle.get(s.title)!;
        if (!m.has(s.value)) m.set(s.value, []);
        m.get(s.value)!.push(a.token);
      }
    }
    const differences = [...byTitle.entries()]
      .filter(([, m]) => m.size > 1)
      .slice(0, 20)
      .map(([title, m]) => ({ title, values: [...m.entries()].map(([value, toks]) => ({ value, tokens: toks })) }));
    return withAttribution({
      ads: ads.map((a) => ({
        token: a.token, title: a.title, price_toman: a.price_toman,
        negotiable: a.negotiable, specs: a.specs, tags: a.tags, city: a.city, district: a.district, url: a.url,
        // Flagged, not hidden: an ad whose price field holds a placeholder still
        // competes on its specs, and the caller is told which number is fake.
        price_is_placeholder: a.price_is_placeholder,
        price_placeholder_kind: a.price_placeholder_kind,
        price_note: a.price_note,
        ...(a.price_reading ? { price_reading: a.price_reading } : {}),
        // Same three facts ad_details reports, and the ref that proves a
        // business identity: seller_type alone is Divar's raw `business_type`.
        expires_at: a.expires_at, chat_enabled: a.chat_enabled, seller_type: a.seller_type,
        business_token: a.business_token,
        // A rental's deposit is half of its price, and this lane is the one used
        // to choose between two of them. The two honesty flags ride only when
        // they fire (see AdCard): a rental's deposit is almost never a fake.
        ...(a.deposit_toman !== null
          ? {
              deposit_toman: a.deposit_toman,
              ...(a.deposit_is_placeholder ? { deposit_is_placeholder: true, deposit_note: a.deposit_note } : {}),
            }
          : {}),
        ...(a.shared_housing ? { shared_housing: true, shared_housing_note: a.shared_housing_note } : {}),
        vs_set_median_percent:
          setMedian !== null && a.price_toman !== null && !a.price_is_placeholder
            ? percentOff(a.price_toman, setMedian)
            : null,
      })),
      price_spread_toman: priced.length >= 2 ? { min: priced[0], max: priced[priced.length - 1] } : null,
      set_median_toman: setMedian,
      ...(rawSetMedian !== null && setMedian !== null && rawSetMedian !== setMedian
        ? {
            set_median_views: {
              as_fetched: rawSetMedian,
              honest_asks: setMedian,
              left_out_ads: placeholderAds.length,
            },
          }
        : {}),
      ...(priced.length >= 2 && setMedian
        ? {
            set_median_note:
              `set_median_toman is the middle of these ${priced.length} ads only - it is not a market price. ` +
              "Call market_price for the median of a real sample in the same category and city.",
            // How much higher the priciest ad of this set is than the cheapest.
            price_spread_percent: percentOff(priced[priced.length - 1], priced[0]),
            cheapest_token: pricedAds.find((a) => a.price_toman === priced[0])?.token ?? null,
            priciest_token: pricedAds.find((a) => a.price_toman === priced[priced.length - 1])?.token ?? null,
          }
        : {}),
      spec_differences: differences,
      ...(placeholderAds.length
        ? {
            placeholder_price_tokens: placeholderAds.map((a) => a.token),
            placeholder_price_note:
              `${placeholderAds.length} of these ad(s) have a placeholder in the price field rather than an asking price ` +
              "(see price_is_placeholder / price_note on each) - the listing is real, the number is not." +
              (honestPrices.length >= 2
                ? ` set_median_toman is the middle of the ${honestPrices.length} honestly priced ad(s), so it is not dragged by them - set_median_views holds both readings, as_fetched (every number as typed) and honest_asks (the one used).`
                : " Too few honestly priced ads were left to drop them, so set_median_toman still includes them."),
          }
        : {}),
      ...(missing.length
        ? { missing_tokens: missing, missing_note: "These tokens resolved to nothing upstream - sold, removed, or mistyped." }
        : {}),
      ...(invalid.length
        ? {
            invalid_tokens: invalid,
            invalid_note:
              "These do not look like Divar ad tokens, so they are not in this comparison - copy them from the " +
              "search results again.",
          }
        : {}),
      ...(failed.length
        ? {
            partial_failures: failed.map((f) => `${f.token}: ${errText(f.err)}`),
            partial_note:
              "Some tokens could not be fetched right now (Divar throttling or network) - the comparison covers the rest.",
          }
        : {}),
    });
  },
};

// Two asking prices this close together are not a decision, so the listing that
// is actually chaseable decides between them instead of a rounding difference.
// The percentage is taken from the market this query has - not from the caller's
// round number: with a 999,999,999-Toman budget the whole phone market fits
// inside one budget-sized band, and letting photos decide there would promote a
// 10,000,000-Toman ad over the 60,000,000-Toman one the money really reaches.
const VALUE_BAND = 0.1;

const bestTool: ToolDef = {
  name: "find_best_value",
  title: "Find the best ad under a budget",
  description:
    'Answer "what is the best X I can buy under Y Toman?". Walks search pages until ' +
    "the budget is exhausted, keeps what fits, then orders them by what the budget actually reaches: the strongest " +
    "honest asking price first. Asks fall into price bands 10% of the market median wide - the market's own scale " +
    "decides those bands, not your round number - and inside one the chaseable listing (photos, chat, a private " +
    "seller) beats a one-photo store ad parked at the cap. " +
    "`cheapest_toman` still names the floor of the same pool (the cheap end stays one field away), and " +
    "`market_scale.view_used` names which reading its scale is. " +
    "One extra page of the same search WITHOUT the price cap is fetched as a scale " +
    "(`market_scale`): it is what separates an asking price from a placeholder (the cheapest pages are full " +
    "of \"۱,۰۰۰ تومان\" ads that mean نقد و اقساط). Those ads are kept and labelled " +
    "(`price_is_placeholder` / `price_note`) rather than hidden, but they rank after honestly priced picks, " +
    "never set `cheapest_toman`, and when no pick carries a real ask `budget_note` says so. " +
    "For cars and homes: compare the specs yourself, prices are negotiable. " +
    "This answers 'what can I buy'; market_price answers 'is this price normal'.",
  inputSchema: {
    type: "object",
    properties: {
      query: { type: "string", description: "What to shop for, e.g. 'pride', 'two-bedroom apartment' (Persian also works)." },
      budget_toman: { type: "number", description: "Maximum price in Toman." },
      city: { type: "string", description: "City name or id. Default tehran. Accepts several via 'cities'." },
      cities: { type: "array", items: { type: "string" }, description: "Up to 5 cities at once, names or ids. Combined with 'city'." },
      category: { type: "string", description: "Category slug to narrow the hunt." },
      limit: { type: "number", description: "How many picks (default 3, max 10)." },
      include_negotiable: { type: "boolean", description: "Also surface 'توافقی' (negotiable) ads. They rank last with price_toman null (default false)." },
    },
    required: ["query", "budget_toman"],
  },
  run: async (args) => {
    const budget = num(args.budget_toman, 0);
    if (budget <= 0) throw new UpstreamError('Give me a "budget_toman" above zero - e.g. 500000000 for 500M Toman.', "usage");
    const q = faFold(args.query);
    if (!q) throw new UpstreamError('Tell me what to hunt for in "query" - e.g. "pride".', "usage");
    const limit = Math.min(Math.max(Math.floor(num(args.limit, 3)) || 3, 1), 10);
    const includeNeg = args.include_negotiable === true;
    const cityRes = resolveCities(args.city, args.cities);
    // Same honesty rule as search_ads: a city nothing resolves is a usage
    // error, never a silent hunt through Tehran.
    if (cityRes.ids.length === 0 && cityRes.unknown.length > 0) throw unknownCityError(cityRes.unknown);
    const cities = cityRes.ids;
    const city = cities[0];
    // Category resolution with the same discipline as search_ads, because this
    // tool used to pass the slug straight through: "cars" (an alias) worked by
    // luck, and a slug that is not a category at all made Divar answer HTTP 400,
    // which surfaced as "Divar rejected the request - rephrase your query" - a
    // lie about a spelling mistake. Unknown and ambiguous inputs are refused
    // here, before any request is made.
    const catRes = resolveCategory(args.category);
    if (catRes.unknown) {
      throw new UpstreamError(
        catRes.ambiguous
          ? `Category "${catRes.unknown}" names ${catRes.ambiguous.length} Divar leaves ` +
            `(${catRes.ambiguous.join(", ")}) - pass one of those slugs to pick a market, or drop the category to hunt ` +
            "across all of them."
          : `"${catRes.unknown}" is not a Divar category, so there is no market to hunt in. Divar has ${CATEGORY_COUNT} - ` +
            "call divar_suggest with the wording to get a real slug.",
        "usage"
      );
    }
    const category = catRes.slug ? (CATEGORY_ALIASES[catRes.slug] ?? catRes.slug) : undefined;
    const pool: ReturnType<typeof filterCards> = [];
    // Page walk: search is calm, so 3 capped pages max; dedupe by token. The
    // uncapped scale page below is a separate, single request.
    // Page 2+ must carry the previous page's pagination.data or upstream
    // repeats page 1 (verified live 2026-09-17: pagination.data carries
    // last_post_date/search_uid/viewed_tokens for the next request).
    let paginationData: unknown;
    for (let page = 1; page <= 3 && pool.length < limit * 4; page++) {
      const raw = await searchRaw({ query: q, city, cities, category, maxPrice: Math.round(budget), paginationData }, page);
      const cards = filterCards(raw, includeNeg ? {} : { maxPrice: budget });
      pool.push(...(includeNeg ? cards.filter((c) => c.price_toman === null || c.price_toman <= budget) : cards));
      paginationData = raw?.pagination?.data;
      if (raw?.pagination?.has_next_page !== true) break;
    }
    const seen = new Set<string>();
    const uniq = pool.filter((c) => (seen.has(c.token) ? false : (seen.add(c.token), true)));
    // The budget-capped pool cannot tell a bargain from a broken listing - every
    // ad in it already fits the cap. Live, a 1,000,000-Toman hunt for a Pride
    // collected three ads priced at 1,000 Toman and called them the best value.
    // So one page of the SAME query without the price cap is fetched purely as a
    // scale: it is what this thing actually costs. It is the only extra request
    // this tool makes, and a failure here never fails the hunt.
    const marketScale = await (async () => {
      try {
        const raw = await searchRaw({ query: q, city, cities, category, paginationData: undefined }, 1);
        const scaleCards = filterCards(raw, {}).filter(
          (c): c is AdCard & { price_toman: number } => c.price_toman !== null && c.price_toman > 0
        );
        // A placeholder on the scale page would drag the very median the cut is
        // measured against, so those numbers are left out when enough real ones
        // remain - otherwise the scale is the page it is, placeholders included.
        const honestScale = scaleCards.filter((c) => !c.price_is_placeholder);
        // The same page read both ways: every number as typed, and with the
        // placeholder prices left out. The cut is still measured against the
        // honest reading when there are enough ads for one, but the other
        // reading travels too, so a caller that wants the raw page has it.
        const scaleStats = (cards: Array<AdCard & { price_toman: number }>) => {
          const prices = cards.map((c) => c.price_toman).sort((a, b) => a - b);
          return {
            priced_ads: prices.length,
            min_toman: prices[0],
            median_toman: Math.round(medianOf(prices)),
            max_toman: prices[prices.length - 1],
          };
        };
        const asFetched = scaleStats(scaleCards);
        // Only a DIFFERENT reading earns a name: a live scale page held no
        // placeholder at all, and "honest_asks" carrying the same six numbers as
        // "as_fetched" would be a cut that changed nothing, dressed as a choice.
        const honest =
          honestScale.length >= 4 && honestScale.length < scaleCards.length ? scaleStats(honestScale) : null;
        const used = honest ?? asFetched;
        if (used.priced_ads < 4) return null;
        return {
          ...used,
          view_used: honest ? ("honest_asks" as const) : ("as_fetched" as const),
          ...(honest
            ? {
                views: {
                  as_fetched: asFetched,
                  honest_asks: { ...honest, left_out_ads: asFetched.priced_ads - honest.priced_ads },
                },
              }
            : {}),
        };
      } catch {
        return null;
      }
    })();
    // Placeholder prices are broken listings, not bargains. The cut is relative -
    // under 5% of the median of the uncapped page when there is one, else of the
    // pool's own median (never a magic number), and only when that median rests
    // on enough ads to mean something.
    const poolPrices = uniq
      .filter((c): c is AdCard & { price_toman: number } => c.price_toman !== null)
      .map((c) => c.price_toman)
      .sort((a, b) => a - b);
    const scaleMedian = marketScale ? marketScale.median_toman : medianOf(poolPrices);
    const scaleIsEnough = marketScale !== null || poolPrices.length >= 8;
    const placeholderFloor = scaleIsEnough && scaleMedian > 0 ? scaleMedian * 0.05 : 0;
    // Placeholders are LABELLED, not removed: the listing is real, only the
    // number is not an asking price. So every ad stays in the answer, and the
    // ones whose price is not real (either by shape or by being far under the
    // market this call measured) carry the flag and its evidence.
    const scaleBasis = marketScale
      ? "the median of the same search without a price cap"
      : "the median of this pool";
    // The sample size travels with the signal: "4% of 48,000,000" means one
    // thing over fifty ads and another over five, and the caller is the one who
    // can weigh that.
    const scaleSample = marketScale ? marketScale.priced_ads : poolPrices.length;
    const judged = uniq.map((c) =>
      placeholderFloor > 0 && c.price_toman !== null && c.price_toman < placeholderFloor
        ? flagFarBelowMarket(c, scaleMedian, scaleBasis, scaleSample)
        : c
    );
    const placeholderCount = judged.filter((c) => c.price_is_placeholder).length;
    // Same city disclosure on both empty and success paths - a dropped city,
    // a defaulted city, or a province scope must never vanish just because the
    // budget pool came back empty.
    const bestCityDefaulted = cityRes.ids.length === 0 && cityRes.unknown.length === 0;
    const cityDisc = cityDisclosure(cityRes, bestCityDefaulted);
    if (!judged.length) {
      return emptyList(
        `Nothing under ${thousands(budget)} Toman. Raise the budget or simplify the query.`,
        marketScale
          ? "The same search without a price cap shows what this query actually costs - raise the budget toward that."
          : "Check search_ads without a price cap to see where prices start.",
        {
          ...cityDisc,
          budget_toman: budget,
          // The empty path still answers in this tool's own shape: a caller that
          // reads `picks` must not have to fall back to `items` because no ad
          // survived the budget.
          picks: [],
          ...marketScaleFields(marketScale),
        }
      );
    }
    // "Best X under Y" is not "the cheapest X that fits". Every ad in a
    // budget-capped pool already fits, so ordering it cheapest-first answers the
    // opposite question - and nothing in the old comparator used the budget at
    // all. Live 2026-09-21: a hunt for a phone with 50,000,000 Toman answered with
    // a 4,900,000-Toman dumb phone plus a 9,800,000-Toman store teaser, while the
    // handsets that budget really reaches sat below them. Honest asks are ordered
    // by how much of the budget they use - what the money actually reaches - and
    // only the cheap end of that same pool moves into cheapest_toman.
    //
    // The score decides inside a price band, never across one. A store ad (`shop` badge) is the shape
    // Divar's instalment teasers take: sorting phones under a 50,000,000-Toman cap
    // the same day returned a wall of one-photo store ads parked at exactly
    // 50,000,000 whose titles read نقد و اقساط / بدون پیشپرداخت, where the number
    // is a down payment rather than a price. Among equally priced ads the private
    // listing with photos and chat comes first. Price alone cannot separate a real
    // 50,000,000-Toman handset from a store teaser parked at that same number - it
    // is simply larger than the 49,650,000 one - so the score decides inside a
    // price band and never across one: within 10% the listing that is actually
    // chaseable wins, and between bands the money still decides.
    const band = Math.max(1, (marketScale ? marketScale.median_toman : budget) * VALUE_BAND);
    const bandOf = (p: number) => Math.ceil(p / band);
    const scoreOf = (c: AdCard) =>
      (c.image_count > 0 ? 1 : 0) + (c.has_chat ? 1 : 0) + (c.has_video ? 1 : 0) - (c.badges.includes("shop") ? 1 : 0);
    const byValue = (a: AdCard & { price_toman: number }, b: AdCard & { price_toman: number }) =>
      bandOf(b.price_toman) - bandOf(a.price_toman) || scoreOf(b) - scoreOf(a) || b.price_toman - a.price_toman;
    // Three tiers, in this order: an honest asking price, a placeholder price
    // (kept and labelled - it is a real listing, possibly instalment-only), and
    // with include_negotiable the توافقی ads that carry no number at all.
    const pricedTier = judged
      .filter((c): c is AdCard & { price_toman: number } => c.price_toman !== null && !c.price_is_placeholder)
      .sort(byValue);
    const placeholderTier = judged
      .filter((c): c is AdCard & { price_toman: number } => c.price_toman !== null && c.price_is_placeholder)
      .sort(byValue);
    const negotiable = includeNeg
      ? judged.filter((c) => c.price_toman === null).sort((a, b) => scoreOf(b) - scoreOf(a))
      : [];
    // How much of the caller's own number a pick uses - the thing the ranking is
    // made of, so the why line names it instead of leaving the order unexplained.
    const budgetShare = (p: number) => Math.round((p / budget) * 1000) / 10;
    const ranked = [...pricedTier, ...placeholderTier, ...negotiable].slice(0, limit).map((card) => ({
      ...card,
      why: [
        card.price_toman !== null
          ? card.price_is_placeholder
            ? `${card.price_toman.toLocaleString("en-US")} Toman is a PLACEHOLDER price, not an ask - بپرس (ask the seller)`
            : `${card.price_toman.toLocaleString("en-US")} Toman`
          : "توافقی - بپرس (negotiable - ask the seller)",
        card.price_toman !== null && !card.price_is_placeholder
          ? `${budgetShare(card.price_toman)}% of this budget`
          : null,
        card.image_count > 0 ? `${card.image_count} photos` : "no photos",
        card.has_chat ? "chat enabled" : null,
        card.has_video ? "has video" : null,
        card.badges.length ? card.badges.join(" | ") : null,
        card.district ?? null,
      ].filter(Boolean),
    }));
    return withAttribution({
      picks: ranked,
      in_budget: judged.length,
      budget_toman: budget,
      // How much of the pool is actually sellable at an asking price. A hunt
      // whose answer contains no honest price at all is a statement about the
      // budget, and it is worth stating as a number.
      honestly_priced_in_budget: pricedTier.length,
      // Only an honest ask can be "the cheapest price here": a placeholder would
      // turn this field into a number nobody is selling at. It is the floor of the
      // tier, not its first card - picks are ordered by what the budget reaches,
      // so the first card is the top of the range.
      cheapest_toman: pricedTier.length ? Math.min(...pricedTier.map((c) => c.price_toman)) : null,
      // The ordering is a claim about the answer, so it is stated rather than
      // implied: a caller who wanted the cheapest honest ask is told where it is.
      ...(pricedTier.length >= 2
        ? {
            picks_note:
              "picks are ordered by what this budget reaches (strongest honest ask first), not cheapest-first: " +
              `cheapest_toman (${thousands(Math.min(...pricedTier.map((c) => c.price_toman)))}) is the floor of the same ` +
              "pool. Prices are bucketed into bands 10% of " +
              `${marketScale ? "the median this call measured" : "the budget"} wide; inside one, photos, chat and ` +
              "a private seller decide, so a one-photo store ad cannot win on a rounding difference.",
          }
        : {}),
      // The picks exist but none of their numbers is an ask: say that in the
      // answer rather than letting a list of placeholder-priced ads read like a
      // shortlist. The market scale, when it was fetched, is the floor to aim at.
      ...(!pricedTier.length && placeholderTier.length
        ? {
            budget_note:
              `Nothing fitting ${thousands(budget)} Toman carries an honest asking price - the ${placeholderTier.length} ad(s) ` +
              `this budget reaches are real listings with placeholder numbers in the price field (بپرس / نقد و اقساط). ` +
              (marketScale
                ? `This query actually costs from ${thousands(marketScale.min_toman)} Toman (median ` +
                  `${thousands(marketScale.median_toman)}) - budget toward that, or call the sellers below.`
                : "Check search_ads without a price cap to see where prices start."),
          }
        : {}),
      ...marketScaleFields(marketScale),
      ...(placeholderCount
        ? {
            placeholder_price_ads: placeholderCount,
            placeholder_price_note:
              `${placeholderCount} ad(s) here are priced with a placeholder rather than an asking price (see ` +
              `price_is_placeholder / price_note on each). They are kept because the listings are real, but they rank ` +
              `after the honestly priced picks and never set cheapest_toman.` +
              (placeholderFloor > 0
                ? ` The cut is relative: anything under 5% of ${scaleBasis} (${thousands(
                    Math.round(placeholderFloor)
                  )} Toman) is flagged.`
                : ""),
          }
        : {}),
      ...(includeNeg ? { negotiable_included: true } : {}),
      ...cityDisc,
      note: "Classifieds prices are negotiable and ads sell fast - open the URL before deciding.",
    });
  },
};

// --- market_price ------------------------------------------------------
//
// "Is this price normal?" Divar answers that with a کارنامه appraisal, and that
// number is a black box nobody outside Divar can audit. This tool answers with
// arithmetic the caller can check: it fetches live comparable ads and reports
// the median of the ones it actually saw, the spread around it, and where the
// ad in question sits. The honest limits travel with the answer - how many ads
// were in the sample, what was thrown out and why, and what the sample does NOT
// control for (a 1399 Pride is not a 1403 Pride).

// Below this many priced comparables a median is arithmetic, not evidence, and
// the response says so instead of dressing it up.
const MARKET_MIN_SAMPLE = 8;

const marketTool: ToolDef = {
  name: "market_price",
  title: "Is this ad cheap or expensive?",
  description:
    'Answer "is this price normal?" against live comparable ads: reports the median, the interquartile range and where one ad ' +
    "sits as a percentile, with a plain verdict (below_median / around_median / above_median). " +
    "Pass a 'token' to price a specific ad - its own category and city seed the comparison, and its title is tried as the " +
    "comparison term first. Or pass 'category' (+ optional query/brand_model/city) to ask about a market instead of an ad. " +
    "This is NOT Divar's کارنامه appraisal - it is the median of the ads this call fetched, so the response always " +
    "states the sample size, the exclusions and what it does not control for: placeholder prices " +
    "(sample_ads_placeholder_prices) and rent-search room shares (sample_ads_shared_housing) - " +
    "a room's price is not a flat's rent. " +
    "sample_views publishes the same pool under every cut it made, sample_view_used names the reading above, and " +
    "left_out_ads counts each cut - which reading to act on is your call. Prices are Toman. " +
    "To shop within a budget use find_best_value; to browse or filter listings use search_ads.",
  inputSchema: {
    type: "object",
    properties: {
      token: { type: "string", description: "Ad token to price, e.g. 'gaqahlP2'. Its category, city and title seed the comparison." },
      category: { type: "string", description: "Category slug to compare within. Required when no token is given." },
      city: { type: "string", description: "City name or id. Defaults to the ad's own city, else tehran." },
      cities: { type: "array", items: { type: "string" }, description: "Up to 5 cities to sample from, names or ids." },
      query: { type: "string", description: "Free-text comparison term, e.g. 'pride 131'. Overrides the ad's own title as the comparison term." },
      brand_model: { type: "string", description: "Cars/phones: exact model to compare against, e.g. 'audi q4'. Resolved against Divar's model list; an unknown model is reported, never guessed." },
      max_sample: { type: "number", description: "Target number of priced comparables to collect (default 48, max 96, across at most 4 pages; the last page can overshoot). More sample = more upstream pages." },
    },
  },
  run: async (args) => {
    const token = str(args.token).trim();
    const maxSample = Math.min(Math.max(Math.floor(num(args.max_sample, 48)) || 48, MARKET_MIN_SAMPLE), 96);

    // The ad being priced, when one was named. Read first so its own category,
    // city and title can seed the comparison.
    let target: {
      token: string; title: string | null; price_toman: number | null; negotiable: boolean;
      city: string | null; district: string | null; url: string | null;
      deposit_toman: number | null;
      // The ad's OWN reading of its price field. INSTRUCTIONS promises every
      // price this server reports carries the flag - the ad under the lens is
      // not an exception, and a verdict on a typed ۱,۰۰۰ is nonsense.
      price_is_placeholder: boolean;
      price_placeholder_kind: string | null;
      price_note: string | null;
      price_reading?: unknown;
    } | null = null;
    let leaf = "";
    let cityText = str(args.city).trim();
    let titleTerm = "";
    if (token) {
      const raw = await detailsRaw(token);
      const d = detailsOf(raw, token);
      if (!d.title) {
        throw new UpstreamError(
          `Ad '${token}' came back empty - it is probably sold or removed, so there is no asking price to compare. ` +
            "Search again for a live ad.",
          "http"
        );
      }
      target = {
        token: d.token, title: d.title, price_toman: d.price_toman, negotiable: d.negotiable,
        city: d.city, district: d.district, url: d.url, deposit_toman: d.deposit_toman,
        price_is_placeholder: d.price_is_placeholder,
        price_placeholder_kind: d.price_placeholder_kind,
        price_note: d.price_note,
        ...(d.price_reading ? { price_reading: d.price_reading } : {}),
      };
      leaf = d.category_path[d.category_path.length - 1] ?? "";
      if (!cityText && d.city) cityText = d.city;
      // A title is how people describe the thing they are selling, so it is the
      // best free comparability term available without asking. Trimmed: long
      // marketing titles match nothing upstream.
      titleTerm = str(d.title).slice(0, 40).trim();
    }

    const catArg = str(args.category);
    if (catArg) {
      const r = resolveCategory(catArg);
      if (!r.slug) {
        throw new UpstreamError(
          `"${catArg}" is not a Divar category, so there is nothing to compare against. Divar has ${CATEGORY_COUNT} - ` +
            "call divar_suggest with the wording to get a real slug.",
          "usage"
        );
      }
      leaf = CATEGORY_ALIASES[r.slug] ?? r.slug;
    }
    if (!leaf) {
      // A token that resolved but carried no breadcrumb leaves the scope
      // unknown. Telling that caller it "needs a token" would be nonsense - it
      // already gave one - so the missing piece is named instead.
      throw new UpstreamError(
        token
          ? "That ad's own category could not be read from its payload (no breadcrumb), so the comparison has no " +
              'scope. Pass a "category" as well - e.g. "apartment-rent" or "mobile-phones" - and it will be priced ' +
              "against that market."
          : 'market_price needs either a "token" (price one ad) or a "category" (price a market) - e.g. category ' +
              '"mobile-phones" in city "tehran".',
        "usage"
      );
    }

    const cityRes = resolveCities(cityText || undefined, args.cities);
    if (cityRes.ids.length === 0 && cityRes.unknown.length > 0) throw unknownCityError(cityRes.unknown);
    const defaulted = cityRes.ids.length === 0 && cityRes.unknown.length === 0;
    const cityFields = () =>
      defaulted
        ? { city_ids_used: [CITIES.tehran], city_defaulted: "no city given - defaulted to tehran (id 1)" }
        : cityDisclosure(cityRes, false);
    const cityLabel = cityRes.ids.map((id) => cityName(id) ?? id).join(", ") || "tehran";

    // Only the two leaves whose model list we actually resolve get a model
    // filter; a model for any other category is named in the response, never
    // silently turned into a text query.
    let filters: Record<string, unknown> | undefined;
    let brandNote: Record<string, unknown> = {};
    const brandArg = str(args.brand_model);
    if (brandArg && (leaf === "light" || leaf === "mobile-phones")) {
      const { resolveBrandModel } = await import("./kenar.js");
      const slug = await resolveBrandModel(leaf, brandArg);
      if (slug) filters = { brand_model: { repeated_string: { value: [slug] } } };
      else {
        brandNote = {
          brand_model_not_applied: brandArg,
          brand_model_note:
            `"${brandArg}" did not match Divar's model list for ${leaf}, so the sample spans every model in the category ` +
            "- that widens the spread and the median is correspondingly softer.",
        };
      }
    } else if (brandArg) {
      brandNote = {
        brand_model_not_applied: brandArg,
        brand_model_note:
          `Only 'light' (cars) and 'mobile-phones' have a model list to filter by, so "${brandArg}" was not applied to ` +
          `'${leaf}' - the sample spans every model there.`,
      };
    }

    // One page-walk per comparison term. Every step is cached, so this is not a
    // new burst of requests when the caller repeats a question.
    const collect = async (query: string | undefined) => {
      const cards: AdCard[] = [];
      const seen = new Set<string>();
      let paginationData: unknown;
      let pages = 0;
      let priced = 0;
      for (let page = 1; page <= 4; page++) {
        const raw = await searchRaw(
          {
            query: query || undefined,
            city: cityRes.ids[0],
            cities: cityRes.ids,
            category: leaf,
            filters,
            paginationData,
          },
          page
        );
        pages = page;
        for (const c of filterCards(raw, {})) {
          if (seen.has(c.token)) continue;
          seen.add(c.token);
          // The ad under the lens is never its own comparable.
          if (target && c.token === target.token) continue;
          cards.push(c);
          if (c.price_toman !== null) priced++;
        }
        paginationData = raw?.pagination?.data;
        if (raw?.pagination?.has_next_page !== true) break;
        if (priced >= maxSample) break;
      }
      return { cards, pages, priced };
    };

    const explicitQuery = str(args.query);
    // The comparison term: an explicit query wins, then the ad's own title.
    // A tool call with neither compares against the whole category, and the
    // response names whichever of the three produced the numbers.
    let term = explicitQuery ? faFold(explicitQuery) : faFold(titleTerm);
    let termSource = explicitQuery ? "query argument" : titleTerm ? "ad title" : "none";
    let walk = await collect(term || undefined);
    let termNote: Record<string, unknown> = {};
    // An ad's own title is a guess at what makes ads comparable. When it turns
    // out to match too little to build a median on, the sample widens to the
    // whole category and the response says which term produced the numbers -
    // a median from eight title matches and a median from ninety category ads
    // are different claims.
    if (!explicitQuery && term && walk.priced < MARKET_MIN_SAMPLE) {
      const wider = await collect(undefined);
      if (wider.priced > walk.priced) {
        termNote = {
          comparison_term_widened: true,
          comparison_term_note:
            `Only ${walk.priced} ad(s) matched the ad's own title, which is too few for a median - the sample below is ` +
            `the whole '${leaf}' category in ${cityLabel} instead, so it varies in model and spec.`,
        };
        walk = wider;
        term = "";
        termSource = "whole category";
      }
    } else if (term) {
      termSource = explicitQuery ? "query argument" : "ad title";
    } else {
      termSource = "whole category";
    }

    // A room in a shared home is not a flat: its number is a room's price, and on
    // a rent search both kinds sit in one list (measured live 2026-09-21: 5 of 30
    // ads in a low-deposit Tehran search were همخونه, and leaving them in moved
    // the median rent from 14,000,000 to 16,500,000 Toman - 17.9%). They are
    // counted and shown rather than hidden, but the median is the median of the
    // whole units whenever enough of those are left to build one.
    const rentLeaf = leaf.endsWith("-rent");
    const sharedAds = rentLeaf
      ? walk.cards.filter(
          (c): c is AdCard & { price_toman: number } =>
            c.shared_housing === true && c.price_toman !== null && c.price_toman > 0
        )
      : [];
    const wholeUnits = sharedAds.length ? walk.cards.filter((c) => !c.shared_housing) : walk.cards;
    // A whole unit only counts here if its number is an asking price. A typed
    // ۱,۰۰۰ is not one, and counting it as one turned the floor inside out: with
    // six whole units typed ۱,۰۰۰ beside nine room shares at 5,000,000 the cut
    // dropped every honest number in the sample and answered "median 1,000 Toman,
    // 9 ads excluded" - the placeholder cut below cannot catch them either, since
    // it measures against a median those very ads are the whole of.
    const wholePricedCards = wholeUnits.filter(
      (c): c is AdCard & { price_toman: number } => c.price_toman !== null && c.price_toman > 0
    );
    const wholeHonest = wholePricedCards.filter((c) => !c.price_is_placeholder);
    // Same floor as the placeholder cut: with fewer than five honestly priced
    // whole units there is nothing to protect a median with, so the shares stay in
    // the maths and the answer says so instead of quietly reporting a thinner
    // sample.
    const sharedDropped = sharedAds.length > 0 && wholeHonest.length >= 5;
    // Everything the sample is built from comes out of one pool, so the counts,
    // the median and the named ads can never describe different sets.
    const pool = sharedDropped ? wholeUnits : walk.cards;
    const sharedExcluded = sharedDropped ? sharedAds.length : 0;
    // An ad with no number is not automatically a negotiable ad: "رهن کامل"
    // (full mortgage) and "تماس بگیرید" are unpriced for other reasons, and
    // reporting them as توافقی would misdescribe half a rent sample.
    const negotiableAds = pool.filter((c) => c.price_toman === null && c.negotiable).length;
    const unpricedAds = pool.filter((c) => c.price_toman === null && !c.negotiable).length;

    // --- one pool, every cut, all of them published ------------------------
    // This tool makes two cuts and reports the result as THE number: room shares
    // out of a rent median, and placeholder prices out of the arithmetic. The
    // cuts are still made - a median that mixes a room's price with a flat's rent
    // is simply wrong - but the same pool is now also published read under each
    // cut, with the tokens each one left out, so which reading to act on is the
    // caller's choice instead of one this server took for it.
    const statsOf = (prices: number[]) => ({
      priced_ads: prices.length,
      min_toman: prices[0],
      p25_toman: Math.round(quantile(prices, 0.25)),
      median_toman: Math.round(medianOf(prices)),
      p75_toman: Math.round(quantile(prices, 0.75)),
      max_toman: prices[prices.length - 1],
    });
    // Cut one view of the pool: shape placeholders (a typed ۱,۰۰۰, a repeated
    // digit, a sentinel) come out first when five honest ads remain; then the
    // relative rule drops anything under 5% of the remaining median when five
    // stay. Either cut leaves the ads in the answer (sample_ads_*), just not in
    // the arithmetic.
    const cutOf = (cards: AdCard[]) => {
      const priced = cards.filter(
        (c): c is AdCard & { price_toman: number } => c.price_toman !== null && c.price_toman > 0
      );
      const allPrices = priced.map((c) => c.price_toman).sort((a, b) => a - b);
      const shapeClean = priced.filter((c) => !c.price_is_placeholder);
      const shapeDropped = shapeClean.length >= 5 ? priced.filter((c) => c.price_is_placeholder) : [];
      const stage1 = shapeDropped.length ? shapeClean : priced;
      const stage1Prices = stage1.map((c) => c.price_toman).sort((a, b) => a - b);
      const stageMedian = stage1Prices.length ? medianOf(stage1Prices) : NaN;
      const floor = stage1Prices.length && stageMedian > 0 ? stageMedian * 0.05 : 0;
      const far = floor > 0 ? stage1.filter((c) => c.price_toman < floor) : [];
      const farDropped = far.length > 0 && stage1.length - far.length >= 5;
      const droppedCards = [...shapeDropped, ...(farDropped ? far : [])];
      const keptCards = (farDropped ? stage1.filter((c) => c.price_toman >= floor) : stage1)
        .slice()
        .sort((a, b) => a.price_toman - b.price_toman);
      const kept = keptCards.map((c) => c.price_toman);
      return {
        allPrices,
        pricedCount: priced.length,
        shapeDropped,
        farDropped,
        floor,
        dropped: droppedCards.length > 0,
        droppedCards,
        keptCards,
        kept,
        roughMedian: stageMedian,
        median: kept.length ? medianOf(kept) : stageMedian,
      };
    };
    const rawCut = cutOf(walk.cards);
    const wholeCut = cutOf(wholeUnits);
    // The cut this answer is built on - the same one as before, now named.
    const usedCut = sharedDropped ? wholeCut : rawCut;
    const rough = usedCut.roughMedian;
    const junkFloor = usedCut.floor;
    const junkDropped = usedCut.dropped;
    const clean = usedCut.kept;
    const viewUsed = sharedDropped
      ? junkDropped
        ? "honest_whole_units"
        : "whole_units"
      : junkDropped
        ? "honest_asks"
        : "as_fetched";
    // The same pool under each cut, so the caller can read the number the two
    // decisions moved instead of only the number they produced. A view identical
    // to as_fetched is not repeated: it would be the same six numbers twice.
    const sampleViews: Record<string, Record<string, unknown>> = {
      as_fetched: statsOf(rawCut.allPrices),
    };
    if (sharedAds.length) {
      sampleViews.whole_units = { ...statsOf(wholeCut.allPrices), left_out_ads: sharedAds.length };
    }
    if (rawCut.dropped) {
      sampleViews.honest_asks = { ...statsOf(rawCut.kept), left_out_ads: rawCut.droppedCards.length };
    }
    if (sharedAds.length && wholeCut.dropped) {
      sampleViews.honest_whole_units = { ...statsOf(wholeCut.kept), left_out_ads: wholeCut.droppedCards.length };
    }
    // Up to five tokens per cut so the caller can fetch and read them itself -
    // "excluded" means out of this arithmetic, never out of the answer.
    const viewsLeftOut: Record<string, string[]> = {
      ...(sharedAds.length ? { whole_units: sharedAds.slice(0, 5).map((c) => c.token) } : {}),
      ...(rawCut.dropped ? { honest_asks: rawCut.droppedCards.slice(0, 5).map((c) => c.token) } : {}),
      ...(sharedAds.length && wholeCut.dropped
        ? { honest_whole_units: wholeCut.droppedCards.slice(0, 5).map((c) => c.token) }
        : {}),
    };
    // The ads behind those numbers, labelled rather than swallowed: they are
    // shown in the answer with their own price_note, and never counted in the
    // median. "Excluded" means out of the arithmetic, not out of the answer.
    const placeholderCards = usedCut.droppedCards.map((c) =>
      c.price_is_placeholder
        ? c
        : flagFarBelowMarket(
            c,
            rough,
            "the median of this sample",
            sharedDropped ? wholeCut.pricedCount : rawCut.pricedCount
          )
    );

    // What the note below may claim about the whole units has to follow the
    // arithmetic: one whose price a cut removed is not "in the median", so the
    // count it quotes is taken from the cards the used cut kept.
    const keptTokens = new Set(usedCut.keptCards.map((c) => c.token));
    const wholeInMedian = wholePricedCards.filter((c) => keptTokens.has(c.token)).length;
    const scope = {
      category: leaf,
      category_path: categoryPath(leaf),
      city: cityLabel,
      comparison_term: term || null,
      comparison_term_source: termSource,
      pages_walked: walk.pages,
      ...brandNote,
      ...termNote,
    };

    if (!clean.length) {
      return withAttribution({
        ...scope,
        sample: null,
        enough_comparables: false,
        ...cityFields(),
        note:
          "No priced ads came back for that scope, so there is no median to report - NOT " +
          "\"the price is normal\". Widen the city, drop the comparison term, or check the category slug with divar_suggest.",
      });
    }

    const median = Math.round(medianOf(clean));
    const sample = {
      priced_ads: clean.length,
      negotiable_ads_excluded: negotiableAds,
      unpriced_ads_excluded: unpricedAds,
      placeholder_prices_excluded: junkDropped ? usedCut.droppedCards.length : 0,
      ...(sharedExcluded ? { shared_housing_excluded: sharedExcluded } : {}),
      min_toman: clean[0],
      p25_toman: Math.round(quantile(clean, 0.25)),
      median_toman: median,
      p75_toman: Math.round(quantile(clean, 0.75)),
      max_toman: clean[clean.length - 1],
    };

    // Where the named ad sits. Percentile = share of comparable ads that were
    // cheaper than it, which is easier to act on than a z-score.
    let comparison: Record<string, unknown> = {};
    if (target && target.price_toman !== null && target.price_is_placeholder) {
      // The number under the lens is not an asking price. Reporting "-99.9%
      // below the median" about a typed ۱,۰۰۰ would be confident nonsense, and
      // INSTRUCTIONS promises every price this server reports carries its flag
      // - so the verdict is withheld and the market median still travels.
      comparison = {
        price_toman: target.price_toman,
        price_is_placeholder: true,
        price_placeholder_kind: target.price_placeholder_kind,
        price_note: target.price_note,
        ...(target.price_reading ? { price_reading: target.price_reading } : {}),
        position: "unknown",
        read:
          `The ad's price field reads ${thousands(target.price_toman)} Toman, which is a placeholder - not an asking ` +
          `price (see price_note), so it is not placed against the sample. The ${clean.length} comparable ads ask a ` +
          `median of ${thousands(median)} Toman: THAT is this market, and where this ad sits cannot be told from its number.`,
      };
    } else if (target && target.price_toman !== null) {
      const delta = median > 0 ? (target.price_toman - median) / median : 0;
      const pct = Math.round(delta * 1000) / 10;
      const cheaper = clean.filter((p) => p < target!.price_toman!).length;
      const percentile = Math.round((cheaper / clean.length) * 100);
      const position = Math.abs(pct) <= 10 ? "around_median" : pct < 0 ? "below_median" : "above_median";
      comparison = {
        price_toman: target.price_toman,
        vs_median_percent: pct,
        percentile,
        position,
        read:
          `The ad asks ${thousands(target.price_toman)} Toman - ${Math.abs(pct)}% ` +
          `${pct === 0 ? "exactly at" : pct < 0 ? "below" : "above"} the median of the ${clean.length} comparable ads ` +
          `fetched (${percentile}% of them were cheaper).`,
      };
    } else if (target?.negotiable) {
      comparison = {
        price_toman: null,
        position: "unknown",
        read: "The ad is توافقی (negotiable), so there is no asking price to place against the sample.",
      };
    } else if (target) {
      // Named an ad, but that ad states no number to place: a full-mortgage
      // rental (رهن کامل) lists only a deposit, and some ads just say "call us".
      // Saying so beats leaving `comparison` out of the answer entirely, which
      // left the caller to guess whether the ad was priced or the tool failed.
      comparison = {
        price_toman: null,
        position: "unknown",
        read:
          "The ad states no price, so there is nothing to place against the sample" +
          (target.deposit_toman !== null
            ? ` - it lists a deposit of ${thousands(target.deposit_toman)} Toman and no rent line (رهن کامل), and a deposit is not a price.`
            : ".") +
          " The numbers below are the median for the scope above.",
      };
    }

    const card = (c: AdCard) => ({
      token: c.token, title: c.title, price_toman: c.price_toman, negotiable: c.negotiable,
      city: c.city, district: c.district, has_chat: c.has_chat, url: c.url,
      price_is_placeholder: c.price_is_placeholder,
      price_placeholder_kind: c.price_placeholder_kind,
      price_note: c.price_note,
      ...(c.price_reading ? { price_reading: c.price_reading } : {}),
      // A rent sample is read as rent + deposit, and a room share is read as not
      // a flat: both facts belong on the cards that stand for the sample.
      ...(c.deposit_toman !== null
        ? {
            deposit_toman: c.deposit_toman,
            ...(c.deposit_is_placeholder ? { deposit_is_placeholder: true, deposit_note: c.deposit_note } : {}),
          }
        : {}),
      ...(c.shared_housing ? { shared_housing: true, shared_housing_note: c.shared_housing_note } : {}),
    });
    const pricedCards = usedCut.keptCards;
    const medianNeighbours = [...pricedCards]
      .sort((a, b) => Math.abs(a.price_toman - median) - Math.abs(b.price_toman - median))
      .slice(0, 3);

    const thin = clean.length < MARKET_MIN_SAMPLE;
    return withAttribution({
      ...scope,
      ...(target ? { ad: target } : {}),
      sample,
      // The reader decides which reading to act on, so every cut this tool made
      // travels with the answer - the same pool, six numbers per reading, and the
      // tokens each reading left out. Omitted when there was nothing to cut.
      ...(Object.keys(sampleViews).length > 1
        ? {
            sample_view_used: viewUsed,
            sample_views: sampleViews,
            ...(Object.keys(viewsLeftOut).length ? { sample_views_left_out: viewsLeftOut } : {}),
            sample_views_note:
              `The sample above is read the way '${viewUsed}' reads it. sample_views is the same pool under each cut: ` +
              "as_fetched is every priced ad as typed, whole_units leaves the room shares out (همخونه - a room's price is " +
              "not a flat's rent), honest_asks leaves out placeholder prices (fake price shapes, and numbers under 5% of that " +
              "reading's own median), and honest_whole_units applies both. left_out_ads on a view is how many ads that reading dropped, and " +
              "sample_views_left_out names up to five of their tokens - fetch them with get_ads_batch and judge for " +
              "yourself. No reading is truer than another: they answer different questions, and picking one is the caller's call.",
          }
        : {}),
      enough_comparables: !thin,
      ...(target ? { comparison } : {}),
      ...(thin
        ? {
            thin_sample_note:
              `Only ${clean.length} priced ads were available for this scope (fewer than ${MARKET_MIN_SAMPLE}), so treat the ` +
              "median as a rough hint, not a benchmark. Widen the city or drop filters to get a real sample.",
          }
        : {}),
      ...(leaf.endsWith("-rent")
        ? {
            metric_note:
              "For rent ads the compared number is the monthly rent (اجارهٔ ماهانه) - the figure Divar's own list and detail " +
              "views show as the price. The deposit (ودیعه) is a separate line and is not part of this median, so two ads with " +
              "the same rent and very different deposits rank as equals here. Room shares (همخونه / هماتاقی, flagged from the " +
              "ad's own title) are left out of it whenever five whole units with an asking price remain: their number is a " +
              "room's price, not a flat's rent.",
          }
        : {}),
      sample_ads_cheapest: pricedCards.slice(0, 3).map(card),
      sample_ads_near_median: medianNeighbours.map(card),
      ...(sharedAds.length
        ? {
            sample_ads_shared_housing: sharedAds.slice(0, 3).map(card),
            shared_housing_note:
              `${sharedAds.length} ad(s) in this sample say in their own title that they are a room in a shared home ` +
              "(همخونه / هماتاقی / اجاره اتاق - see shared_housing_note on each). A room share is a real listing, but its " +
              "number is a room's price rather than a flat's rent, so " +
              (sharedExcluded
                ? "they are kept out of the median, the quartiles and the cheapest ads above. "
                : wholeInMedian === 0
                  ? "no whole unit's price is in the median above at all, so that median is the median of room shares - " +
                    "read it as the price of a room, not as the rent of a flat. "
                  : `only ${wholeInMedian} whole-unit ad(s) are in the median above, which is too few to set the room ` +
                    "shares aside - it mixes rooms and flats and reads softer. ") +
              "A room share whose title does not say so is indistinguishable from a small cheap unit.",
          }
        : {}),
      ...(placeholderCards.length
        ? {
            sample_ads_placeholder_prices: placeholderCards.slice(0, 3).map(card),
            placeholder_prices_note:
              `${placeholderCards.length} ad(s) in this sample carry a placeholder price (a typed fake shape such as ۱,۰۰۰, ` +
              `or under 5% of the sample median ${thousands(Math.round(junkFloor))} Toman) - see price_note on each. ` +
              (junkDropped
                ? "They are kept out of the median and the quartiles."
                : "Too few ads remained to drop them, so they are still part of the maths - read the median as softer."),
          }
        : {}),
      ...cityFields(),
      not_an_appraisal:
        "This is the median of the ads this call fetched" +
        (term ? ` matching "${term}"` : ` in the '${leaf}' category`) +
        ` in ${cityLabel} - it is not Divar's کارنامه appraisal, and it controls for nothing beyond the category, the city ` +
        "and that term: model year, mileage, size and condition still differ between ads. Classifieds prices are negotiable and " +
        "ads sell fast, so open the URLs before treating this as a fair price.",
    });
  },
};

export const TOOLS: ToolDef[] = [suggestTool, searchTool, detailsTool, batchTool, compareTool, bestTool, marketTool];

