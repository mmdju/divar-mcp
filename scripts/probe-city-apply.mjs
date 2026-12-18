// City-apply gate: does a city id actually narrow the search?
//
// A token diff CANNOT answer this, and the first version of this script got it
// wrong because of it. Divar answers a city id it does not know with HTTP 200
// and a NATIONWIDE list, so a bogus id looks exactly as "different from tehran"
// as a real small city does (keep=0.00 for both - measured, not assumed). The
// control failed loudly, which is the only reason the mistake was caught.
//
// The signal that does work is semantic: every POST_ROW carries the ad's own
// `action.payload.web_info.city_persian`, so a real city id comes back with all
// rows from that one city, and a bogus id comes back with rows from many.
//
//   real id  -> distinctCitiesInRows == 1 and the name matches the requested city
//   bogus id -> distinctCitiesInRows > 1 (a nationwide page)
//
// The bogus-id control is still part of the gate: if it ever returns a single
// city, this method has broken and every verdict below it is worthless.
//
// Run: node scripts/probe-city-apply.mjs [id ...]
// With no arguments it picks three real cities this server does NOT know yet.
const BASE = "https://api.divar.ir";
const H = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Content-Type": "application/json",
  Origin: "https://divar.ir",
  Referer: "https://divar.ir/",
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function byCity(id) {
  const r = await fetch(`${BASE}/v8/postlist/w/search`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      city_ids: [id],
      search_data: { form_data: { data: {} } },
      pagination_data: { "@type": "type.googleapis.com/post_list.PaginationData", page: 1 },
    }),
  });
  const j = await r.json().catch(() => null);
  const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
  const cities = rows
    .map((w) => w.data?.action?.payload?.web_info?.city_persian)
    .filter(Boolean);
  return { status: r.status, rows: rows.length, distinct: [...new Set(cities)] };
}

// The ids this server ships today (config.ts CITIES), so "not known yet" is a
// fact rather than a guess.
const KNOWN = new Set([
  "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14",
  "15", "16", "17", "18", "19", "20", "21", "22", "24", "25", "27", "28", "31",
  "32", "34", "35", "36", "38", "39", "663", "664", "1747",
]);

const allCities = await fetch(`${BASE}/v8/places/cities`, { headers: H })
  .then((r) => r.json())
  .then((j) => j.cities ?? [])
  .catch(() => []);
const nameById = new Map(allCities.map((c) => [String(c.id), c.name]));

let targets = process.argv.slice(2);
if (!targets.length) {
  if (!allCities.length) {
    console.log("Could not read /v8/places/cities - pass city ids as arguments instead.");
    process.exit(1);
  }
  const fresh = allCities.filter((c) => !KNOWN.has(String(c.id)));
  // Spread the picks out instead of taking the first three, which are all
  // alphabetically adjacent and likely all tiny.
  targets = [fresh[0], fresh[Math.floor(fresh.length / 2)], fresh[fresh.length - 1]]
    .filter(Boolean)
    .map((c) => String(c.id));
  console.log(`picked unknown cities: ${targets.join(", ")}`);
}

const out = [];

// Control first: an id that cannot exist must behave like a known-bad id.
const control = await byCity("99999999");
const controlOk = control.distinct.length > 1;
out.push(
  `control (id 99999999): rows=${control.rows} distinctCities=${control.distinct.length} -> ` +
    (controlOk
      ? "nationwide fallout as expected (control passes)"
      : "CONTROL FAILED - a bogus id behaved like a real city; distrust every verdict below")
);

for (const id of targets) {
  await sleep(500);
  try {
    const got = await byCity(id);
    const wanted = nameById.get(String(id)) ?? null;
    const single = got.distinct.length === 1;
    const matches = single && (!wanted || got.distinct[0] === wanted);
    let verdict;
    if (got.rows === 0) verdict = "NO ADS TODAY (cannot tell applied from unrecognized - re-run)";
    else if (single && matches) verdict = `APPLIED (every row is '${got.distinct[0]}')`;
    else if (single) verdict = `IGNORED (every row is '${got.distinct[0]}' but id ${id} is '${wanted}' - wrong city)`;
    else verdict = `IGNORED (rows from ${got.distinct.length} cities - this id did nothing)`;
    out.push(`city ${id} (${wanted ?? "unknown"}): HTTP ${got.status} rows=${got.rows} -> ${verdict}`);
  } catch (e) {
    out.push(`city ${id}: ERROR ${e.message}`);
  }
}

console.log(out.join("\n"));
