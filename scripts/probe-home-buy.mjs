// Focused value-level probe for home-BUY leaves.
// Diffs candidate filter keys against the baseline (token overlap) so only
// keys that provably narrow results get wired. Mirrors probe-filters.mjs.
// Run: node scripts/probe-home-buy.mjs
const API = "https://api.divar.ir";
const H = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Content-Type": "application/json",
  Origin: "https://divar.ir",
  Referer: "https://divar.ir/",
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function search(data, leaf, cityIds = ["1"]) {
  const payload = { ...data, category: { str: { value: leaf } } };
  const r = await fetch(`${API}/v8/postlist/w/search`, {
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
function overlap(base, other) {
  if (!base.length || !other.length) return other.length ? 0 : 1;
  const set = new Set(other);
  return base.filter((t) => set.has(t)).length / base.length;
}

// Leaves confirmed from the Kenar category tree (2026-09-19).
const LEAVES = ["apartment-sell", "house-villa-sell", "residential-sell", "commercial-sell", "office-sell", "shop-sell", "plot-old"];

// Candidate keys. size/rooms/parking/elevator/warehouse/balcony/business-type/sort
// are the ones apartment-rent already honours; price is the control (always real).
const CANDIDATES = [
  { label: "size 100-99999 sqm", data: { size: { number_range: { minimum: "100", maximum: "99999" } } } },
  { label: "rooms = سه (3)", data: { rooms: { repeated_string: { value: ["سه"] } } } },
  { label: "parking = true", data: { parking: { boolean: { value: true } } } },
  { label: "elevator = true", data: { elevator: { boolean: { value: true } } } },
  { label: "warehouse = true", data: { warehouse: { boolean: { value: true } } } },
  { label: "balcony = true", data: { balcony: { boolean: { value: true } } } },
  { label: "business-type personal", data: { "business-type": { repeated_string: { value: ["personal"] } } } },
  { label: "sort cheapest", data: { sort: { str: { value: "cheapest" } } } },
  { label: "price max 5e9 (CONTROL real)", data: { price: { number_range: { maximum: "5000000000" } } } },
  { label: "bogus key (CONTROL fake)", data: { qwerty_not_a_key: { boolean: { value: true } } } },
];

const out = [];
for (const leaf of LEAVES) {
  let base;
  try {
    base = await search({}, leaf);
  } catch (e) {
    out.push(`\n### ${leaf}: baseline ERROR ${e.message}`);
    continue;
  }
  await sleep(350);
  if (base.status !== 200 || base.tokens.length === 0) {
    out.push(`\n### ${leaf}: no ads (HTTP ${base.status}, ${base.tokens.length}) - skip`);
    continue;
  }
  out.push(`\n### ${leaf}: baseline ${base.tokens.length} tokens`);
  for (const c of CANDIDATES) {
    try {
      const got = await search(c.data, leaf);
      const keep = overlap(base.tokens, got.tokens);
      const verdict = keep >= 0.99 ? "FAKE (ignored)" : got.tokens.length === 0 ? "STRONG (empties)" : "REAL";
      out.push(`   ${c.label}: filtered=${got.tokens.length} keep=${keep.toFixed(2)} -> ${verdict}`);
    } catch (e) {
      out.push(`   ${c.label}: ERROR ${e.message}`);
    }
    await sleep(350);
  }
}
console.log(out.join("\n"));
