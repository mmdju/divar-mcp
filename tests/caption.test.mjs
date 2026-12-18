// Caption mining: sellers write specs into free text, not the official table.
// Pure-function tests over folded Persian captions. No network.
import test from "node:test";
import assert from "node:assert/strict";
import { captionSpecsOf } from "../dist/caption.js";

const keys = (specs) => specs.map((s) => s.key);
const byKey = (specs, k) => specs.find((s) => s.key === k);

test("phone caption yields storage and ram", () => {
  const specs = captionSpecsOf("گوشی آیفون ۱۳، حافظه ۲۵۶ گیگ، رم ۶ گیگ، تمیز");
  assert.deepEqual(keys(specs), ["storage_gb", "ram_gb", "condition"]);
  assert.equal(byKey(specs, "storage_gb").value, "256 گیگ");
  assert.equal(byKey(specs, "storage_gb").label, "حافظه داخلی");
  assert.equal(byKey(specs, "ram_gb").value, "6 گیگ");
});

test("Persian digits and ZWNJ spellings fold", () => {
  const specs = captionSpecsOf("حافظهٔ ۱۲۸گیگ رم۴گیگ");
  assert.ok(keys(specs).includes("storage_gb"), "storage must match with Persian digits");
  assert.ok(keys(specs).includes("ram_gb"), "ram must match with Persian digits");
});

test("terabyte storage converts to gigabytes", () => {
  const specs = captionSpecsOf("حافظه ۱ ترابایت");
  assert.equal(byKey(specs, "storage_gb").value, "1024 گیگ");
});

test("home caption yields size, rooms and floor", () => {
  const specs = captionSpecsOf("آپارتمان ۸۵ متری دو خوابه طبقه دوم، پارکینگ دارد");
  assert.equal(byKey(specs, "size_sqm").value, "85 متر");
  assert.equal(byKey(specs, "rooms").value, "2 خوابه");
  assert.equal(byKey(specs, "floor").value, "2");
});

test("word-number sizes parse (دویست متری)", () => {
  const specs = captionSpecsOf("ویلا دویست متری سه خوابه");
  assert.equal(byKey(specs, "size_sqm").value, "200 متر");
  assert.equal(byKey(specs, "rooms").value, "3 خوابه");
});

test("car caption yields mileage and model year", () => {
  const specs = captionSpecsOf("پراید مدل ۱۳۹۷، کارکرد ۱۲۰ هزار کیلومتر، بیمه تا آخر سال");
  assert.equal(byKey(specs, "model_year").value, "1397");
  assert.equal(byKey(specs, "mileage_km").value, "120000 کیلومتر");
});

test("mileage without a unit still counts", () => {
  const specs = captionSpecsOf("کارکرد ۸۵۰۰۰، ماشین سالم");
  assert.equal(byKey(specs, "mileage_km").value, "85000 کیلومتر");
});

test("rent and deposit lines mine separately", () => {
  const specs = captionSpecsOf("ودیعه ۵۰۰ میلیون، اجاره ماهانه ۲۰ میلیون تومان");
  assert.equal(byKey(specs, "deposit_mentioned").value, "500000000 تومان");
  assert.equal(byKey(specs, "rent_mentioned").value, "20000000 تومان");
});

test("color matches only after the word رنگ", () => {
  const specs = captionSpecsOf("رنگ: سفید، بدون خط و خش");
  assert.equal(byKey(specs, "color").value, "سفید");
  // A color word alone in prose is not a spec row.
  assert.deepEqual(keys(captionSpecsOf("ماشین سفید تمیز فروخته شد")), ["condition"]);
});

test("condition words match, کارکرده stays a condition not a mileage", () => {
  const cond = captionSpecsOf("گوشی در حد نو، بدون خط و خش");
  assert.ok(keys(cond).includes("condition"));
  const used = captionSpecsOf("ماشین کارکرده تمیز");
  assert.ok(keys(used).includes("condition"), "کارکرده must be a condition");
  assert.ok(!keys(used).includes("mileage_km"), "کارکرده must not mine a mileage number");
});

test("نیم‌فاصله and joined spellings both reach", () => {
  assert.ok(keys(captionSpecsOf("دوخوابه")).includes("rooms"), "joined دوخوابه");
  assert.ok(keys(captionSpecsOf("دو خوابه")).includes("rooms"), "spaced دو خوابه");
  assert.ok(keys(captionSpecsOf("همخونه نیست، تک خوابه")).includes("rooms"), "تک خوابه");
});

test("bare numbers never match", () => {
  assert.deepEqual(captionSpecsOf("قیمت ۵۰۰، تماس بگیرید"), []);
  assert.deepEqual(captionSpecsOf("سال خوبی بود"), []);
  assert.deepEqual(captionSpecsOf("۱۰۰ متر تا مترو"), [], "distance to the metro is not a size");
});

test("official table wins: caption hits for listed specs are dropped", () => {
  const specs = captionSpecsOf("حافظه ۲۵۶ گیگ رم ۶", ["حافظه داخلی"]);
  assert.deepEqual(keys(specs), ["ram_gb"]);
  const all = captionSpecsOf("حافظه ۲۵۶ گیگ", ["حافظه داخلی", "رم"]);
  assert.deepEqual(all, []);
});

test("empty and missing captions mine nothing", () => {
  assert.deepEqual(captionSpecsOf(""), []);
  assert.deepEqual(captionSpecsOf("   "), []);
  assert.deepEqual(captionSpecsOf(null), []);
  assert.deepEqual(captionSpecsOf(undefined), []);
});

test("every hit carries a quote from the caption", () => {
  const specs = captionSpecsOf("سلام، گوشی حافظه ۲۵۶ گیگ رم ۶ گیگ، در حد نو، تماس بگیرید");
  for (const s of specs) {
    assert.ok(typeof s.quote === "string" && s.quote.length > 0, `${s.key} needs a quote`);
    assert.ok(typeof s.label === "string" && s.label.length > 0, `${s.key} needs a label`);
  }
});

test("sim wording mines (تک سیم / دو سیم / dual sim)", () => {
  assert.equal(byKey(captionSpecsOf("تک سیم کارت"), "sim_slots").value, "1 سیم‌کارت");
  assert.equal(byKey(captionSpecsOf("دو سیمکارته"), "sim_slots").value, "2 سیم‌کارت");
  assert.equal(byKey(captionSpecsOf("dual sim"), "sim_slots").value, "2 سیم‌کارت");
});
