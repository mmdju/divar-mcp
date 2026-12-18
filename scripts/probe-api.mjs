// Maps the live Divar API: verifies every endpoint/field this server relies
// on, so a silent upstream change shows up here first. Run: npm run probe
const BASE = "https://api.divar.ir";
const H = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  "Content-Type": "application/json",
  Origin: "https://divar.ir",
  Referer: "https://divar.ir/",
};
const out = [];
const search = (data, label) =>
  fetch(`${BASE}/v8/postlist/w/search`, {
    method: "POST",
    headers: H,
    body: JSON.stringify({
      city_ids: ["1"],
      search_data: { form_data: { data } },
      pagination_data: { "@type": "type.googleapis.com/post_list.PaginationData", page: 1 },
    }),
  })
    .then(async (r) => {
      const j = await r.json().catch(() => null);
      const rows = (j?.list_widgets ?? []).filter((w) => (w.widget_type || "").includes("POST"));
      out.push(`${label}: HTTP ${r.status}, rows=${rows.length}`);
      return rows;
    });

const rows = await search({}, "baseline search");
const tok = rows[0]?.data?.token;
out.push(`first token: ${tok ?? "NONE"}`);
if (tok) {
  const d = await fetch(`${BASE}/v8/posts-v2/web/${tok}`, { headers: H });
  const j = await d.json().catch(() => null);
  out.push(`details: HTTP ${d.status}, sections=${(j?.sections ?? []).length}`);
  out.push(`section names: ${(j?.sections ?? []).map((s) => s.section_name).join(",")}`);
}
const dist = await fetch(`${BASE}/v8/places/cities/1/districts`, { headers: H });
out.push(`districts tehran: HTTP ${dist.status}, bytes=${(await dist.text()).length}`);
console.log(out.join("\n"));
