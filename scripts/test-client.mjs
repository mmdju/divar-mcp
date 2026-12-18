// Spins up the server over stdio and exercises every tool against the live
// API. Run: npm run test:live  (takes ~60s: details are paced deliberately)
//
// Output is kept ASCII-only on purpose: PowerShell redirects and terminals
// mangle Persian, and a smoke test that cannot be read is not a smoke test.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { writeFileSync } from "node:fs";

// Some shells (PowerShell here) swallow a child's stdout, so every line is
// also mirrored to a report file. Pass `--report=<path>` to move it.
const reportArg = process.argv.find((a) => a.startsWith("--report="));
const REPORT = reportArg ? reportArg.slice("--report=".length) : "smoke-report.txt";
const lines = [];
const say = (...parts) => {
  const line = parts.join(" ");
  console.log(line);
  lines.push(line);
};

const transport = new StdioClientTransport({ command: "node", args: ["dist/index.js"] });
const client = new Client({ name: "mcp-smoke", version: "0.1.0" }, { capabilities: {} });
await client.connect(transport);

const { tools } = await client.listTools();
say("TOOLS(" + tools.length + "):", tools.map((t) => t.name).join(", "));

let firstToken = null;
let secondToken = null;

async function call(name, args) {
  const started = Date.now();
  const res = await client.callTool({ name, arguments: args });
  const text = res.content?.[0]?.text || "";
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    /* error text, not JSON */
  }
  const ms = Date.now() - started;
  const summary = [];
  if (parsed) {
    if (Array.isArray(parsed.items)) summary.push(`items=${parsed.items.length}`);
    if (Array.isArray(parsed.picks)) summary.push(`picks=${parsed.picks.length}`);
    if (Array.isArray(parsed.ads)) summary.push(`ads=${parsed.ads.length}`);
    if (parsed.price_toman !== undefined) summary.push(`price=${parsed.price_toman}`);
    if (parsed.returned !== undefined && !summary.some((s) => s.startsWith("items="))) summary.push(`returned=${parsed.returned}`);
    if (parsed.message) summary.push("message");
  } else {
    summary.push(text.slice(0, 90).replace(/\s+/g, " "));
  }
  say(`--- ${name} ${JSON.stringify(args)} isError=${!!res.isError} ${ms}ms ${summary.join(" ")}`);
  return parsed;
}

await call("divar_suggest", { query: "car tehran" });

const r1 = await call("search_ads", { query: "pride", limit: 3 });
firstToken = r1?.items?.[0]?.token ?? null;
secondToken = r1?.items?.[1]?.token ?? null;
say("    first token:", firstToken, "| url:", r1?.items?.[0]?.url ? "present" : "MISSING");

await call("search_ads", { query: "phone", category: "mobile-phones", max_price_toman: 150000000, limit: 3 });
await call("search_ads", { category: "apartment-sell", deed_type: ["single_page"], min_price_per_sqm_toman: 80000000, max_price_per_sqm_toman: 150000000, limit: 3 }); // deed_type + price per sqm
await call("search_ads", { category: "house-villa-rent", parking: true, limit: 2 }); // villa rent filters
await call("search_ads", { category: "office-rent", elevator: true, min_building_age_years: 1, limit: 2 }); // office rent filters
await call("search_ads", { category: "mobile-phones", originality: "غیر اصل", limit: 2 }); // phone originality
await call("search_ads", { category: "apartment-rent", districts: ["68"], limit: 2 }); // district filter (id 68 = Ekhtiyarieh; an English text query like 'apartment' matches no Persian title)
await call("search_ads", { query: "pride", cities: ["tehran", "karaj"], limit: 2 }); // multi-city
await call("search_ads", { query: "car", city: "mashhad", only_video: true, limit: 3 }); // fixed city id + video
await call("search_ads", { query: "audi q4", category: "cars", brand_model: "audi q4", limit: 5 }); // kenar brand_model
await call("search_ads", { query: "galaxy", category: "mobile-phones", brand_model: "galaxy s24", limit: 3 }); // phone model
await call("search_ads", { query: "zzzznotathing", limit: 2 }); // empty path
await call("search_ads", { query: "pride", pages: 2, limit: 5 }); // merged page window
await call("search_ads", { query: "pride", pages: 2, page: 2, limit: 5 }); // usage error: two windows
await call("search_ads", {}); // usage error

// Pagination: page 2 must be a DIFFERENT page than page 1 (Divar re-serves
// page 1 when a page number arrives without continuation data).
const pg1 = await call("search_ads", { query: "pride", limit: 3 });
const pg2 = await call("search_ads", { query: "pride", limit: 3, page: 2 });
const t1 = new Set((pg1?.items ?? []).map((i) => i.token));
const overlaps = (pg2?.items ?? []).filter((i) => t1.has(i.token)).length;
say("    page-2 overlap with page 1:", overlaps, "of", (pg2?.items ?? []).length, overlaps === (pg2?.items ?? []).length ? "REPEATED PAGE 1" : "distinct");

// Filter regression guard: a wired filter must change the returned page, and a
// filter ignored upstream returns the identical token set. Comparing the whole
// page rather than one token matters: a single token that happens to survive
// the filter made this guard report "IGNORED" for a filter that works.
const filterPage = async (extra) =>
  new Set(((await call("search_ads", { category: "apartment-rent", limit: 10, ...extra }))?.items ?? []).map((i) => i.token));
const samePage = (a, b) => a.size > 0 && a.size === b.size && [...a].every((t) => b.has(t));
const unfiltered = await filterPage({});
const districtFiltered = await filterPage({ districts: ["68"] });
const parkingFiltered = await filterPage({ parking: true });
say(
  "    district filter changes the page:", samePage(unfiltered, districtFiltered) ? "NO - IGNORED" : "yes",
  "| parking filter changes the page:", samePage(unfiltered, parkingFiltered) ? "NO - IGNORED" : "yes"
);

if (firstToken) {
  await call("ad_details", { token: firstToken });
  await call("ad_details", { token: "!!" }); // usage error
  if (secondToken) {
    await call("get_ads_batch", { tokens: [firstToken, secondToken, "dead00"] });
    await call("compare_ads", { tokens: [firstToken, secondToken] });
  }
  // "Is this price normal?" - the sample arithmetic has to survive the live API.
  await call("market_price", { token: firstToken, max_sample: 24 });
}
await call("market_price", { category: "mobile-phones", city: "tehran", query: "iphone", max_sample: 24 });
await call("market_price", {}); // usage error

await call("find_best_value", { query: "pride", budget_toman: 500000000, limit: 2 });
await call("find_best_value", { query: "pride", budget_toman: 1000000, limit: 2 }); // too low
await call("find_best_value", { query: "pride", budget_toman: 0 }); // usage error

await client.close();
say("SMOKE-DONE");
writeFileSync(REPORT, lines.join("\n") + "\n", "utf8");
console.log("report:", REPORT);
