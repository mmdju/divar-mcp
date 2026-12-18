// MCP resources capability: read-only reference data.
// City ids and per-category filter keys were previously stuffed into every
// divar_suggest response; as resources, clients that support discovery can
// read them on demand and the suggest payload stays lean.
//
// These read the vendored taxonomy, not the old 36-city alias table: the
// resource is the place an agent goes for "everything I can search", so it has
// to be everything. divar_suggest keeps a short list because a tool response
// has to stay small, and says so.
import { CATEGORY_ALIASES, CATEGORY_FILTERS, callerFiltersByLeaf, callerParamsForLeaf } from "./config.js";
import { UpstreamError } from "./http.js";
import { CATEGORY_BY_SLUG, CITY_BY_ID, PROVINCE_BY_ID } from "./taxonomy.js";

// All cities as the three shapes an agent may need: id -> slug, slug -> id, and
// Persian name -> id (the shape user wording arrives in) - plus the provinces,
// which are valid search scopes in their own right (a province id answers with
// a page spanning its cities) but are NOT cities and must not be counted as one.
function cityTables(): {
  by_id: Record<string, string>;
  by_slug: Record<string, string>;
  by_name_fa: Record<string, string>;
  provinces: Record<string, { id: string; slug: string }>;
} {
  const by_id: Record<string, string> = {};
  const by_slug: Record<string, string> = {};
  const by_name_fa: Record<string, string> = {};
  for (const city of CITY_BY_ID.values()) {
    by_id[city.id] = city.slug;
    by_slug[city.slug] = city.id;
    if (city.name) by_name_fa[city.name] = city.id;
  }
  const provinces: Record<string, { id: string; slug: string }> = {};
  for (const p of PROVINCE_BY_ID.values()) provinces[p.name] = { id: p.id, slug: p.slug };
  return { by_id, by_slug, by_name_fa, provinces };
}

export interface ResourceDef {
  uri: string;
  name: string;
  title: string;
  description: string;
  mimeType: "application/json";
  read: () => string;
}

// divar://cities - english slug -> id, plus the Persian names as a second
// resource so agents can map user wording either way.
export const RESOURCES: ResourceDef[] = [
  {
    uri: "divar://cities",
    name: "cities",
    title: "Divar city ids (all of them)",
    description:
      "Every city AND province search_ads accepts: city id -> Latin slug, slug -> id, and Persian name -> id, " +
      "plus `provinces` (name -> {id, slug}) - a province id searches its whole area. " +
      "The id is what the `city`/`cities` parameters take; so is the slug or the Persian name.",
    mimeType: "application/json",
    read: () => JSON.stringify(cityTables(), null, 2),
  },
  {
    uri: "divar://cities-fa",
    name: "cities-fa",
    title: "Divar city names (Persian)",
    description: "Persian name -> numeric city id, for mapping user wording directly (same data as divar://cities, one shape).",
    mimeType: "application/json",
    read: () => JSON.stringify(cityTables().by_name_fa, null, 2),
  },
  {
    uri: "divar://categories",
    name: "categories",
    title: "Divar category tree",
    description:
      "The whole category tree: slug -> { name (Persian), parent, depth }. These slugs are what the `category` " +
      "parameter takes; a slug not in here is named in filters_not_applied and never sent upstream.",
    mimeType: "application/json",
    read: () => {
      const out: Record<string, { name: string; parent: string | null; depth: number }> = {};
      for (const c of CATEGORY_BY_SLUG.values()) {
        let depth = 0;
        let node: { parent: string | null } | undefined = c;
        while (node?.parent && depth < 12) {
          depth++;
          node = CATEGORY_BY_SLUG.get(node.parent);
        }
        out[c.slug] = { name: c.name, parent: c.parent, depth };
      }
      return JSON.stringify(out, null, 2);
    },
  },
  {
    uri: "divar://category-filters",
    name: "category-filters",
    title: "Divar per-category filters",
    description:
      "Two views of the same table: `params` lists the search_ads parameter names each category honours (caller-facing, " +
      "the names to copy into a tool call); `upstream_keys` lists the Divar filter keys those parameters send, for debugging.",
    mimeType: "application/json",
    read: () => JSON.stringify(
      { params: callerFiltersByLeaf(), upstream_keys: CATEGORY_FILTERS },
      null,
      2
    ),
  },
  // One resource per known category, so plain listResources discovery finds
  // the small read too (divar://category-filters/{slug}).
  ...Object.entries(CATEGORY_FILTERS).map(([slug, keys]) => ({
    uri: `divar://category-filters/${slug}`,
    name: `category-filters-${slug}`,
    title: `Filters: ${slug}`,
    description: `search_ads parameters the '${slug}' category honours: ${callerParamsForLeaf(slug).join(", ")}.`,
    mimeType: "application/json" as const,
    read: () => JSON.stringify({ category: slug, params: callerParamsForLeaf(slug), filter_keys: keys }, null, 2),
  })),
];

// divar://category-filters/{slug} - the keys of one category, for clients
// that want a single small read instead of the whole table.
export function readResource(uri: string): string {
  const exact = RESOURCES.find((r) => r.uri === uri);
  if (exact) return exact.read();
  // Unlisted category slug: still resolved here, with a clear error naming
  // what does exist when it is not a known category.
  const m = /^divar:\/\/category-filters\/(.+)$/.exec(uri);
  if (m) {
    const requested = m[1];
    const target = CATEGORY_ALIASES[requested] ?? requested;
    const keys = CATEGORY_FILTERS[target];
    if (!keys) {
      throw new UpstreamError(
        `No filter keys for category '${requested}'. Known: ${Object.keys(CATEGORY_FILTERS).join(", ")} (aliases: ${Object.keys(CATEGORY_ALIASES).join(", ")}).`,
        "usage"
      );
    }
    return JSON.stringify(
      {
        category: requested,
        ...(target !== requested ? { canonical: target } : {}),
        params: callerParamsForLeaf(requested),
        filter_keys: keys,
      },
      null,
      2
    );
  }
  throw new UpstreamError(
    `Unknown resource '${uri}'. Available: ${RESOURCES.map((r) => r.uri).join(", ")}.`,
    "usage"
  );
}
