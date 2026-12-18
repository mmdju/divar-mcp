// Seller-filter probe. Divar rejects a key it does not know for a leaf with
// HTTP 400 "invalid filter", and rejects a bad OPTION on a known key with
// "not a valid option" - so both the key and its values can be read off the
// response instead of guessed. A key that answers 200 with the IDENTICAL page
// is being ignored (the bogus-control signature).
//
// This is what wired `business-type` onto the car leaf and proved that cars
// have no store option at all. Run: node scripts/probe-seller-type.mjs
const BASE = "https://api.divar.ir";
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
  const r = await fetch(`${BASE}/v8/postlist/w/search`, {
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
  try {
    j = JSON.parse(text);
  } catch {
    /* HTML block page */
  }
  const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
  return {
    status: r.status,
    tokens: rows.map((w) => w.data?.token).filter(Boolean),
    message: j?.message ?? null,
  };
}

function overlap(base, other) {
  if (!base.length || !other.length) return other.length ? 0 : 1;
  const set = new Set(other);
  return base.filter((t) => set.has(t)).length / base.length;
}

// (leaf, key, option) triples to check. The bogus control must come back
// "ignored" (identical page) or the probe itself is broken.
const CASES = [
  ["light", "business-type", "personal"],
  ["light", "business-type", "real-estate-business"],
  ["light", "business-type", "marketplace"],
  ["light", "goods-business-type", "personal"],
  ["light", "qwerty_not_a_key", "personal"],
  ["mobile-phones", "goods-business-type", "personal"],
  ["mobile-phones", "goods-business-type", "marketplace"],
  ["mobile-phones", "business-type", "personal"],
  ["electronic-devices", "goods-business-type", "personal"],
  ["electronic-devices", "goods-business-type", "marketplace"],
  ["apartment-rent", "business-type", "personal"],
  ["apartment-rent", "business-type", "real-estate-business"],
  ["apartment-rent", "goods-business-type", "personal"],
  ["apartment-sell", "business-type", "personal"],
];

const leaves = [...new Set(CASES.map(([leaf]) => leaf))];
const baselines = new Map();
for (const leaf of leaves) {
  baselines.set(leaf, await search({}, leaf));
  await sleep(400);
}

const out = [];
for (const [leaf, key, option] of CASES) {
  const base = baselines.get(leaf);
  const got = await search({ [key]: { repeated_string: { value: [option] } } }, leaf);
  const keep = overlap(base.tokens, got.tokens);
  let verdict;
  if (got.status >= 400) verdict = `REJECTED(HTTP ${got.status}: ${got.message ?? "?"})`;
  else if (keep >= 0.99 && got.tokens.length === base.tokens.length) verdict = "IGNORED (identical page)";
  else if (got.tokens.length === 0) verdict = "VALID-but-empty";
  else verdict = "REAL";
  out.push(
    `${leaf.padEnd(18)} ${key.padEnd(20)} [${option.padEnd(20)}] base=${base.tokens.length} f=${got.tokens.length} keep=${keep.toFixed(2)} -> ${verdict}`
  );
  await sleep(400);
}
console.log(out.join("\n"));
