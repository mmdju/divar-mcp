// Hammers every tool with junk input. All must answer with usage errors -
// none may throw an unhandled exception. Run: npm run fuzz
//
// The child preloads the same upstream stub the HTTP tests use (NODE_OPTIONS),
// so junk strings that look like real queries cannot reach api.divar.ir: the
// matrix is deterministic and offline.
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const STUB = join(HERE, "http-stub-child.cjs");

const transport = new StdioClientTransport({
  command: "node",
  args: ["dist/index.js"],
  env: { ...process.env, NODE_OPTIONS: `--require ${JSON.stringify(STUB)}` },
});
const client = new Client({ name: "mcp-fuzz", version: "0.1.0" }, { capabilities: {} });
await client.connect(transport);

const { tools } = await client.listTools();
const junk = [null, 0, -5, "", "!!", [], {}, { nested: [1, { x: null }] }, 999999999];

let crashed = 0;
let answered = 0;
for (const t of tools) {
  for (const j of junk) {
    const argName =
      t.name === "divar_suggest" || t.name === "find_best_value" ? "query"
      : t.name === "search_ads" ? "query"
      : "tokens";
    const args =
      t.name === "get_ads_batch" || t.name === "compare_ads"
        ? { [argName]: Array.isArray(j) ? j : [j] }
        : t.name === "find_best_value"
          ? { query: typeof j === "string" ? j : "x", budget_toman: typeof j === "number" ? j : -1 }
          : { [argName]: j };
    try {
      await client.callTool({ name: t.name, arguments: args });
      answered++;
    } catch {
      crashed++;
      console.log(`CRASH ${t.name} ${JSON.stringify(j)}`);
    }
  }
}

await client.close();
console.log(`FUZZ-DONE answered=${answered} crashed=${crashed}`);
if (crashed > 0) process.exit(1);
