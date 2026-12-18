// The MCP serverInfo version and package.json must agree.
// Two sources of truth drift; package.json is the one humans bump.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { VERSION } from "../dist/server.js";

test("server.ts VERSION matches package.json", () => {
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(VERSION, pkg.version, "bump package.json and re-export, or stop hardcoding twice");
});
