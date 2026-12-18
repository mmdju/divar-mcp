// The Workers entrypoint must stay free of Node builtins.
//
// worker.ts -> server.ts -> tools.ts -> http.ts once reached fixtures.ts and
// its `import ... from "node:fs"`, which is how a file-reading module ended up
// in the edge bundle (it only ran because Cloudflare now auto-enables
// nodejs_compat, and the wrangler config never declared it). Replay goes
// through a hook in http.ts now, and this gate keeps it that way.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = resolve(dirname(fileURLToPath(import.meta.url)), "..", "dist");

function importsOf(file) {
  const src = readFileSync(file, "utf8");
  const specs = new Set();
  const re = /(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g;
  let m;
  while ((m = re.exec(src))) specs.add(m[1]);
  return [...specs];
}

// Every project module reachable from an entrypoint, following relative
// specifiers only (node_modules and node: builtins are out of scope here).
function projectClosure(entry) {
  const seen = new Set();
  const stack = [entry];
  while (stack.length) {
    const file = stack.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    for (const spec of importsOf(file)) {
      if (spec.startsWith("./")) stack.push(join(dirname(file), spec));
    }
  }
  return seen;
}

const name = (file) => file.split(/[\\/]/).pop();

test("no module in the Workers import graph pulls a node: builtin", () => {
  const closure = projectClosure(join(DIST, "worker.js"));
  assert.ok(closure.size >= 5, `expected the project modules, walked ${closure.size}`);
  const offenders = [];
  for (const file of closure) {
    for (const spec of importsOf(file)) {
      if (spec.startsWith("node:")) offenders.push(`${name(file)} -> ${spec}`);
    }
  }
  assert.deepEqual(offenders, [], "a node: import here needs nodejs_compat in wrangler.toml - fix the graph instead");
});

test("fixtures.ts stays out of the edge graph - replay rides a hook", () => {
  const closure = [...projectClosure(join(DIST, "worker.js"))].map(name);
  assert.ok(!closure.includes("fixtures.js"), "fixtures.ts reads files: it must not ship to the edge");
  assert.ok(!importsOf(join(DIST, "http.js")).includes("./fixtures.js"), "http.ts registers the hook, it does not import fixtures");
  // The Node entrypoint is the one allowed to arm the hook.
  assert.ok(importsOf(join(DIST, "index.js")).includes("./fixtures.js"));
});
