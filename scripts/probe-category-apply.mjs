// Category-apply gate: does a leaf slug actually filter?
//
// Divar answers HTTP 200 whatever you send, so neither the status nor the row
// count proves anything on its own. Two traps make the naive versions of this
// test lie:
//
//   1. A category it does not recognize does NOT echo the unfiltered page - it
//      comes back with ZERO rows. So "keep=0.00" means "it applied" AND "it is
//      gibberish" at the same time, and a token diff alone cannot tell them
//      apart.
//   2. A category that genuinely has no ads right now also returns zero rows.
//
// So the control is part of the gate, and the verdict for a leaf is read
// together with the control:
//
//   control (a slug that cannot exist) must come back EMPTY or identical. If it
//   ever returns a reshaped, non-empty list, the method has broken and every
//   verdict below it is worthless.
//
//   a leaf with rows > 0 and keep < 0.99          -> APPLIED
//   a leaf with rows > 0 and keep >= 0.99         -> IGNORED (identical page)
//   a leaf with rows == 0                         -> EMPTY: unrecognized OR a
//                                                    real category with nothing
//                                                    in it today. Not proof of
//                                                    either. Re-run before you
//                                                    trust it.
//
// Run: node scripts/probe-category-apply.mjs [leaf ...]
// With no arguments it probes the leaves this server has NOT wired yet.
const BASE = "https://api.divar.ir";
const H = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Content-Type": "application/json",
  Origin: "https://divar.ir",
  Referer: "https://divar.ir/",
};
const CITY = "1";
const CONTROL = "zzz-not-a-real-category";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const DEFAULT_LEAVES = [
  "services",
  "personal",
  "community",
  "tools-materials-equipment",
  "cleaning",
  "clothing",
  "ticket",
  "car-and-motor",
];

async function tokens(leaf) {
  const data = leaf ? { category: { str: { value: leaf } } } : {};
  const r = await fetch(`${BASE}/v8/postlist/w/search`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      city_ids: [CITY],
      search_data: { form_data: { data } },
      pagination_data: { "@type": "type.googleapis.com/post_list.PaginationData", page: 1 },
    }),
  });
  const j = await r.json().catch(() => null);
  const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
  return { status: r.status, tokens: rows.map((w) => w.data?.token).filter(Boolean) };
}

// How much of the baseline survives. 1.0 = the filter did nothing. Returns null
// when there is nothing to compare, so an empty page is never printed as
// "keep=1.00", which would read as "identical page" instead of "no rows".
function overlap(base, other) {
  if (!other.length) return null;
  const set = new Set(other);
  return base.filter((t) => set.has(t)).length / base.length;
}
const pct = (k) => (k === null ? "n/a (0 rows)" : k.toFixed(2));

const leaves = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT_LEAVES;
const out = [];

const base = await tokens(null);
out.push(`baseline (no category): HTTP ${base.status}, tokens=${base.tokens.length}`);
if (!base.tokens.length) {
  console.log(out.join("\n") + "\nREFUSING to judge: the baseline itself came back empty.");
  process.exit(1);
}

await sleep(500);
const control = await tokens(CONTROL);
const controlKeep = overlap(base.tokens, control.tokens);
const controlOk = control.tokens.length === 0 || controlKeep >= 0.99;
out.push(
  `control '${CONTROL}': tokens=${control.tokens.length} keep=${pct(controlKeep)} -> ` +
    (controlOk ? "rejected as expected" : "CONTROL FAILED - distrust every verdict below")
);

for (const leaf of leaves) {
  await sleep(500);
  try {
    const got = await tokens(leaf);
    const keep = overlap(base.tokens, got.tokens);
    let verdict;
    if (got.tokens.length === 0) verdict = "EMPTY (unrecognized OR a real category with nothing today - re-run)";
    else if (keep >= 0.99) verdict = "IGNORED (identical page - do not wire this slug)";
    else verdict = "APPLIED (safe to wire)";
    out.push(`${leaf}: HTTP ${got.status} filtered=${got.tokens.length} keep=${pct(keep)} -> ${verdict}`);
  } catch (e) {
    out.push(`${leaf}: ERROR ${e.message}`);
  }
}

console.log(out.join("\n"));
