// The server historically registered only capabilities.tools.
// MCP has two more discovery surfaces we never used:
//   prompts   - reusable request templates a client can offer as slash-commands
//   resources - read-only static data (city ids, per-category filter keys) that
//               does not need to ride every divar_suggest response
// Everything here runs over the real MCP surface (SDK client + InMemoryTransport).
import test from "node:test";
import assert from "node:assert/strict";
import { buildServer } from "../dist/server.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

async function connect() {
  const server = buildServer();
  const client = new Client({ name: "prompts-resources-test", version: "0.0.0" }, { capabilities: {} });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  return { server, client };
}

test("server advertises prompts and resources capabilities alongside tools", async () => {
  const { server, client } = await connect();
  try {
    // SDK populates capabilities from the initialize result.
    const capabilities = client.getServerCapabilities();
    assert.ok(capabilities.tools, "tools capability must stay");
    assert.ok(capabilities.prompts, "prompts capability must be advertised");
    assert.ok(capabilities.resources, "resources capability must be advertised");
  } finally {
    await client.close();
    await server.close();
  }
});

test("listPrompts returns compare-ads and best-under-budget templates that actually run", async () => {
  const { server, client } = await connect();
  try {
    const { prompts } = await client.listPrompts();
    const names = prompts.map((p) => p.name).sort();
    assert.deepEqual(names, ["best-under-budget", "compare-ads"]);

    // Each template must render into a real messages array - not a stub.
    const cmp = await client.getPrompt({
      name: "compare-ads",
      arguments: { tokens: "tokAAA, tokBBB" },
    });
    assert.ok(cmp.messages.length >= 1);
    const cmpText = JSON.stringify(cmp.messages);
    assert.ok(cmpText.includes("tokAAA") && cmpText.includes("tokBBB"), "rendered prompt must carry the tokens");

    const best = await client.getPrompt({
      name: "best-under-budget",
      arguments: { thing: "mobile", budget: "15000000" },
    });
    const bestText = JSON.stringify(best.messages);
    assert.ok(bestText.includes("15000000"), "rendered prompt must carry the budget");
  } finally {
    await client.close();
    await server.close();
  }
});

test("prompts reject missing required arguments with a clear error", async () => {
  const { server, client } = await connect();
  try {
    await assert.rejects(
      () => client.getPrompt({ name: "compare-ads", arguments: {} }),
      /tokens/,
      "missing tokens must surface an error mentioning tokens"
    );
  } finally {
    await client.close();
    await server.close();
  }
});

test("resources expose city ids and per-category filter keys over readResource", async () => {
  const { server, client } = await connect();
  try {
    const { resources } = await client.listResources();
    const uris = resources.map((r) => r.uri).sort();
    assert.ok(uris.includes("divar://cities"), "cities resource must be listed");
    const filtersRes = uris.find((u) => u.startsWith("divar://category-filters/"));
    assert.ok(filtersRes, "at least one category-filters resource must be listed");

    const cities = await client.readResource({ uri: "divar://cities" });
    const citiesData = JSON.parse(cities.contents[0].text);
    // The resource is the place an agent goes for "everything I can search", so
    // it carries the whole vendored catalogue in all three shapes - an id keys
    // the row, a slug and a Persian name both resolve to the id.
    assert.equal(citiesData.by_slug["tehran"], "1", "english slug -> id");
    assert.equal(citiesData.by_slug["karaj"], "2", "and the second city too");
    assert.equal(citiesData.by_id["1"], "tehran", "id -> slug");
    assert.equal(citiesData.by_name_fa["تهران"], "1", "Persian name -> id");
    assert.ok(
      Object.keys(citiesData.by_slug).length >= 1100,
      `the whole city catalogue must ride the resource, got ${Object.keys(citiesData.by_slug).length}`
    );
    // A town outside the old 36-major list has to be in there, or the resource
    // is still the subset it used to be.
    const zabol = await client.readResource({ uri: "divar://cities-fa" });
    const fa = JSON.parse(zabol.contents[0].text);
    assert.ok(fa["زابل"], "a small town must be resolvable through the resource");

    // And the taxonomy itself, so an agent can see which slugs exist.
    const cats = await client.readResource({ uri: "divar://categories" });
    const catData = JSON.parse(cats.contents[0].text);
    assert.ok(catData["apartment-rent"], "category tree keyed by slug");
    assert.equal(catData["apartment-rent"].parent, "residential-rent", "with its parent");
    assert.ok(Object.keys(catData).length >= 200, "the whole tree, not the old allow-list")

    const filters = await client.readResource({ uri: "divar://category-filters/apartment-rent" });
    const filtersData = JSON.parse(filters.contents[0].text);
    assert.ok(filtersData.category === "apartment-rent", "per-slug payload names its category");
    assert.ok(Array.isArray(filtersData.filter_keys) && filtersData.filter_keys.includes("parking"), "apartment-rent filter keys include parking");
  } finally {
    await client.close();
    await server.close();
  }
});

test("readResource on an unknown uri fails instead of returning empty content", async () => {
  const { server, client } = await connect();
  try {
    await assert.rejects(() => client.readResource({ uri: "divar://category-filters/not-a-cat" }));
    await assert.rejects(() => client.readResource({ uri: "divar://nope" }));
  } finally {
    await client.close();
    await server.close();
  }
});
