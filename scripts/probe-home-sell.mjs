// Value-level probe for the building-fact family on the SELL leaves.
// The rent leaf has carried these since 2026-10-04; building-age and floor
// started reshaping apartment-sell too (2026-11-13), so every sibling key is
// re-tested before anything is wired.
//
// Method: two DISJOINT windows per key. If the key is honoured upstream, the
// two windows answer two different ad sets (low A-vs-B overlap). If it is
// silently ignored, both windows return the same page as the base
// (keep ~1.00). HTTP 400 means the leaf rejects the key outright. A
// status-code check alone proves nothing - unknown keys are ignored with a
// 200, which is why the overlap decides.
//
// Pacing: 1200ms between requests, the same lane the server itself uses.
// Run: node scripts/probe-home-sell.mjs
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
  return { status: r.status, tokens: rows.map((w) => w.data?.token).filter(Boolean) };
}
function overlap(a, b) {
  if (!a.length || !b.length) return b.length || a.length ? 0 : 1;
  const set = new Set(b);
  return a.filter((t) => set.has(t)).length / Math.min(a.length, set.size);
}

const LEAVES = process.argv[2] ? [process.argv[2]] : ["apartment-sell", "house-villa-sell", "residential-sell", "residential-rent"];

// Two windows that cannot both be true for one ad. A key that answers both
// windows with the same page is decorative.
const PAIRS = [
  { key: "building-age", a: { "building-age": { number_range: { minimum: "0", maximum: "1" } } }, b: { "building-age": { number_range: { minimum: "25", maximum: "30" } } } },
  { key: "floor", a: { floor: { number_range: { minimum: "-3", maximum: "-1" } } }, b: { floor: { number_range: { minimum: "8" } } } },
  { key: "floors_count", a: { floors_count: { number_range: { minimum: "1", maximum: "2" } } }, b: { floors_count: { number_range: { minimum: "10", maximum: "12" } } } },
  { key: "unit_per_floor", a: { unit_per_floor: { number_range: { minimum: "1", maximum: "1" } } }, b: { unit_per_floor: { number_range: { minimum: "5", maximum: "8" } } } },
  { key: "rebuilt", a: { rebuilt: { boolean: { value: true } } }, b: { rebuilt: { boolean: { value: false } } } },
  { key: "toilet", a: { toilet: { str: { value: "squat" } } }, b: { toilet: { str: { value: "seat" } } } },
  { key: "building_direction", a: { building_direction: { repeated_string: { value: ["north"] } } }, b: { building_direction: { repeated_string: { value: ["south"] } } } },
  { key: "cooling_system", a: { cooling_system: { repeated_string: { value: ["air_conditioner"] } } }, b: { cooling_system: { repeated_string: { value: ["water_cooler"] } } } },
  { key: "heating_system", a: { heating_system: { repeated_string: { value: ["shoofaj"] } } }, b: { heating_system: { repeated_string: { value: ["fireplace"] } } } },
  { key: "floor_type", a: { floor_type: { repeated_string: { value: ["ceramic"] } } }, b: { floor_type: { repeated_string: { value: ["carpet"] } } } },
  { key: "warm_water_provider", a: { warm_water_provider: { repeated_string: { value: ["package"] } } }, b: { warm_water_provider: { repeated_string: { value: ["powerhouse"] } } } },
];

const out = [];
for (const leaf of LEAVES) {
  const base = await search({}, leaf);
  await sleep(1200);
  out.push(`\n### ${leaf}: baseline HTTP ${base.status}, ${base.tokens.length} tokens`);
  if (base.status !== 200 || base.tokens.length === 0) { out.push("   (skip - no baseline)"); continue; }
  for (const p of PAIRS) {
    const A = await search(p.a, leaf);
    await sleep(1200);
    const B = await search(p.b, leaf);
    await sleep(1200);
    const ab = overlap(A.tokens, B.tokens);
    let verdict;
    if (A.status >= 400 || B.status >= 400) verdict = `REJECTED (HTTP ${A.status}/${B.status})`;
    else if (ab <= 0.30) verdict = "REAL (windows disjoint)";
    else if (ab >= 0.85) verdict = "IGNORED (same page for both windows)";
    else verdict = "GRAY (narrow the windows)";
    out.push(`   ${p.key.padEnd(22)} A=${A.status}/${A.tokens.length} B=${B.status}/${B.tokens.length} A-vs-B=${ab.toFixed(2)} -> ${verdict}`);
  }
}
console.log(out.join("\n"));
