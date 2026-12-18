// Disambiguation probe: for every (leaf, key) pair, print the HTTP status of
// the FILTERED request alongside the token overlap. This separates two cases
// that both yield filtered=0 tokens:
//   HTTP 400 "invalid filter" -> key is NOT valid for this leaf (do not wire)
//   HTTP 200 with 0 rows      -> key IS valid, the value just emptied page 1
// A truly ignored key returns HTTP 200 with the IDENTICAL page (keep=1.00),
// which is the bogus-control signature.
// Run: node scripts/probe-home-buy-status.mjs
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
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch { /* html/error */ }
  const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
  return { status: r.status, tokens: rows.map((w) => w.data?.token).filter(Boolean), snippet: text.slice(0, 80) };
}
function overlap(base, other) {
  if (!base.length || !other.length) return other.length ? 0 : 1;
  const set = new Set(other);
  return base.filter((t) => set.has(t)).length / base.length;
}

const LEAVES = ["apartment-sell", "house-villa-sell", "residential-sell", "commercial-sell", "office-sell", "shop-sell", "plot-old"];
const CANDIDATES = [
  { key: "size", data: { size: { number_range: { minimum: "100", maximum: "99999" } } } },
  { key: "rooms", data: { rooms: { repeated_string: { value: ["سه"] } } } },
  { key: "parking", data: { parking: { boolean: { value: true } } } },
  { key: "elevator", data: { elevator: { boolean: { value: true } } } },
  { key: "warehouse", data: { warehouse: { boolean: { value: true } } } },
  { key: "balcony", data: { balcony: { boolean: { value: true } } } },
  { key: "business-type", data: { "business-type": { repeated_string: { value: ["personal"] } } } },
  { key: "sort", data: { sort: { str: { value: "cheapest" } } } },
  { key: "price", data: { price: { number_range: { maximum: "5000000000" } } } },
  { key: "BOGUS", data: { qwerty_not_a_key: { boolean: { value: true } } } },
];

const out = [];
for (const leaf of LEAVES) {
  const base = await search({}, leaf);
  await sleep(300);
  out.push(`\n### ${leaf}: baseline HTTP ${base.status}, ${base.tokens.length} tokens`);
  if (base.status !== 200 || base.tokens.length === 0) { out.push("   (skip - no baseline)"); continue; }
  for (const c of CANDIDATES) {
    const got = await search(c.data, leaf);
    const keep = overlap(base.tokens, got.tokens);
    // Verdict using BOTH status and overlap:
    //  - 400/4xx  => key rejected for this leaf
    //  - 200 & keep>=0.99 & same count => ignored (bogus signature)
    //  - 200 & (keep<0.99 || count 0)  => key honoured
    let verdict;
    if (got.status >= 400) verdict = `REJECTED (HTTP ${got.status})`;
    else if (keep >= 0.99 && got.tokens.length === base.tokens.length) verdict = "IGNORED (identical page)";
    else if (got.tokens.length === 0) verdict = "VALID-but-empty (200, 0 rows)";
    else verdict = "REAL";
    out.push(`   ${c.key.padEnd(14)} HTTP ${got.status} filtered=${got.tokens.length} keep=${keep.toFixed(2)} -> ${verdict}`);
    await sleep(300);
  }
}
console.log(out.join("\n"));
