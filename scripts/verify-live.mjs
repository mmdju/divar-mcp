// Verify the LIVE hosted endpoint speaks MCP correctly.
// Anyone can run this - it only needs Node.js 18+, no install:
//
//   node verify-live.mjs
//
// What it does: lists tools over Streamable HTTP, calls tools/list and
// tools/call for searches (including the 0.11.0 deed_type / price-per-sqm,
// house-villa-rent and phone-originality filters), an ad details read, a
// market_price check, prompts/resources, error paths and a privacy sweep. It
// asserts the honest-data contract (Toman prices, negotiable = null, errors
// shaped as guidance) and compares the version the live service reports with
// the newest release in this repo's CHANGELOG. No install needed - it only
// uses Node's built-in APIs.
import { readFileSync } from "node:fs";

const ENDPOINT = process.env.DIVAR_MCP_URL ?? "https://divar-mcp.mmdju2.workers.dev/mcp";
const HEALTH = ENDPOINT.replace(/\/mcp\/?$/, "/health");
const UA = { "user-agent": "divar-mcp-verify/1.0" };

let id = 1;
async function rpc(method, params = {}) {
  const body = { jsonrpc: "2.0", id: id++, method, params };
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...UA },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  // Streamable HTTP answers as SSE; the JSON payload rides in data: lines.
  const payload = text
    .split("\n")
    .filter((l) => l.startsWith("data:"))
    .map((l) => l.slice(5).trim())
    .filter(Boolean)
    .at(-1) ?? text;
  return JSON.parse(payload);
}

const checks = [];
function check(name, ok, detail = "") {
  checks.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? " - " + detail : ""}`);
}

// A tool result is a JSON card - except when the deployment is older than the
// docs and answers a plain-text "Unknown tool ..." for a tool that shipped
// later. That is exactly the drift this script exists to report, so it must
// fail its own check instead of throwing and cutting the run short: every
// remaining check is still worth reporting in the same pass.
const textOf = (result) => String(result?.content?.[0]?.text ?? "");
const jsonOf = (result) => {
  try {
    return JSON.parse(textOf(result) || "{}");
  } catch {
    return null;
  }
};

async function main() {
  // 0. Handshake.
  const init = await rpc("initialize", {
    protocolVersion: "2024-11-05",
    capabilities: {},
    clientInfo: { name: "verify-live", version: "1.0.0" },
  });
  check("handshake", !!init.result?.serverInfo, init.result?.serverInfo?.name ?? "");

  // 0b. Release drift. A stale build speaks perfectly valid MCP, so every
  // other check here stayed green while the worker ran two releases behind
  // the docs. /health carries the version for exactly this comparison.
  const health = await fetch(HEALTH, { headers: UA }).then((r) => r.json()).catch(() => ({}));
  const live = health.version ?? init.result?.serverInfo?.version ?? "unknown";
  const newest = readFileSync(new URL("../CHANGELOG.md", import.meta.url), "utf8").match(/^## (\d+\.\d+\.\d+)/m)?.[1];
  check(
    "live version matches the newest release in the CHANGELOG",
    !!newest && live === newest,
    `live=${live} changelog=${newest ?? "none"}`
  );

  await rpc("notifications/initialized", {});

  // 1. Tool list: expect the 7 public tools. This assertion is what catches a
  // deployment that lags the docs, so it names every released tool.
  const listed = await rpc("tools/list", {});
  const names = (listed.result?.tools ?? []).map((t) => t.name);
  check("tools/list returns 7 tools", names.length === 7, `${names.length} tools`);
  for (const must of [
    "divar_suggest",
    "search_ads",
    "ad_details",
    "get_ads_batch",
    "compare_ads",
    "find_best_value",
    "market_price",
  ]) {
    check(`tool present: ${must}`, names.includes(must));
  }
  const readonly = (listed.result?.tools ?? []).every((t) => t.annotations?.readOnlyHint === true);
  check("all tools read-only", readonly);

  // 2. Search: compact cards, toman prices, real URLs.
  const search = await rpc("tools/call", {
    name: "search_ads",
    arguments: { query: "پراید", city: "tehran", limit: 3 },
  });
  const sdata = jsonOf(search.result) ?? {};
  const cards = sdata.items ?? [];
  check("search returns items", cards.length > 0, `${cards.length} items`);
  const first = cards[0] ?? {};
  check("honest price (number or negotiable null)", first.price_toman === null || typeof first.price_toman === "number");
  check("card has ad URL", typeof first.url === "string" && first.url.includes("divar.ir/v/"), first.url ?? "");
  check("no phone field anywhere", !/"(phone|mobile|contact_number)"/.test(JSON.stringify(sdata)));

  // 2b. A requested order/filter that Divar cannot honour has to be named, not
  // silently dropped. Divar only sorts inside a category and rejects an exchange
  // filter without one, so both of these are dead on a category-less search - the
  // one thing that must not happen is a card list that looks sorted and is not.
  const unsorted = await rpc("tools/call", {
    name: "search_ads",
    arguments: { query: "پراید", city: "tehran", sort: "cheapest", exchange: "only_exchanges", limit: 3 },
  });
  const udata = jsonOf(unsorted.result) ?? {};
  check(
    "a sort with no category is declined out loud",
    udata.filters_not_applied?.sort === "cheapest" && /was NOT applied/.test(String(udata.sort_note)),
    typeof udata.sort_note === "string" ? udata.sort_note.slice(0, 70) : "no sort_note in the card"
  );
  check(
    "an exchange filter with no category is declined out loud",
    udata.filters_not_applied?.exchange === "only_exchanges" && /was NOT applied/.test(String(udata.exchange_note)),
    typeof udata.exchange_note === "string" ? udata.exchange_note.slice(0, 70) : "no exchange_note in the card"
  );
  const sorted = await rpc("tools/call", {
    name: "search_ads",
    arguments: { query: "موبایل", city: "tehran", category: "mobile-phones", sort: "cheapest", limit: 3 },
  });
  const cdata = jsonOf(sorted.result) ?? {};
  check(
    "a sort that a category can carry is not reported as missing",
    cdata.filters_not_applied === undefined && cdata.sort_note === undefined,
    `items=${(cdata.items ?? []).length}`
  );

  // 2c. 0.11.0 filters must reach upstream, not be disclosed as unapplied.
  const deed = await rpc("tools/call", {
    name: "search_ads",
    arguments: {
      category: "apartment-sell",
      deed_type: ["single_page"],
      max_price_per_sqm_toman: 150000000,
      limit: 2,
    },
  });
  const ddata = jsonOf(deed.result) ?? {};
  check(
    "deed_type + price per sqm answer on the live service",
    Array.isArray(ddata.items) && ddata.items.length > 0 && !ddata.filters_not_applied,
    `items=${(ddata.items ?? []).length}`
  );
  const villaRent = await rpc("tools/call", {
    name: "search_ads",
    arguments: { category: "house-villa-rent", parking: true, limit: 2 },
  });
  const vdata = jsonOf(villaRent.result) ?? {};
  check(
    "house-villa-rent filters answer on the live service",
    Array.isArray(vdata.items) && vdata.items.length > 0 && !vdata.filters_not_applied,
    `items=${(vdata.items ?? []).length}`
  );
  const originality = await rpc("tools/call", {
    name: "search_ads",
    arguments: { category: "mobile-phones", originality: "غیر اصل", limit: 2 },
  });
  const odata = jsonOf(originality.result) ?? {};
  check(
    "phone originality answers on the live service",
    Array.isArray(odata.items) && odata.items.length > 0 && !odata.filters_not_applied,
    `items=${(odata.items ?? []).length}`
  );

  // 3. Details on a real token from search - still no phone.
  if (first.token) {
    const details = await rpc("tools/call", { name: "ad_details", arguments: { token: first.token } });
    const ddata = jsonOf(details.result) ?? {};
    check("details returns url", typeof ddata.url === "string" && ddata.url.includes("divar.ir/v/"));
    check("details has no phone field", !/"(phone|mobile|contact_number)"/.test(JSON.stringify(ddata)));
  }

  // 3b. market_price: its arithmetic and its refusal to be an appraisal.
  if (first.token) {
    const priced = await rpc("tools/call", {
      name: "market_price",
      arguments: { token: first.token, max_sample: 24 },
    });
    const pdata = jsonOf(priced.result);
    check(
      "market_price returns a sample",
      typeof pdata?.sample?.priced_ads === "number",
      pdata?.sample
        ? `priced=${pdata.sample.priced_ads}`
        : `no sample - the live service answered ${JSON.stringify(textOf(priced.result).slice(0, 80))}`
    );
    check(
      "market_price refuses to be Divar's appraisal",
      typeof pdata?.not_an_appraisal === "string" && pdata.not_an_appraisal.includes("not Divar's")
    );
    check("market_price states its comparison term", !!pdata && "comparison_term" in pdata);
  }

  // 4. Dead token: actionable error, not a crash.
  const dead = await rpc("tools/call", { name: "ad_details", arguments: { token: "zzzzzzzz" } });
  check("dead token is error", dead.result?.isError === true || !!dead.error);

  // 5. Unknown tool: named error listing available tools.
  const unknown = await rpc("tools/call", { name: "no_such_tool", arguments: {} });
  const utext = unknown.result?.content?.[0]?.text ?? unknown.error?.message ?? "";
  check("unknown tool names alternatives", utext.includes("search_ads"), utext.slice(0, 60));

  // 6. Prompts and resources are documented surface too - the same drift trap.
  const prompts = await rpc("prompts/list", {}).catch(() => ({}));
  const promptNames = (prompts.result?.prompts ?? []).map((p) => p.name);
  check("prompts/list serves the documented templates", promptNames.includes("compare-ads"), promptNames.join(",") || "none");
  const resources = await rpc("resources/list", {}).catch(() => ({}));
  const uris = (resources.result?.resources ?? []).map((r) => r.uri);
  check("resources/list serves divar://cities", uris.includes("divar://cities"), `${uris.length} resources`);

  // 7. Filter resources speak the caller's parameter names, not raw upstream keys.
  const filterRes = await rpc("resources/read", { uri: "divar://category-filters/apartment-sell" });
  let filterJson = {};
  try {
    filterJson = JSON.parse(filterRes.result?.contents?.[0]?.text ?? "{}");
  } catch {
    filterJson = {};
  }
  check(
    "filter resource carries caller params (deed_type, price per sqm)",
    Array.isArray(filterJson.params) &&
      filterJson.params.includes("deed_type") &&
      filterJson.params.includes("min_price_per_sqm_toman") &&
      filterJson.filter_keys.includes("price_per_square")
  );

  const failed = checks.filter((c) => !c.ok);
  console.log(`\nVERIFY-DONE passed=${checks.length - failed.length} failed=${failed.length}`);
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error("VERIFY-ERROR", err.message);
  process.exitCode = 1;
});
