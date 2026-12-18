// Value-level filter probe. Divar silently ignores unknown filter keys, so a
// 200 proves nothing: only a token diff does. For each candidate filter we
// send a baseline request and a filtered request and report how many of the
// baseline tokens survive. A real filter shrinks/reshapes the list; a fake key
// returns the identical page. Run: node scripts/probe-filters.mjs
const BASE = "https://api.divar.ir";
const H = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Content-Type": "application/json",
  Origin: "https://divar.ir",
  Referer: "https://divar.ir/",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(data, { leaf = "light", cityIds = ["1"] } = {}) {
  const payload = { ...data };
  if (leaf) payload.category = { str: { value: leaf } };
  const r = await fetch(`${BASE}/v8/postlist/w/search`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      city_ids: cityIds,
      search_data: { form_data: { data: payload } },
      pagination_data: { "@type": "type.googleapis.com/post_list.PaginationData", page: 1 },
    }),
  });
  const j = await r.json().catch(() => null);
  const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
  return { status: r.status, tokens: rows.map((w) => w.data?.token).filter(Boolean) };
}

// How much of the baseline survives. 1.0 = every baseline token is still
// there; "identical" additionally requires the same count, because a filter
// that narrows the page to a few of the same tokens is a real filter. An empty
// filtered page is zero overlap, never "identical".
function overlap(base, other) {
  if (!base.length || !other.length) return 0;
  const set = new Set(other);
  return base.filter((t) => set.has(t)).length / base.length;
}

const CASES = [
  { leaf: "light", label: "usage range 1000-100000 (real shape)", data: { usage: { number_range: { minimum: "1000", maximum: "100000" } } } },
  { leaf: "light", label: "sort cheapest (real shape)", data: { sort: { str: { value: "cheapest" } } } },
  { leaf: "light", label: "exchange only (real shape)", data: { exchange: { str: { value: "only-exchanges" } } } },
  { leaf: "electronic-devices", label: "goods-business-type personal (real shape)", data: { "goods-business-type": { repeated_string: { value: ["personal"] } } } },
  { leaf: "light", label: "production_year underscore (fake shape)", data: { production_year: { number_range: { minimum: "1395", maximum: "1405" } } } },
  // Was FAKE on 2026-09-18, REAL on 2026-10-04 - an impossible window is the
  // sharp tripwire: REAL empties the list, FAKE serves the full page again.
  { leaf: "light", label: "production-year impossible window (REAL re-probe 2026-10-04)", data: { "production-year": { number_range: { minimum: "1300", maximum: "1301" } } } },
  { leaf: "light", label: "mileage wrong key (fake shape)", data: { mileage: { number_range: { maximum: "100000" } } } },
  { leaf: "light", label: "price max 100M (control: real)", data: { price: { number_range: { maximum: "100000000" } } } },
  { leaf: "light", label: "bogus key (control: fake)", data: { qwerty_not_a_key: { boolean: { value: true } } } },
  // The filter oracle below advertises `recent_ads` on ROOT, so it is worth a
  // value-level check on a real leaf before anyone sends it.
  { leaf: "light", label: "recent_ads true (oracle-advertised key)", data: { recent_ads: { str: { value: "3h" } } } },
  { leaf: "mobile-phones", label: "recent_ads true on mobile-phones", data: { recent_ads: { str: { value: "3h" } } } },
  { leaf: "mobile-phones", label: "originality fake (REAL 2026-12-18)", data: { originality: { str: { value: "fake" } } } },
  { leaf: "apartment-sell", label: "deed_type multi_page (REAL 2026-12-18)", data: { deed_type: { repeated_string: { value: ["multi_page"] } } } },
  { leaf: "apartment-sell", label: "price_per_square 80-150M (REAL 2026-12-18)", data: { price_per_square: { number_range: { minimum: "80000000", maximum: "150000000" } } } },
  { leaf: "house-villa-rent", label: "parking true (REAL 2026-12-18)", data: { parking: { boolean: { value: true } } } },
];

const out = [];
for (const c of CASES) {
  try {
    const base = await search({}, { leaf: c.leaf });
    await sleep(500);
    const got = await search(c.data, { leaf: c.leaf });
    const keep = overlap(base.tokens, got.tokens);
    const samePage =
      base.tokens.length > 0 &&
      got.tokens.length === base.tokens.length &&
      keep >= 0.99;
    const sameOrder = samePage && got.tokens.every((t, i) => t === base.tokens[i]);
    const verdict =
      base.tokens.length === 0
        ? "INCONCLUSIVE (empty baseline)"
        : got.status === 429 || got.status >= 500
          ? `ERROR (HTTP ${got.status})`
          : got.status >= 400
            ? `REJECTED (HTTP ${got.status})`
            : got.tokens.length === 0
              ? "STRONG (empties list)"
              : samePage
                ? sameOrder
                  ? "FAKE (identical page)"
                  : "REAL (reordered)"
                : "REAL";
    out.push(
      `${c.label}: HTTP ${got.status} base=${base.tokens.length} filtered=${got.tokens.length} keep=${keep.toFixed(2)} -> ${verdict}`
    );
  } catch (e) {
    out.push(`${c.label}: ERROR ${e.message}`);
  }
  await sleep(500);
}

// --- filter oracle ---------------------------------------------------------
// The real endpoint, not a guessed name: the site's own search page requests
// POST /v8/postlist/w/filters, and it answers without a key. Its widget rows
// carry field.key + field.type - the closest thing Divar publishes to a filter
// schema - so it can be diffed against CATEGORY_FILTERS instead of guessed at.
//
// Known limit (verified live 2026-09-20 across several body shapes): it always
// answers for ROOT - base_data.form_data.data.category came back "ROOT" no
// matter what was sent - so this validates root-level keys (price, has-photo,
// districts, recent_ads) and says nothing about any leaf's own keys.
// Category-level truth still comes from the value-level probe above.
async function filterOracle() {
  const r = await fetch(`${BASE}/v8/postlist/w/filters`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({}),
  });
  const j = await r.json().catch(() => null);
  const rows = j?.page?.widget_list ?? [];
  return {
    status: r.status,
    echoed: j?.base_data?.form_data?.data?.category?.str?.value ?? null,
    fields: rows.map((w) => w?.data?.field).filter(Boolean),
  };
}

const { CATEGORY_FILTERS } = await import("../dist/config.js");
const allowedKeys = new Set(Object.values(CATEGORY_FILTERS).flat());
// price and has-photo are not in any leaf allow-list on purpose: they are
// first-class arguments (min/max_price_toman, only_photo) sent whenever asked.
const ROOT_KEYS_WE_SEND = new Set(["price", "has-photo", "districts"]);
const weSend = (k) => allowedKeys.has(k) || ROOT_KEYS_WE_SEND.has(k);
out.push("--- filter oracle: POST /v8/postlist/w/filters ---");
try {
  const o = await filterOracle();
  const keys = o.fields.map((f) => f.key);
  out.push(`HTTP ${o.status} category-echo=${JSON.stringify(o.echoed)} fields=${keys.join(",") || "-"}`);
  for (const f of o.fields) out.push(`  ${f.key} (${f.type}) -> sent by this server: ${weSend(f.key)}`);
  const missed = keys.filter((k) => !weSend(k));
  if (missed.length) {
    out.push(
      `  note: upstream advertises ${missed.join(", ")} at root and no allow-list sends it. ` +
        "Only add a key after a value-level check above shows it changes the list."
    );
  }
} catch (e) {
  out.push(`oracle ERROR ${e.message}`);
}
console.log(out.join("\n"));
