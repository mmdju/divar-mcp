// The surface an agent actually reads: the server instructions it gets at
// initialize, each tool's description, and each parameter's description. None of
// it is code, so no other test could catch it drifting - and it did drift: the
// instructions claimed "no sorting exists" months after `sort` shipped, and never
// mentioned market_price at all, while divar_suggest advertised "36 city ids"
// long after the real 1177 were vendored. An agent that believes those lines
// picks the wrong tool or drops a parameter it has.
import test from "node:test";
import assert from "node:assert/strict";
import { TOOLS } from "../dist/tools.js";
import { INSTRUCTIONS, VERSION } from "../dist/server.js";
import { CATEGORY_COUNT, CITY_COUNT } from "../dist/taxonomy.js";

// The routing an agent has to be able to work out from the copy alone.
const ROUTES = {
  divar_suggest: ["search_ads"],
  search_ads: ["find_best_value", "market_price"],
  ad_details: ["get_ads_batch", "market_price"],
  get_ads_batch: ["compare_ads"],
  compare_ads: ["market_price"],
  find_best_value: ["market_price"],
  market_price: ["find_best_value", "search_ads"],
};

// Claims that were once true and are not any more. Each one cost an agent a
// wrong decision, which is why they are forbidden rather than merely absent.
const STALE = [
  /36 cities/i,
  /36 city/i,
  /no sorting/i,
  /\bsix tools\b/i,
  /\b6 tools\b/i,
  // Only cities are refused outright; an unknown category is disclosed and the
  // search runs without it. The combined claim cost an agent a wrong retry.
  /unknown category slug or city is refused/i,
];

test("the initialize instructions name every tool, including the newest", () => {
  assert.ok(INSTRUCTIONS.length > 400, "instructions must actually say something");
  for (const t of TOOLS) {
    assert.ok(INSTRUCTIONS.includes(t.name), `instructions never mention ${t.name}`);
  }
});

test("the instructions quote the real taxonomy, not a remembered one", () => {
  assert.ok(INSTRUCTIONS.includes(String(CATEGORY_COUNT)), `instructions must carry ${CATEGORY_COUNT} categories`);
  assert.ok(INSTRUCTIONS.includes(String(CITY_COUNT)), `instructions must carry ${CITY_COUNT} cities`);
});

test("the instructions tell the truth about unknown input", () => {
  // The distinction is the whole point: a wrong CITY would search the wrong
  // place, so it is refused with matches; a wrong CATEGORY is disclosed and
  // searched broadly, which is a different (and honest) contract.
  assert.match(INSTRUCTIONS, /unknown city is refused/i);
  assert.match(INSTRUCTIONS, /unknown category slug is named in filters_not_applied/i);
});

test("no agent-facing copy repeats a claim that stopped being true", () => {
  const surfaces = [["INSTRUCTIONS", INSTRUCTIONS]];
  for (const t of TOOLS) {
    surfaces.push([`${t.name}.description`, t.description]);
    for (const [k, v] of Object.entries(t.inputSchema?.properties ?? {})) {
      if (v.description) surfaces.push([`${t.name}.${k}`, v.description]);
    }
  }
  for (const [label, text] of surfaces) {
    for (const re of STALE) {
      assert.doesNotMatch(text, re, `${label} still claims ${re}`);
    }
  }
  // The server itself is keyless - say so the way the instructions do.
  assert.match(INSTRUCTIONS, /Read-only, no API key needed/);
});

test("every tool description routes to its siblings", () => {
  for (const t of TOOLS) {
    const expected = ROUTES[t.name];
    assert.ok(expected, `${t.name} has no declared route in this gate`);
    for (const peer of expected) {
      assert.ok(
        t.description.includes(peer),
        `${t.name} must name ${peer} in its description so an agent can route`
      );
    }
  }
  // Every tool is reachable from at least one description: a tool nothing points
  // to is a tool agents do not call.
  for (const t of TOOLS) {
    const named = TOOLS.some((o) => o.name !== t.name && o.description.includes(t.name)) || INSTRUCTIONS.includes(t.name);
    assert.ok(named, `${t.name} is not mentioned anywhere an agent reads`);
  }
});

test("every parameter is typed and described", () => {
  for (const t of TOOLS) {
    const props = t.inputSchema?.properties ?? {};
    assert.ok(Object.keys(props).length > 0, `${t.name} declares no parameters`);
    for (const [name, spec] of Object.entries(props)) {
      assert.ok(spec.type || spec.enum || spec.anyOf, `${t.name}.${name} has no type`);
      assert.ok(
        typeof spec.description === "string" && spec.description.length >= 8,
        `${t.name}.${name} needs a real description (got ${JSON.stringify(spec.description)})`
      );
    }
  }
});

test("parameter descriptions say what unit or shape they expect", () => {
  // A description that does not state a unit is how "price: 500" (Rial? Toman?)
  // becomes a wrong search. Sampled, because not every param has a unit.
  const priceParams = ["min_price_toman", "max_price_toman", "min_credit_toman", "max_rent_toman"];
  const search = TOOLS.find((t) => t.name === "search_ads");
  for (const p of priceParams) {
    const spec = search.inputSchema.properties[p];
    assert.ok(spec, `search_ads lost ${p}`);
    assert.match(spec.description, /Toman/, `${p} must say the unit is Toman`);
  }
});

test("the whole surface still fits an agent's context", () => {
  const total = TOOLS.reduce((n, t) => n + t.description.length, 0) + INSTRUCTIONS.length;
  assert.ok(total < 8000, `tool copy is ${total} chars - trim it instead of pushing context out`);
  for (const t of TOOLS) {
    assert.ok(t.description.length < 2000, `${t.name}'s description is ${t.description.length} chars`);
  }
  assert.ok(VERSION.length > 0);
});
