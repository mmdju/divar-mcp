// Pure-helper tests. No network, no upstream calls: safe to run in CI.
// Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import {
  ZWNJ,
  adUrl,
  clampLimit,
  clampPage,
  faFold,
  faSearchVariants,
  imageUrl,
  num,
  short,
  stripHtml,
  toman,
  tomanFromRial,
} from "../dist/normalize.js";

const SITE = "https://divar.ir";

test("Arabic kaf and yeh fold to their Persian counterparts", () => {
  assert.equal(faFold("\u0643"), "\u06A9"); // ك -> ک
  assert.equal(faFold("\u064A"), "\u06CC"); // ي -> ی
  assert.equal(faFold("\u0649"), "\u06CC"); // ى -> ی
});

test("zero-width marks go, but ZWNJ stays", () => {
  assert.equal(faFold("a\u200Bb"), "ab");
  assert.equal(faFold(`a${ZWNJ}b`), `a${ZWNJ}b`);
});

test("Persian digits inside ad titles become ASCII", () => {
  assert.equal(faFold("پراید ۱۵۱"), "پراید 151");
  assert.equal(faFold("٢٤ ماهه"), "24 ماهه");
});

test("a compound word yields space, ZWNJ and joined spellings", () => {
  assert.deepEqual(faSearchVariants("a b"), ["a b", `a${ZWNJ}b`, "ab"]);
});

test("empty input yields no variants", () => {
  assert.deepEqual(faSearchVariants("   "), []);
  assert.deepEqual(faSearchVariants(""), []);
});

test("Persian price strings parse to Toman", () => {
  assert.equal(toman("۱۳۵,۰۰۰,۰۰۰ تومان"), 135000000);
  assert.equal(toman("۳,۰۰۰,۰۰۰"), 3000000);
  assert.equal(toman(80000000), 80000000);
});

test("negotiable and free are not prices", () => {
  assert.equal(toman("توافقی"), null);
  assert.equal(toman("قیمت توافقی تماس"), null);
  assert.equal(toman("رایگان"), null);
  assert.equal(toman(""), null);
  assert.equal(toman(0), null);
});

test("IRR numbers become Toman", () => {
  assert.equal(tomanFromRial(1000000), 100000);
  assert.equal(tomanFromRial("5000000"), 500000);
  assert.equal(tomanFromRial(0), null);
  assert.equal(tomanFromRial("junk"), null);
});

test("ad tokens become absolute URLs", () => {
  assert.equal(adUrl("gaqahlP2", SITE), `${SITE}/v/gaqahlP2`);
  assert.equal(adUrl("https://x/y", SITE), "https://x/y");
  assert.equal(adUrl("", SITE), null);
  assert.equal(adUrl(null, SITE), null);
});

test("long text is truncated with an ellipsis, blank stays null", () => {
  assert.equal(short("abcdefghijklmn", 10), "abcdefghi...");
  assert.equal(short("short", 10), "short");
  assert.equal(short("   ", 10), null);
});

test("html is stripped from descriptions", () => {
  assert.equal(stripHtml("<p>hello</p><b>world</b>", 50), "hello world");
});

test("limits clamp to 1..30 and pages to 1..50", () => {
  assert.equal(clampLimit(undefined), 10);
  assert.equal(clampLimit(0), 10);
  assert.equal(clampLimit(100), 30);
  assert.equal(clampLimit(-5), 1);
  assert.equal(clampPage(0), 1);
  assert.equal(clampPage(999), 50);
});

test("numbers coerce from strings and fall back on junk", () => {
  assert.equal(num("12.5", 0), 12.5);
  assert.equal(num(7, 0), 7);
  assert.equal(num("junk", 3), 3);
});

test("the first usable image is picked from an image block", () => {
  assert.equal(imageUrl([{ url: "a.jpg" }]), "a.jpg");
  assert.equal(imageUrl([{ src: "b.webp" }]), "b.webp");
  assert.equal(imageUrl([]), null);
  assert.equal(imageUrl(null), null);
});
