// MCP tool annotations should be complete - read-only tools
// touching a live outside world declare openWorldHint: false, and every tool
// carries a human-readable title (MCP spec field, separate from `name`).
import test from "node:test";
import assert from "node:assert/strict";
import { TOOLS, READ_ONLY } from "../dist/tools.js";
import { buildServer } from "../dist/server.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

test("annotations declare openWorldHint false for all live-upstream tools", () => {
  assert.equal(
    READ_ONLY.openWorldHint,
    false,
    "results depend on Divar's live state; openWorldHint must be declared, not default true"
  );
});

test("every tool has a title annotation distinct from its name", () => {
  for (const t of TOOLS) {
    assert.ok(t.title, `${t.name} is missing a title`);
    assert.notEqual(t.title, t.name, `${t.name}'s title must be human-readable`);
    assert.ok(t.title.length >= 8, `${t.name}'s title is too short to be useful`);
  }
});

test("listTools output carries the full annotation set per tool", async () => {
  // The real MCP surface: a genuine client over an in-memory transport pair.
  const server = buildServer();
  const client = new Client({ name: "annotations-test", version: "0.0.0" }, { capabilities: {} });
  const [clientT, serverT] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverT), client.connect(clientT)]);
  try {
    const res = await client.listTools();
    assert.equal(res.tools.length, TOOLS.length);
    assert.equal(res.tools.length, 7, "six readers plus market_price");
    for (const t of res.tools) {
      assert.equal(t.annotations.openWorldHint, false, `${t.name}: openWorldHint must ride listTools`);
      assert.ok(t.annotations.title, `${t.name}: title must ride listTools`);
      assert.equal(t.title, t.annotations.title, `${t.name}: top-level title matches the annotation`);
    }
  } finally {
    await client.close();
    await server.close();
  }
});
