// MCP prompts capability: reusable request templates.
// Clients surface these as ready-made flows ("slash commands"); the rendered
// message steers the agent toward the right tool chain. Static text only -
// prompts never call the upstream API.
import { UpstreamError } from "./http.js";

export interface PromptDef {
  name: string;
  title: string;
  description: string;
  arguments: { name: string; description: string; required: boolean }[];
  render: (args: Record<string, string>) => {
    role: "user";
    content: { type: "text"; text: string };
  }[];
}

export const PROMPTS: PromptDef[] = [
  {
    name: "compare-ads",
    title: "Compare 2-5 ads side by side",
    description: "Fetch ads by token and compare price, specs and real differences.",
    arguments: [
      { name: "tokens", description: "Comma-separated ad tokens (or divar.ir/v/ URLs).", required: true },
    ],
    render: (args) => {
      const tokens = (args.tokens ?? "").trim();
      if (!tokens) {
        throw new UpstreamError('Prompt "compare-ads" needs "tokens" - comma-separated ad tokens.', "usage");
      }
      return [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Compare these Divar ads for me: ${tokens}. ` +
              "Use get_ads_batch on the tokens, then compare_ads for the side-by-side. " +
              "Report the price spread, what actually differs in the specs, and a recommendation. " +
              "Always include each ad's URL so I can verify before contacting anyone.",
          },
        },
      ];
    },
  },
  {
    name: "best-under-budget",
    title: "Best option under a budget",
    description: 'Answer "what is the best X I can get under Y Toman?" as a ready-made flow.',
    arguments: [
      { name: "thing", description: "What to shop for, e.g. 'mobile' or 'two-bedroom apartment'.", required: true },
      { name: "budget", description: "Budget in Toman, e.g. 15000000.", required: true },
      { name: "city", description: "Optional city name (default tehran).", required: false },
    ],
    render: (args) => {
      const thing = (args.thing ?? "").trim();
      const budget = (args.budget ?? "").trim();
      if (!thing || !budget) {
        throw new UpstreamError(
          'Prompt "best-under-budget" needs "thing" (what to shop for) and "budget" (in Toman).',
          "usage"
        );
      }
      const city = (args.city ?? "").trim();
      return [
        {
          role: "user",
          content: {
            type: "text",
            text:
              `Find the best ${thing} I can buy under ${budget} Toman${city ? ` in ${city}` : ""}. ` +
              "Use divar_suggest first to resolve the city and category, then find_best_value with the budget. " +
              "If include_negotiable picks show up with price_toman null, say clearly that the price is negotiable. " +
              "Finish with a shortlist of URLs so I can open them myself.",
          },
        },
      ];
    },
  },
];

export function getPrompt(name: string, args: Record<string, string>) {
  const p = PROMPTS.find((x) => x.name === name);
  if (!p) {
    throw new UpstreamError(
      `Unknown prompt '${name}'. Available: ${PROMPTS.map((x) => x.name).join(", ")}.`,
      "usage"
    );
  }
  return { messages: p.render(args ?? {}) };
}
