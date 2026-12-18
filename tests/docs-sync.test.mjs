// The public docs must not drift from the real clamps.
// Docs may live in this same repo (open-source layout) or in the sibling
// public clone used while the source is private. When neither exists the
// whole file skips instead of failing.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { clampLimit, clampPage } from "../dist/normalize.js";

const firstExisting = (urls) => urls.find((u) => existsSync(u));
const CANDIDATES = [
  new URL("../docs/tools.md", import.meta.url), // single repo (source + docs together)
  new URL("../../divar-mcp-public/docs/tools.md", import.meta.url), // sibling clone (dev machine)
  new URL("../divar-mcp-public/docs/tools.md", import.meta.url), // inside workspace (CI checkout path)
];
const PUBLIC_TOOLS_MD = firstExisting(CANDIDATES);

test("public docs caps match the real clamps", { skip: !existsSync(PUBLIC_TOOLS_MD) }, () => {
  const doc = readFileSync(PUBLIC_TOOLS_MD, "utf8");
  const limitMax = clampLimit(9999);
  const pageMax = clampPage(9999);
  assert.match(
    doc,
    new RegExp(`\\(default 10, max ${limitMax}\\)`),
    `docs must state limit max = ${limitMax} (the real clampLimit ceiling)`
  );
  assert.match(
    doc,
    new RegExp(`max ${pageMax}\\)`),
    `docs must state page max = ${pageMax} (the real clampPage ceiling)`
  );
  // The stale pair this gate exists for: page "max 10" and limit "max 24".
  // (find_best_value's own "max 10" picks cap is correct per tools.ts.)
  assert.doesNotMatch(doc, /max 24/, "stale limit cap 24 is forbidden");
  const searchSection = doc.split(/## `search_ads`/)[1]?.split(/## `ad_details`/)[0] ?? "";
  assert.ok(searchSection.length > 0, "search_ads section missing from docs");
  assert.doesNotMatch(searchSection, /max 10\)/, "stale page cap 10 is forbidden in search_ads");
});

test("test-file clamp expectations themselves stay honest (limit >= 10, page > limit)", () => {
  assert.ok(clampLimit(9999) >= 10);
  assert.ok(clampPage(9999) > clampLimit(9999));
});

// The tool reference was the only file this gate read, and README_FA.md still
// advertised "max 24" and "page max 10" long after both were raised - the
// Persian README only gets read by people who cannot read the English one.
// Every user-facing doc that quotes a cap is checked now, in its own digits.
const README = firstExisting([
  new URL("../README.md", import.meta.url), // single repo
  new URL("../../divar-mcp-public/README.md", import.meta.url),
  new URL("../divar-mcp-public/README.md", import.meta.url),
]);
const README_FA = firstExisting([
  new URL("../README_FA.md", import.meta.url), // single repo
  new URL("../../divar-mcp-public/README_FA.md", import.meta.url),
  new URL("../divar-mcp-public/README_FA.md", import.meta.url),
]);

const faDigits = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
const statesCap = (doc, cap) => new RegExp(`max ${cap}\\b`).test(doc) || doc.includes(`حداکثر ${faDigits(cap)}`);

test("both READMEs quote the real caps, in their own language", { skip: !README || !README_FA }, () => {
  const limitMax = clampLimit(9999);
  const pageMax = clampPage(9999);
  for (const [label, url] of [
    ["README.md", README],
    ["README_FA.md", README_FA],
  ]) {
    const doc = readFileSync(url, "utf8");
    assert.ok(statesCap(doc, limitMax), `${label} must state limit max ${limitMax}`);
    assert.ok(statesCap(doc, pageMax), `${label} must state page max ${pageMax}`);
    assert.doesNotMatch(doc, /max 24\b/, `${label} still carries the stale limit cap 24`);
    assert.doesNotMatch(doc, /حداکثر ۲۴/, `${label} still carries the stale limit cap ۲۴`);
    assert.doesNotMatch(doc, /حداکثر ۱۰، صفحه/, `${label} still carries the stale page cap ۱۰`);
  }
});
