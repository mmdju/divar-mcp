// Kenar resolver tests: exact-slug matching, longest-wins, graceful null.
import test from "node:test";
import assert from "node:assert/strict";
import { resolveBrandModel } from "../dist/kenar.js";

const ENUM = {
  brand_models: [
    { slug: "Audi", display: "آئودی" },
    { slug: "Audi Q4 e-tron", display: "آئودی کیو 4 ای ترون 40" },
    { slug: "samsung", display: "سامسونگ" },
    { slug: "samsung Galaxy S24", display: "سامسونگ گلکسی اس 24" },
  ],
};

function stubKenar() {
  const prev = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify(ENUM), { status: 200, headers: { "content-type": "application/json" } });
  return () => { globalThis.fetch = prev; };
}

test("kenar outage resolves to null", async () => {
  // Runs on a cold cache: fetch 500s, so null (caller falls back to text).
  const prev = globalThis.fetch;
  globalThis.fetch = async () => new Response("nope", { status: 500 });
  try {
    assert.equal(await resolveBrandModel("mobile-phones", "galaxy s24"), null);
  } finally { globalThis.fetch = prev; }
});

test("audi q4 resolves to the full model slug", async () => {
  const restore = stubKenar();
  try {
    assert.equal(await resolveBrandModel("light", "audi q4"), "Audi Q4 e-tron");
  } finally { restore(); }
});

test("persian display text resolves too", async () => {
  const restore = stubKenar();
  try {
    assert.equal(await resolveBrandModel("light", "آئودی کیو 4"), "Audi Q4 e-tron");
  } finally { restore(); }
});

test("unknown model resolves to null, never a guess", async () => {
  const restore = stubKenar();
  try {
    assert.equal(await resolveBrandModel("light", "flying carpet 3000"), null);
    assert.equal(await resolveBrandModel("light", "x"), null);
  } finally { restore(); }
});

test("leaves without an enum resolve to null without fetching", async () => {
  let fetched = false;
  const prev = globalThis.fetch;
  globalThis.fetch = async () => { fetched = true; throw new Error("must not fetch"); };
  try {
    assert.equal(await resolveBrandModel("furniture", "sofa"), null);
  } finally { globalThis.fetch = prev; }
  assert.equal(fetched, false);
});
