// Shared MCP server factory: used by index.ts (Node transports) and
// worker.ts (Workers). No node: imports here - must stay portable.
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { CATEGORY_COUNT, CITY_COUNT } from "./taxonomy.js";
import { READ_ONLY, TOOLS } from "./tools.js";
import { PROMPTS, getPrompt } from "./prompts.js";
import { RESOURCES, readResource } from "./resources.js";
import { UpstreamError } from "./http.js";

export const VERSION = "0.11.0";

// Server-level guidance: cheaper than repeating it in every tool description,
// and it steers the agent before it picks a tool at all. It is the first thing
// an agent reads, so it has to name every tool AND stay true: the line about
// sorting used to claim no sort existed months after `sort` shipped, and the
// newest tool was missing entirely. tests/agent-surface.test.mjs gates both.
export const INSTRUCTIONS = [
  "Divar (Iran's largest classifieds) ad intelligence. Read-only, no API key needed.",
  "All prices are in Toman; negotiable ads have price_toman null, never 0. A price field holding \"۱,۰۰۰ تومان\" is " +
  "not an asking price but a placeholder (نقد و اقساط / تماس بگیرید): every such price carries price_is_placeholder " +
  "and price_note saying why.",
  "Pick the entry point: divar_suggest when wording is vague or you need a category/city id,",
  "search_ads to browse listings, ad_details for one ad, get_ads_batch for a shortlist,",
  "compare_ads to compare 2-5 ads and see what actually differs, find_best_value for any question",
  "with a budget or the word 'best', market_price to ask whether one ad's price is normal.",
  `Everything Divar has is addressable: ${CATEGORY_COUNT} categories and ${CITY_COUNT} cities, and divar_suggest finds the ids.`,
  "An unknown city is refused with real matches; an unknown category slug is named in filters_not_applied",
  "and searched without a filter - unless it was the only search term, when the refusal names it.",
  "Search accepts English, Persian or id city names, up to 5 at once.",
  "Search supports sort (newest | cheapest | most_expensive), exchange filters and seller_type",
  "(personal | shop for goods and cars - shop means نمایشگاه there -, personal | real-estate-business for property). It does NOT",
  "support urgent-only search, and only_photo/only_video filter the fetched page. For a wider window of one",
  "search, pass pages (up to 5, merged) instead of repeating page+1 calls.",
  "Cards carry badges ('boosted' = paid boost, 'shop' = store ad) and has_video - boost does not mean better.",
  "Home filters cover rent and sale leaves: rent leaves take size, rooms, deposit (rahn), monthly rent, amenities,",
  "seller type and building facts where supported; sale leaves add price per square metre, building facts on",
  "apartment-sell/house-villa-sell/office-sell/shop-sell and deed_type on apartment-sell and house-villa-sell.",
  "Cars add colour, fuel, gearbox, body type and condition; phones add storage, RAM, colour, SIM, condition and",
  "originality; brand_model resolves on cars and phones from Divar's model list ('audi q4').",
  "Any input a leaf cannot carry is named in filters_not_applied under your own parameter name.",
  "Phone numbers need the seller's own login - this server never returns them, and it never logs in.",
  "Ads sell fast and prices move: always link the ad URL.",
].join(" ");

export function buildServer(): Server {
  const server = new Server(
    { name: "divar-mcp", version: VERSION },
    { capabilities: { tools: {}, prompts: {}, resources: {} }, instructions: INSTRUCTIONS }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: { ...t.inputSchema, additionalProperties: false },
      annotations: { ...READ_ONLY, title: t.title },
    })),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const tool = TOOLS.find((t) => t.name === req.params.name);
    if (!tool) {
      return {
        content: [{ type: "text", text: `Unknown tool '${req.params.name}'. Available: ${TOOLS.map((t) => t.name).join(", ")}.` }],
        isError: true,
      };
    }
    try {
      const args = (req.params.arguments || {}) as Record<string, unknown>;
      const data = await tool.run(args);
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    } catch (err) {
      const message =
        err instanceof UpstreamError
          ? err.message
          : `Unexpected error: ${err instanceof Error ? err.message : String(err)}`;
      return { content: [{ type: "text", text: message }], isError: true };
    }
  });

  // --- prompts ------------------------------------------------------------
  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: PROMPTS.map((p) => ({
      name: p.name,
      title: p.title,
      description: p.description,
      arguments: p.arguments,
    })),
  }));
  server.setRequestHandler(GetPromptRequestSchema, async (req) => {
    // Spec: a missing prompt or bad arguments is a JSON-RPC error, not a
    // result - let the throw reach the SDK so clients actually reject.
    const args = (req.params.arguments || {}) as Record<string, string>;
    return getPrompt(req.params.name, args);
  });

  // --- resources ----------------------------------------------------------
  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: RESOURCES.map((r) => ({
      uri: r.uri, name: r.name, title: r.title, description: r.description, mimeType: r.mimeType,
    })),
  }));
  server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
    // Spec: unknown uri / bad slug is a JSON-RPC error, not empty content.
    return { contents: [{ uri: req.params.uri, mimeType: "application/json", text: readResource(req.params.uri) }] };
  });

  return server;
}
