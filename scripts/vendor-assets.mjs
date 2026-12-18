// Vendors Divar's two keyless asset lists into src/data/*.ts.
//
// Why vendor at all: the Worker must stay keyless AND deterministic, and both
// lists are needed to answer "is this a real category/city?" without a network
// round-trip inside a tool call. The runtime cache (kenar.ts) refreshes
// brand-model enums; these two lists move slowly enough that a committed
// snapshot with a dated header is the honest trade - the file says what it was
// fetched from and when, so a stale table is visible rather than silent.
//
// Three things this script exists to get right:
//   - Category MEMBERSHIP comes from divar.ir's own nav tree (search.rootCat in
//     the SSR of /s/tehran), not from the open-API asset alone. The two sources
//     disagree: the open-API ships entries the site has never offered (they
//     answer HTTP 400 when searched) and lacks at least one the site sells. The
//     site tree is the list a user can actually click, so it decides who is in.
//   - Category parents/names come from the open-API breadcrumb (the asset has
//     no parent field; parents are derived on a " - " boundary), with the
//     site's own label kept beside it - both wordings must resolve at runtime.
//     Note: web URL slugs are a DIFFERENT namespace (/s/tehran/entertainment
//     searches leisure-hobbies), so only rootCat's slugs count here.
//   - Cities come from /v8/places/cities, NOT from Kenar's city asset. Kenar's
//     has only {display, slug} - a Latin name, no numeric id - and city_ids
//     wants the numeric id, silently ignoring anything else.
//
// Run: npm run vendor:assets
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = join(HERE, "..", "src", "data");
mkdirSync(OUT, { recursive: true });

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36";
const H = { "User-Agent": UA, Accept: "application/json", Origin: "https://divar.ir", Referer: "https://divar.ir/" };

const stamp = new Date().toISOString().slice(0, 10);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Divar's edge soft-blocks bursts of page loads: instead of an error it answers
// 200 with a small (about 27 KB) page that carries none of the data. The block
// lasts longer than a couple of seconds, so HTML fetches wait it out (15 s, then
// 30 s, then 45 s) rather than failing the whole refresh. API JSON endpoints get
// a short retry for network hiccups and no length rule (their bodies are small).
async function fetchText(url, headers, { html = false, mustInclude = null, json = false, tries = 4 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < tries; attempt++) {
    try {
      const res = await fetch(url, { headers, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (html && text.length < 50000) throw new Error(`short page (${text.length} bytes) - likely the edge soft block`);
      if (mustInclude && !text.includes(mustInclude)) throw new Error(`page is missing ${mustInclude}`);
      if (json) {
        try {
          return JSON.parse(text);
        } catch {
          throw new Error("response is not valid JSON");
        }
      }
      return text;
    } catch (e) {
      lastError = e;
      if (attempt < tries - 1) await sleep((html ? 15000 : 3000) * (attempt + 1));
    }
  }
  throw new Error(`${url}: ${lastError?.message ?? lastError}`);
}

// ---------------------------------------------------- the site's own nav tree
// search.rootCat rides the SSR of the listing page as a plain JSON object with
// {name, slug, parent, children}. Extract it string-aware (the blob contains
// quoted braces) rather than regexing, then flatten to slug -> {name, parent}.
const SITE_PAGES = [
  { url: "https://divar.ir/s/tehran", ua: UA },
  // Fallback: the mobile homepage ships the same tree when /s/tehran does not.
  {
    url: "https://divar.ir/",
    ua: "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36",
  },
];

function extractRootCat(html) {
  const key = '"rootCat":';
  const at = html.indexOf(key);
  if (at < 0) return null;
  const start = html.indexOf("{", at + key.length);
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) return html.slice(start, i + 1);
    }
  }
  return null;
}

function flattenRootCat(node, parentSlug, out) {
  if (!node || node.slug === "ROOT") {
    for (const child of node?.children ?? []) flattenRootCat(child, null, out);
    return out;
  }
  if (typeof node.slug === "string" && node.slug) {
    out.set(node.slug, { name: String(node.name ?? ""), parent: parentSlug });
  }
  for (const child of node.children ?? []) flattenRootCat(child, node.slug, out);
  return out;
}

async function fetchSiteTree() {
  let lastError = null;
  for (const page of SITE_PAGES) {
    try {
      const html = await fetchText(
        page.url,
        { "User-Agent": page.ua, Accept: "text/html", "Accept-Language": "fa-IR,fa;q=0.9" },
        { html: true, mustInclude: '"rootCat":' }
      );
      const raw = extractRootCat(html);
      if (!raw) throw new Error("no rootCat in the SSR payload");
      const tree = flattenRootCat(JSON.parse(raw), null, new Map());
      if (tree.size < 100) throw new Error(`site tree looks wrong: only ${tree.size} nodes`);
      return tree;
    } catch (e) {
      lastError = `${page.url}: ${e.message}`;
    }
  }
  // Membership is the truth - writing a category list without it would ship
  // slugs the site has never sold (they 400 upstream). Fail loud, never guess.
  throw new Error(`could not read divar.ir's category tree: ${lastError}`);
}

const siteTree = await fetchSiteTree();

// Everything is fetched and built in memory first; files are only written once
// every source answered, so a refresh cut short by a soft block leaves the
// snapshots untouched instead of half-updated.
// CRLF, because every other file in this repo is CRLF and a generated file has
// no business being the one that differs.
const pendingWrites = [];
const write = (name, body, doneLine) => pendingWrites.push({ name, body, doneLine });
const tsString = (s) => JSON.stringify(s);

// ---------------------------------------------------------------- categories
const catRaw = await fetchText("https://open-api.divar.ir/v1/open-platform/assets/category", H, { json: true });
const catList = catRaw.categories ?? [];
if (catList.length < 100) throw new Error(`category asset looks wrong: only ${catList.length} entries`);

const ROOT_PREFIX = "دسته بندی اصلی";
const displaySet = new Set(catList.map((c) => c.display));

// Longest strict ancestor display on a " - " boundary. Returns null for a
// top-level entry: the bare "دسته بندی اصلی" marker is itself a display in the
// asset, so it is excluded here rather than allowed to become everyone's parent
// (which is what made an earlier run report a single top-level category).
function parentDisplayOf(display) {
  let best = null;
  for (const candidate of displaySet) {
    if (candidate === display || candidate === ROOT_PREFIX) continue;
    if (!display.startsWith(candidate + " - ")) continue;
    if (!best || candidate.length > best.length) best = candidate;
  }
  return best;
}

const displayToSlug = new Map(catList.map((c) => [c.display, c.slug]));
const categoryRows = [];
const apiNameBySlug = new Map();
for (const c of catList) {
  if (c.slug === "root") continue; // the asset's own root marker, not a searchable leaf
  if (parentDisplayOf(c.display) === null && c.display === ROOT_PREFIX) continue; // the marker itself
  // "دسته بندی اصلی - املاک - اجاره مسکونی" -> name "اجاره مسکونی"
  const named = c.display.startsWith(ROOT_PREFIX)
    ? c.display.slice(ROOT_PREFIX.length).replace(/^ - /, "")
    : c.display;
  const name = named.split(" - ").pop() ?? named;
  apiNameBySlug.set(c.slug, name);
}

// Membership: the site's tree decides who is in. An open-API entry the nav
// tree does not carry has never been sellable (probe: both phantoms answer
// HTTP 400 to a search) and is dropped rather than advertised to agents.
const droppedFromSite = [];
for (const [slug, name] of apiNameBySlug) {
  if (!siteTree.has(slug)) {
    droppedFromSite.push(slug);
    continue;
  }
  // Parent: the open-API breadcrumb's, except for slugs only the site knows.
  const pd = parentDisplayOf(catList.find((c) => c.slug === slug)?.display ?? "");
  const parent = pd ? displayToSlug.get(pd) ?? null : null;
  // Label: the site's own wording when it differs - that is what a user sees
  // on divar.ir and what they will type back. The open-API wording rides as
  // altName so both spellings resolve.
  const siteName = siteTree.get(slug).name;
  if (siteName && siteName !== name) categoryRows.push([slug, parent, siteName, name]);
  else categoryRows.push([slug, parent, name]);
}
// The site's tree can carry slugs the open-API asset does not (ride-sharing).
// They join with the site's own parent and label.
const addedFromSite = [];
for (const [slug, info] of siteTree) {
  if (apiNameBySlug.has(slug)) continue;
  categoryRows.push([slug, info.parent, info.name]);
  addedFromSite.push(slug);
}
categoryRows.sort((a, b) => a[0].localeCompare(b[0]));
const topLevel = categoryRows.filter((r) => r[1] === null).length;
if (categoryRows.length < 200) throw new Error(`category list looks wrong: only ${categoryRows.length} entries`);
// Every parent must exist in the final list - a child pointing at a slug the
// site dropped would break the runtime parent walk (and its test) at best.
const slugSet = new Set(categoryRows.map((r) => r[0]));
const orphans = categoryRows.filter((r) => r[1] && !slugSet.has(r[1]));
if (orphans.length) {
  throw new Error(`parent missing from the merged tree: ${orphans.map((r) => `${r[0]}->${r[1]}`).join(", ")}`);
}
console.log(
  `categories: ${categoryRows.length} total (site dropped ${droppedFromSite.length}: ` +
    `${droppedFromSite.join(", ") || "-"}; site added ${addedFromSite.length}: ${addedFromSite.join(", ") || "-"})`
);

write(
  "categories.ts",
  `// GENERATED FILE - do not edit by hand. Run "npm run vendor:assets" instead.
// Sources (both keyless): GET https://open-api.divar.ir/v1/open-platform/assets/category
// and divar.ir's own nav tree (search.rootCat in the SSR of /s/tehran).
// Fetched: ${stamp} - ${categoryRows.length} entries, ${topLevel} of them top-level.
//
// [slug, parentSlug | null, Persian name, altName?]. Membership and the display
// name come from divar.ir's nav tree - it is the list a user can actually click,
// and slugs missing from it answer HTTP 400 when searched. Parents come from the
// open-API display breadcrumb ("دسته بندی اصلی - املاک - اجاره مسکونی"), derived
// on a " - " boundary, except for slugs only the site knows. altName carries the
// OTHER wording (open-API's, when the site's differs) so both resolve at runtime.
export type CategoryTuple = [slug: string, parent: string | null, name: string, altName?: string];

export const RAW_CATEGORIES: CategoryTuple[] = [
${categoryRows
  .map((r) => `  [${tsString(r[0])}, ${r[1] ? tsString(r[1]) : "null"}, ${tsString(r[2])}${r[3] ? `, ${tsString(r[3])}` : ""}],`)
  .join("\n")}
];
`,
  `wrote src/data/categories.ts (${categoryRows.length} categories, ${topLevel} top-level)`
);

// --------------------------------------------------------------------- cities
const cityRaw = await fetchText("https://api.divar.ir/v8/places/cities", H, { json: true });
const cityList = cityRaw.cities ?? [];
if (cityList.length < 500) throw new Error(`city list looks wrong: only ${cityList.length} entries`);

const cityRows = cityList
  .filter((c) => c.id !== undefined && c.id !== null)
  .map((c) => [
    String(c.id),
    String(c.slug ?? ""),
    String(c.name ?? ""),
    c.parent === undefined || c.parent === null ? "" : String(c.parent),
    // Divar publishes a second spelling for 32 cities and its own canonical
    // URLs use it (city 707: slug shahrud, second_slug shahroud, and
    // divar.ir/s/shahroud is the page that exists) - both must resolve.
    c.second_slug && c.second_slug !== c.slug ? String(c.second_slug) : undefined,
  ])
  .sort((a, b) => Number(a[0]) - Number(b[0]));

write(
  "cities.ts",
  `// GENERATED FILE - do not edit by hand. Run "npm run vendor:assets" instead.
// Source: GET https://api.divar.ir/v8/places/cities (keyless)
// Fetched: ${stamp} - ${cityRows.length} cities.
//
// [numeric id, latin slug, Persian name, parent place id, secondSlug?]. This
// endpoint is the ONLY keyless source of the numeric ids city_ids wants; Kenar's
// city asset has just {display, slug} and passing its slug to city_ids is
// silently ignored. parent is the province-level place id (the province rows
// themselves live in provinces.ts, from the same endpoint with level=place1).
// secondSlug is Divar's alternate spelling - its own canonical city URLs use it.
export type CityTuple = [id: string, slug: string, name: string, parent: string, secondSlug?: string];

export const RAW_CITIES: CityTuple[] = [
${cityRows.map((r) => `  [${r.slice(0, 4).map((v) => tsString(v)).join(", ")}${r[4] ? `, ${tsString(r[4])}` : ""}],`).join("\n")}
];
`,
  `wrote src/data/cities.ts (${cityRows.length} cities)`
);

// ---------------------------------------------------------------- provinces
// Probed 2026-10-04: the same endpoint with level=place1 returns the 31 province
// rows (id/slug/name), and search accepts a province id in city_ids - the page
// comes back with several of its cities (880 -> مشهد، گلبهار، قوچان، سبزوار،
// شاندیز), which is exactly what divar.ir/s/<province> shows. Without these rows
// a province is unresolvable and province-wide search is not expressible.
const provRaw = await fetchText("https://api.divar.ir/v8/places/cities?level=place1", H, { json: true });
const provRows = (provRaw.cities ?? [])
  .filter((c) => c.id !== undefined && c.id !== null)
  .map((c) => [String(c.id), String(c.slug ?? ""), String(c.name ?? "")])
  .sort((a, b) => Number(a[0]) - Number(b[0]));
if (provRows.length < 20) throw new Error(`province list looks wrong: only ${provRows.length} entries`);

write(
  "provinces.ts",
  `// GENERATED FILE - do not edit by hand. Run "npm run vendor:assets" instead.
// Source: GET https://api.divar.ir/v8/places/cities?level=place1 (keyless)
// Fetched: ${stamp} - ${provRows.length} provinces.
//
// [numeric id, latin slug, Persian name]. These ids are valid city_ids: search
// answers one with a page spanning the province's cities (probed 2026-10-04).
export type ProvinceTuple = [id: string, slug: string, name: string];

export const RAW_PROVINCES: ProvinceTuple[] = [
${provRows.map((r) => `  [${r.map(tsString).join(", ")}],`).join("\n")}
];
`,
  `wrote src/data/provinces.ts (${provRows.length} provinces)`
);

// --------------------------------------------------------- filter fields
// The filter widgets each category page SSRs carry the field's type AND its
// option list ({key,title} / {value,display}), scoped by cache_key "<leaf>:<key>".
// These are the enums search can only send correctly if the caller's text maps
// to the upstream key ("کولر گازی" -> air_conditioner), and an unknown value is
// an HTTP 400, not a no-op - so they are vendored like the rest of the truth.
// Pages: the web URL slug differs from the API leaf (rent-apartment vs
// apartment-rent), hence the explicit leaf per page. Every leaf the server
// accepts filters on is scraped, so enum options come from the page that
// actually offers them (deed_type and price_per_square live on the sale pages,
// originality on mobile-phones, ...) instead of a guessed shared vocabulary.
const FILTER_PAGES = [
  { url: "https://divar.ir/s/tehran/rent-apartment", leaf: "apartment-rent" },
  { url: "https://divar.ir/s/tehran/buy-apartment", leaf: "apartment-sell" },
  { url: "https://divar.ir/s/tehran/rent-villa", leaf: "house-villa-rent" },
  { url: "https://divar.ir/s/tehran/buy-villa", leaf: "house-villa-sell" },
  { url: "https://divar.ir/s/tehran/rent-office", leaf: "office-rent" },
  { url: "https://divar.ir/s/tehran/buy-office", leaf: "office-sell" },
  { url: "https://divar.ir/s/tehran/rent-store", leaf: "shop-rent" },
  { url: "https://divar.ir/s/tehran/buy-store", leaf: "shop-sell" },
  { url: "https://divar.ir/s/tehran/buy-old-house", leaf: "plot-old" },
  { url: "https://divar.ir/s/tehran/rent-commercial-property", leaf: "commercial-rent" },
  { url: "https://divar.ir/s/tehran/buy-commercial-property", leaf: "commercial-sell" },
  { url: "https://divar.ir/s/tehran/rent-residential", leaf: "residential-rent" },
  { url: "https://divar.ir/s/tehran/buy-residential", leaf: "residential-sell" },
  { url: "https://divar.ir/s/tehran/rent-industrial-agricultural-property", leaf: "industry-agriculture-business-rent" },
  { url: "https://divar.ir/s/tehran/buy-industrial-agricultural-property", leaf: "industry-agriculture-business-sell" },
  { url: "https://divar.ir/s/tehran/car", leaf: "light" },
  { url: "https://divar.ir/s/tehran/mobile-phones", leaf: "mobile-phones" },
  { url: "https://divar.ir/s/tehran/mobile-tablet", leaf: "mobile-tablet" },
  { url: "https://divar.ir/s/tehran/electronic-devices", leaf: "electronic-devices" },
];
const PAGE_GAP_MS = Number(process.env.VENDOR_PAGE_GAP_MS) || 3500;

function balancedArray(text, start) {
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) return text.slice(start, i + 1);
    }
  }
  return null;
}

function fieldsOf(html, fallbackLeaf) {
  const anchors = [];
  // Key and type are not always adjacent ("default"/"validators" objects ride
  // between them), so the match spans a short window inside the SAME field
  // object - bounded and lazy, so it stops at this field's own type.
  const re = /"field":\{"key":"([a-z0-9_-]+)"[\s\S]{0,160}?"type":"([a-z_]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    if (m[0].indexOf('"field":', 8) >= 0) continue; // crossed into the next widget
    anchors.push({ key: m[1], type: m[2], at: m.index });
  }
  const out = {};
  for (let i = 0; i < anchors.length; i++) {
    // The options array sits after the field object and belongs to the widget
    // whose field anchor opened this segment; the next field anchor starts the
    // next widget. No byte cap: a long list (39 car colours) runs past 3 KB and
    // a bounded slice silently dropped valid options.
    const end = i + 1 < anchors.length ? anchors[i + 1].at : Math.min(html.length, anchors[i].at + 50_000);
    const seg = html.slice(anchors[i].at, end);
    const ck = seg.match(/"cache_key":"([a-z0-9-]+):[a-z0-9_-]+"/);
    const leaf = ck ? ck[1] : fallbackLeaf;
    const oi = seg.indexOf('"options":[');
    let options = null;
    if (oi >= 0) {
      const raw = balancedArray(seg, seg.indexOf("[", oi));
      if (!raw) throw new Error(`unbalanced options array for filter '${anchors[i].key}'`);
      let parsed;
      try {
        parsed = JSON.parse(raw)
          .map((o) => [String(o.key ?? o.value ?? ""), String(o.title ?? o.display ?? "")])
          .filter(([k]) => k);
      } catch (e) {
        // Never silently drop a field's option list: an enum without its
        // vendored options would later send caller text raw and 400 the search.
        throw new Error(`could not parse options for filter '${anchors[i].key}': ${e.message}`);
      }
      if (parsed.length) options = parsed;
    }
    out[leaf] ??= {};
    out[leaf][anchors[i].key] = options ? { type: anchors[i].type, options } : { type: anchors[i].type };
  }
  return out;
}

const filterFields = {};
for (const page of FILTER_PAGES) {
  const html = await fetchText(
    page.url,
    { "User-Agent": UA, Accept: "text/html", "Accept-Language": "fa-IR,fa;q=0.9" },
    { html: true, mustInclude: '"field":' }
  );
  const parsed = fieldsOf(html, page.leaf);
  let added = 0;
  for (const [leaf, keys] of Object.entries(parsed)) {
    filterFields[leaf] ??= {};
    added += Object.keys(keys).length;
    Object.assign(filterFields[leaf], keys);
  }
  // A page that parses to zero fields is a markup change or a wrong URL, not
  // a leaf with no filters: fail the refresh instead of writing a gap.
  if (added === 0) throw new Error(`filter page ${page.leaf} (${page.url}) returned no fields - refusing to write an empty panel`);
  console.log(`filter page ${page.leaf}: ${added} field(s)`);
  await sleep(PAGE_GAP_MS);
}
if (Object.keys(filterFields).length < FILTER_PAGES.length) {
  throw new Error(`filter panels came back for only ${Object.keys(filterFields).length} of ${FILTER_PAGES.length} pages`);
}
const fieldCount = Object.values(filterFields).reduce((n, keys) => n + Object.keys(keys).length, 0);
if (fieldCount < 20) throw new Error(`filter fields look wrong: only ${fieldCount}`);

const leafLines = Object.entries(filterFields)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([leaf, keys]) => {
    const rows = Object.entries(keys)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, spec]) => {
        const opts = spec.options ? `, options: ${JSON.stringify(spec.options)}` : "";
        return `    ${tsString(key)}: { type: ${tsString(spec.type)}${opts} }`;
      })
      .join(",\n");
    return `  ${tsString(leaf)}: {\n${rows}\n  }`;
  })
  .join(",\n");

write(
  "filter-fields.ts",
  `// GENERATED FILE - do not edit by hand. Run "npm run vendor:assets" instead.
// Source: the filter widgets divar.ir SSRs on its category pages (field.type +
// the widget's own options array, scoped by the widget's cache_key).
// Fetched: ${stamp} - ${fieldCount} fields.
//
// type is what the upstream filter body expects (number_range / boolean / str /
// repeated_string). options are the ONLY values an enum accepts: an unknown one
// is HTTP 400 "not a valid option", so caller text is resolved against these
// ("کولر گازی" -> air_conditioner) before anything is sent.
export type FilterFieldSpec = { type: string; options?: Array<[key: string, label: string]> };

export const RAW_FILTER_FIELDS: Record<string, Record<string, FilterFieldSpec>> = {
${leafLines},
};
`,
  `wrote src/data/filter-fields.ts (${fieldCount} fields over ${Object.keys(filterFields).length} leaves)`
);

// Every source answered and every snapshot built: write them together.
for (const item of pendingWrites) {
  writeFileSync(join(OUT, item.name), item.body.replace(/\n/g, "\r\n"), "utf8");
  console.log(item.doneLine);
}
