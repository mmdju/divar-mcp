// Static configuration: endpoints, pacing, cache lifetimes and the small
// lookup tables. Filter definitions live in filters.ts; the full category and
// city catalogues are vendored snapshots under data/.

import { HOUR, MIN } from "./cache.js";

export const PORT = 3001;

export const DIVAR_API = "https://api.divar.ir";
export const DIVAR_SITE = "https://divar.ir";

// A real Chrome UA. Divar's edge is friendlier to browser-shaped requests.
export const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

// Cap for inbound MCP-over-HTTP bodies. 1 MB is far above a normal tool call.
export const MAX_BODY_BYTES = 1_000_000;

// Divar search is calm; the details endpoint is touchy and throttles fast, so
// the two lanes are paced separately and details backs off harder on a 429.
export const MIN_GAP_MS = 800; // search lane
export const MIN_GAP_DETAILS_MS = 2000; // details lane
export const DETAILS_BACKOFF_MS = 10_000;
export const MAX_RETRIES = 3;
export const RETRY_DELAY_MS = 2000;

// Total time ONE tool call may sleep through 429s. Past this budget the
// throttle message is the answer; sitting out Divar's window inside one call
// outlasts client timeouts and helps nobody.
export const MAX_BLOCKED_WAIT_MS = 12_000;

// Hard ceiling for one upstream request so a wedged connection fails instead
// of hanging the tool forever.
export const FETCH_TIMEOUT_MS = 15_000;
// Kenar is a static enum asset; resolveBrandModel degrades to text search if
// it does not answer quickly.
export const KENAR_TIMEOUT_MS = 10_000;

// Iranian ads quote Tomans (1 Toman = 10 Rials).
export const RIAL_PER_TOMAN = 10;

// Short convenience list of major cities, NOT the catalogue. All 1177 cities
// resolve by name, slug or id through taxonomy.ts; this table feeds the two
// places that need constants: the tehran default and divar_suggest's short list.
export const CITIES: Record<string, string> = {
  tehran: "1",
  karaj: "2",
  mashhad: "3",
  isfahan: "4",
  tabriz: "5",
  shiraz: "6",
  ahvaz: "7",
  qom: "8",
  kermanshah: "9",
  urmia: "10",
  zahedan: "11",
  rasht: "12",
  kerman: "13",
  arak: "15",
  yazd: "16",
  ardabil: "17",
  bandarabbas: "18",
  qazvin: "19",
  zanjan: "20",
  gorgan: "21",
  sari: "22",
  abadan: "24",
  bushehr: "25",
  khorramabad: "27",
  sanandaj: "28",
  najafabad: "31",
  ilam: "32",
  birjand: "34",
  semnan: "35",
  shahrekord: "36",
  yasuj: "38",
  bojnurd: "39",
  amol: "663",
  babol: "664",
  hamedan: "14",
  "khomeyni-shahr": "1747",
};

// Kenar open-platform assets: keyless lists including the brand_model enums
// (cars: 2125 models, phones: ~4700) used to resolve agent text to the exact
// upstream slug ("audi q4" -> "Audi Q4 e-tron").
export const KENAR_API = "https://open-api.divar.ir";
export const KENAR_TTL = 24 * HOUR;

// Well-known category slugs. The full tree (236 leaves) lives in
// data/categories.ts, vendored from divar.ir's own nav tree and the Kenar
// category asset. These constants are the names divar_suggest and the rest of
// the code refer to directly.
export const CATEGORIES = {
  vehicles: "vehicles",
  cars: "cars",
  light: "light",
  motorcycles: "motorcycles",
  realEstate: "real-estate",
  residentialRent: "residential-rent",
  apartmentRent: "apartment-rent",
  houseVillaRent: "house-villa-rent",
  residentialSell: "residential-sell",
  apartmentSell: "apartment-sell",
  houseVillaSell: "house-villa-sell",
  commercialSell: "commercial-sell",
  commercialRent: "commercial-rent",
  officeSell: "office-sell",
  officeRent: "office-rent",
  shopSell: "shop-sell",
  shopRent: "shop-rent",
  plotOld: "plot-old",
  industryAgricultureBusinessSell: "industry-agriculture-business-sell",
  industryAgricultureBusinessRent: "industry-agriculture-business-rent",
  electronicDevices: "electronic-devices",
  mobileTablet: "mobile-tablet",
  mobilePhones: "mobile-phones",
  computers: "computers",
  laptops: "laptops",
  homeKitchen: "home-kitchen",
  furnitureWood: "furniture-wood",
  furniture: "furniture",
  leisureHobbies: "leisure-hobbies",
  musicalInstruments: "musical-instruments",
  pianoKeyboard: "piano-keyboard",
  jobs: "jobs",
  transportation: "transportation",
} as const;

// Re-exported filter/category API: config.ts stays the single import site for
// the rest of the server (and for callers that imported these names before
// filters.ts).
export {
  BRAND_MODEL_LEAVES,
  CATEGORY_ALIASES,
  CATEGORY_FILTERS,
  FILTER_PARAM_NAMES,
  callerFiltersByLeaf,
  callerParamsForLeaf,
  filterFieldSpec,
  filterOptionList,
  leafAcceptsFilter,
  resolveFilterOption,
  sellerFilterValue,
  upstreamKeysFor,
  type FilterFieldSpec,
} from "./filters.js";

export const TTL = {
  suggest: 24 * HOUR, // city/category/neighbourhood lists barely move
  search: 10 * MIN, // ads come and go, prices move
  details: 10 * MIN, // sold ads disappear; keep it short
  contact: 0, // never queried without login anyway
};

export const ATTRIBUTION =
  "Data comes from Divar's public web listings. Prices and availability change " +
  "constantly and some ads are already sold - always confirm on divar.ir before " +
  "contacting anyone. This server is not affiliated with or endorsed by Divar.";

// Divar serves page N only through the continuation data of pages 1..N-1, so
// the search page walk is bounded: one call fetches at most this many pages it
// has to fetch live; pages already in the cache are free.
export const SEARCH_PAGE_WALK_MAX = 5;

// Public transport guard: per-IP sliding window on POST /mcp. The hosted
// deployment counts the same budget in Cloudflare's rate-limit binding
// (wrangler.toml); this in-code window guards any deployment made from source
// and the Node transport.
export const RATE_LIMIT_MAX_REQUESTS = 20;
export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_TRACKED_IPS = 5_000;

export const BLOCKED_MSG =
  "Divar is throttling (HTTP 429). Wait a moment and retry with a narrower " +
  "query. Do not retry in a burst - that prolongs it.";

export const NO_CONTACT_MSG =
  "Phone numbers need the seller's own login on divar.ir - this server never " +
  "asks for or returns them. Open the ad URL to contact the seller.";
