// Coverage for the filters added in 0.11.0 (re-probed against the live site on
// 2026-12-18) and for the caller-facing filter listings. Upstream is stubbed:
// these assert what reaches the wire and what is disclosed, not live data.
import test from "node:test";
import assert from "node:assert/strict";
import { setPacingForTests, setRetryDelayForTests } from "../dist/http.js";

setRetryDelayForTests(1);
setPacingForTests(0);

const jsonRes = (obj) =>
  new Response(JSON.stringify(obj), { status: 200, headers: { "content-type": "application/json" } });

const stubRow = (token) => ({
  widget_type: "POST_ROW",
  data: { title: "t", token, middle_description_text: "۵,۰۰۰,۰۰۰ تومان" },
});

async function captureSearch(args) {
  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === "search_ads");
  let body = null;
  let calls = 0;
  const prev = globalThis.fetch;
  globalThis.fetch = async (_u, init) => {
    calls++;
    body = JSON.parse(init.body);
    return jsonRes({ list_widgets: [stubRow("tokNew1")], pagination: {} });
  };
  try {
    const data = await tool.run(args);
    return { data, body, calls, d: body.search_data.form_data.data };
  } finally {
    globalThis.fetch = prev;
  }
}

test("apartment-sell: deed_type resolves labels and price per sqm reaches the wire in Toman", async () => {
  const { d, data } = await captureSearch({
    query: "sell-deed-probe",
    category: "apartment-sell",
    deed_type: ["تک‌برگ", "multi_page"],
    min_price_per_sqm_toman: 80_000_000,
    max_price_per_sqm_toman: 120_000_000,
    limit: 1,
  });
  assert.deepEqual(d.deed_type, { repeated_string: { value: ["single_page", "multi_page"] } });
  assert.deepEqual(d.price_per_square, {
    number_range: { minimum: "80000000", maximum: "120000000" },
  });
  assert.equal(data.filters_not_applied, undefined);
});

test("house-villa-sell: a single-string deed_type is accepted and resolved; unknown is disclosed with options", async () => {
  const ok = await captureSearch({
    query: "villa-deed-probe",
    category: "house-villa-sell",
    deed_type: "منگوله‌دار",
    limit: 1,
  });
  assert.deepEqual(ok.d.deed_type, { repeated_string: { value: ["multi_page"] } });

  const bad = await captureSearch({
    query: "villa-deed-bad-probe",
    category: "house-villa-sell",
    deed_type: ["سند عجیب"],
    limit: 1,
  });
  assert.ok(!("deed_type" in bad.d), "an unknown enum value is a 400 upstream - never send it");
  assert.deepEqual(bad.data.filters_not_applied.deed_type, ["سند عجیب"]);
  assert.match(String(bad.data.options_note), /تک‌برگ/);
});

test("house-villa-rent: the full verified rent family reaches the wire", async () => {
  const { d, data } = await captureSearch({
    query: "villa-rent-facts-probe",
    category: "house-villa-rent",
    min_size_sqm: 100,
    max_size_sqm: 250,
    rooms: ["دو", "سه"],
    min_credit_toman: 100_000_000,
    max_credit_toman: 500_000_000,
    min_rent_toman: 5_000_000,
    max_rent_toman: 20_000_000,
    parking: true,
    balcony: true,
    warehouse: true,
    rebuilt: true,
    min_building_age_years: 1,
    max_building_age_years: 10,
    toilet: "ایرانی",
    cooling_system: ["کولر گازی"],
    building_direction: ["شمالی"],
    seller_type: "real-estate-business",
    limit: 1,
  });
  assert.deepEqual(d.size, { number_range: { minimum: "100", maximum: "250" } });
  assert.deepEqual(d.rooms, { repeated_string: { value: ["دو", "سه"] } });
  assert.deepEqual(d.credit, { number_range: { minimum: "100000000", maximum: "500000000" } });
  assert.deepEqual(d.rent, { number_range: { minimum: "5000000", maximum: "20000000" } });
  assert.equal(d.parking.boolean.value, true);
  assert.equal(d.balcony.boolean.value, true);
  assert.equal(d.warehouse.boolean.value, true);
  assert.equal(d.rebuilt.boolean.value, true);
  assert.deepEqual(d["building-age"], { number_range: { minimum: "1", maximum: "10" } });
  assert.deepEqual(d.toilet, { str: { value: "squat" } });
  assert.deepEqual(d.cooling_system, { repeated_string: { value: ["air_conditioner"] } });
  assert.deepEqual(d.building_direction, { repeated_string: { value: ["north"] } });
  assert.deepEqual(d["business-type"], { repeated_string: { value: ["real-estate-business"] } });
  assert.equal(data.filters_not_applied, undefined);
});

test("house-villa-rent has no price sort upstream; asking for one is disclosed", async () => {
  const { data } = await captureSearch({
    query: "villa-rent-sort-probe",
    category: "house-villa-rent",
    sort: "cheapest",
    limit: 1,
  });
  assert.equal(data.filters_not_applied.sort, "cheapest");
  assert.match(String(data.sort_note), /house-villa-rent/);
});

test("office-rent: office facts reach the wire; price per sqm is not a rent filter and is disclosed", async () => {
  const { d, data } = await captureSearch({
    query: "office-rent-facts-probe",
    category: "office-rent",
    min_size_sqm: 50,
    rooms: ["یک"],
    min_credit_toman: 50_000_000,
    min_rent_toman: 10_000_000,
    parking: true,
    elevator: true,
    warehouse: true,
    min_building_age_years: 1,
    max_floor: 5,
    seller_type: "personal",
    min_price_per_sqm_toman: 50_000_000,
    limit: 1,
  });
  assert.deepEqual(d.size, { number_range: { minimum: "50" } });
  assert.deepEqual(d.rooms, { repeated_string: { value: ["یک"] } });
  assert.deepEqual(d.credit, { number_range: { minimum: "50000000" } });
  assert.deepEqual(d.rent, { number_range: { minimum: "10000000" } });
  assert.equal(d.elevator.boolean.value, true);
  assert.equal(d.parking.boolean.value, true);
  assert.equal(d.warehouse.boolean.value, true);
  assert.deepEqual(d["building-age"], { number_range: { minimum: "1" } });
  assert.deepEqual(d.floor, { number_range: { maximum: "5" } });
  assert.deepEqual(d["business-type"], { repeated_string: { value: ["personal"] } });
  assert.ok(!("price_per_square" in d));
  assert.equal(data.filters_not_applied.min_price_per_sqm_toman, 50_000_000);
  assert.match(String(data.filters_note), /price_per_square/);
  assert.match(String(data.filters_note), /apartment-sell/);
});

test("shop-rent, commercial-rent and industry-agriculture-business-rent wire their keys", async () => {
  const shop = await captureSearch({
    query: "shop-rent-probe",
    category: "shop-rent",
    min_size_sqm: 30,
    min_credit_toman: 10_000_000,
    max_rent_toman: 30_000_000,
    seller_type: "personal",
    limit: 1,
  });
  assert.deepEqual(shop.d.size, { number_range: { minimum: "30" } });
  assert.deepEqual(shop.d.credit, { number_range: { minimum: "10000000" } });
  assert.deepEqual(shop.d.rent, { number_range: { maximum: "30000000" } });
  assert.equal(shop.data.filters_not_applied, undefined);

  const commercial = await captureSearch({
    query: "commercial-rent-probe",
    category: "commercial-rent",
    min_size_sqm: 60,
    max_credit_toman: 400_000_000,
    seller_type: "real-estate-business",
    limit: 1,
  });
  assert.deepEqual(commercial.d.credit, { number_range: { maximum: "400000000" } });
  assert.deepEqual(commercial.d["business-type"], { repeated_string: { value: ["real-estate-business"] } });

  const industrial = await captureSearch({
    query: "industrial-rent-probe",
    category: "industry-agriculture-business-rent",
    rooms: ["دو"],
    min_building_age_years: 2,
    min_rent_toman: 20_000_000,
    limit: 1,
  });
  assert.deepEqual(industrial.d.rooms, { repeated_string: { value: ["دو"] } });
  assert.deepEqual(industrial.d["building-age"], { number_range: { minimum: "2" } });
  assert.deepEqual(industrial.d.rent, { number_range: { minimum: "20000000" } });
});

test("sale leaves: building facts and price per sqm reach the wire where probed", async () => {
  const office = await captureSearch({
    query: "office-sell-facts-probe",
    category: "office-sell",
    min_building_age_years: 1,
    max_building_age_years: 8,
    min_floor: -1,
    max_floor: 6,
    min_price_per_sqm_toman: 60_000_000,
    max_price_per_sqm_toman: 90_000_000,
    limit: 1,
  });
  assert.deepEqual(office.d["building-age"], { number_range: { minimum: "1", maximum: "8" } });
  assert.deepEqual(office.d.floor, { number_range: { minimum: "-1", maximum: "6" } });
  assert.deepEqual(office.d.price_per_square, {
    number_range: { minimum: "60000000", maximum: "90000000" },
  });

  const shop = await captureSearch({
    query: "shop-sell-facts-probe",
    category: "shop-sell",
    max_building_age_years: 12,
    max_price_per_sqm_toman: 200_000_000,
    limit: 1,
  });
  assert.deepEqual(shop.d["building-age"], { number_range: { maximum: "12" } });
  assert.deepEqual(shop.d.price_per_square, { number_range: { maximum: "200000000" } });

  for (const [leaf, probe] of [
    ["residential-sell", "res-sell-pps-probe"],
    ["commercial-sell", "com-sell-pps-probe"],
    ["plot-old", "plot-pps-probe"],
    ["industry-agriculture-business-sell", "ind-sell-pps-probe"],
  ]) {
    const r = await captureSearch({
      query: probe,
      category: leaf,
      min_price_per_sqm_toman: 10_000_000,
      limit: 1,
    });
    assert.deepEqual(r.d.price_per_square, { number_range: { minimum: "10000000" } }, leaf);
    assert.equal(r.data.filters_not_applied, undefined, leaf);
  }

  const industrial = await captureSearch({
    query: "ind-sell-facts-probe",
    category: "industry-agriculture-business-sell",
    rooms: ["یک"],
    max_building_age_years: 20,
    sort: "cheapest",
    limit: 1,
  });
  assert.deepEqual(industrial.d.rooms, { repeated_string: { value: ["یک"] } });
  assert.deepEqual(industrial.d["building-age"], { number_range: { maximum: "20" } });
  assert.deepEqual(industrial.d.sort, { str: { value: "cheapest" } });
});

test("plot-old parking is still refused-and-disclosed (it only ever empties the list), deed_type is not an office filter", async () => {
  const plot = await captureSearch({
    query: "plot-parking-probe",
    category: "plot-old",
    parking: true,
    limit: 1,
  });
  assert.ok(!("parking" in plot.d));
  assert.equal(plot.data.filters_not_applied.parking, true);

  const office = await captureSearch({
    query: "office-deed-probe",
    category: "office-sell",
    deed_type: ["single_page"],
    limit: 1,
  });
  assert.ok(!("deed_type" in office.d));
  assert.deepEqual(office.data.filters_not_applied.deed_type, ["single_page"]);
});

test("mobile-phones: originality resolves; an unknown colour is disclosed with the site's options", async () => {
  const ok = await captureSearch({
    query: "phone-facts-probe",
    category: "mobile-phones",
    condition: "used",
    color: "مشکی",
    originality: "غیر اصل",
    limit: 1,
  });
  assert.deepEqual(ok.d.status, { repeated_string: { value: ["used"] } });
  assert.deepEqual(ok.d.base_color, { repeated_string: { value: ["مشکی"] } });
  assert.deepEqual(ok.d.originality, { str: { value: "fake" } });
  assert.equal(ok.data.filters_not_applied, undefined);

  const badOriginality = await captureSearch({
    query: "phone-originality-bad-probe",
    category: "mobile-phones",
    originality: "سفارشی",
    limit: 1,
  });
  assert.ok(!("originality" in badOriginality.d));
  assert.equal(badOriginality.data.filters_not_applied.originality, "سفارشی");
  assert.match(String(badOriginality.data.options_note), /غیر اصل/);

  const badColor = await captureSearch({
    query: "phone-color-bad-probe",
    category: "mobile-phones",
    color: "بنفش-ناموجود",
    limit: 1,
  });
  assert.ok(!("base_color" in badColor.d));
  assert.equal(badColor.data.filters_not_applied.color, "بنفش-ناموجود");
  assert.match(String(badColor.data.options_note), /مشکی/);
});

test("mobile-tablet: condition, seller type, exchange and sort reach the wire", async () => {
  const { d, data } = await captureSearch({
    query: "tablet-facts-probe",
    category: "mobile-tablet",
    condition: "new",
    seller_type: "shop",
    exchange: "only_exchanges",
    sort: "cheapest",
    limit: 1,
  });
  assert.deepEqual(d.status, { repeated_string: { value: ["new"] } });
  assert.deepEqual(d["goods-business-type"], { repeated_string: { value: ["marketplace"] } });
  assert.deepEqual(d.exchange, { str: { value: "only-exchanges" } });
  assert.deepEqual(d.sort, { str: { value: "cheapest" } });
  assert.equal(data.filters_not_applied, undefined);
});

test("divar_suggest lists caller-facing parameter names, not upstream keys", async () => {
  const { TOOLS } = await import("../dist/tools.js");
  const suggest = TOOLS.find((t) => t.name === "divar_suggest");
  const prev = globalThis.fetch;
  globalThis.fetch = async () => jsonRes({ districts: [] });
  let data;
  try {
    data = await suggest.run({ query: "خرید آپارتمان" });
  } finally {
    globalThis.fetch = prev;
  }
  assert.equal(data.guessed_category, "apartment-sell");
  const sell = data.category_filters["apartment-sell"];
  assert.ok(sell.includes("deed_type"));
  assert.ok(sell.includes("min_price_per_sqm_toman"));
  assert.ok(sell.includes("seller_type"));
  assert.ok(sell.includes("rooms"));
  assert.ok(!sell.includes("business-type"), "upstream keys are not parameter names");
  assert.ok(!sell.includes("price_per_square"));

  const rent = data.category_filters["apartment-rent"];
  assert.ok(rent.includes("min_credit_toman"));
  assert.ok(rent.includes("max_rent_toman"));
  assert.ok(rent.includes("cooling_system"));
  assert.ok(!rent.includes("credit"));

  const phones = data.category_filters["mobile-phones"];
  assert.ok(phones.includes("originality"));
  assert.ok(phones.includes("min_storage_gb"));
  assert.ok(phones.includes("condition"));
});

test("divar_suggest guesses the new home leaves from natural wording", async () => {
  const { TOOLS } = await import("../dist/tools.js");
  const suggest = TOOLS.find((t) => t.name === "divar_suggest");
  const prev = globalThis.fetch;
  globalThis.fetch = async () => jsonRes({ districts: [] });
  const guess = async (query) => (await suggest.run({ query })).guessed_category;
  try {
    assert.equal(await guess("اجاره ویلا"), "house-villa-rent");
    assert.equal(await guess("خرید ویلا"), "house-villa-sell");
    assert.equal(await guess("خرید مغازه"), "shop-sell");
    assert.equal(await guess("اجاره دفتر کار"), "office-rent");
    assert.equal(await guess("خرید زمین"), "plot-old");
  } finally {
    globalThis.fetch = prev;
  }
});

test("category-filter resources carry caller params next to upstream keys", async () => {
  const { readResource } = await import("../dist/resources.js");
  const single = JSON.parse(readResource("divar://category-filters/apartment-sell"));
  assert.equal(single.category, "apartment-sell");
  assert.ok(single.params.includes("deed_type"));
  assert.ok(single.params.includes("min_price_per_sqm_toman"));
  assert.ok(single.filter_keys.includes("price_per_square"));
  assert.ok(!single.params.includes("price_per_square"));

  const all = JSON.parse(readResource("divar://category-filters"));
  assert.ok(all.params["mobile-phones"].includes("originality"));
  assert.ok(all.upstream_keys["mobile-phones"].includes("originality"));
  assert.ok(all.params["house-villa-rent"].includes("min_credit_toman"));
});

test("storage/RAM ranges pick only vendored option values (no invented 1024GB/13GB)", async () => {
  const exact = await captureSearch({
    query: "phone-storage-exact-probe",
    category: "mobile-phones",
    min_storage_gb: 128,
    max_storage_gb: 128,
    min_ram_gb: 8,
    max_ram_gb: 8,
    limit: 1,
  });
  assert.deepEqual(exact.d.internal_storage, { repeated_string: { value: ["128GB"] } });
  assert.deepEqual(exact.d.ram_memory, { repeated_string: { value: ["8GB"] } });
  assert.equal(exact.data.filters_not_applied, undefined);

  const open = await captureSearch({
    query: "phone-storage-open-probe",
    category: "mobile-phones",
    min_storage_gb: 512,
    limit: 1,
  });
  assert.deepEqual(open.d.internal_storage, {
    repeated_string: { value: ["512GB", "640GB", "1TB"] },
  });

  const none = await captureSearch({
    query: "phone-storage-none-probe",
    category: "mobile-phones",
    min_storage_gb: 2000,
    limit: 1,
  });
  assert.ok(!("internal_storage" in none.d), "no option in that range - nothing guessed");
  assert.equal(none.data.filters_not_applied.min_storage_gb, 2000);
  assert.match(String(none.data.range_note), /1TB/);
  assert.equal(none.data.options_note, undefined, "a numeric range is not an enum choice");
  assert.equal(none.data.filters_note, undefined, "not a 'leaf lacks key' case");

  const both = await captureSearch({
    query: "phone-ram-both-probe",
    category: "mobile-phones",
    min_ram_gb: 30,
    max_ram_gb: 40,
    limit: 1,
  });
  assert.ok(!("ram_memory" in both.d));
  assert.equal(both.data.filters_not_applied.min_ram_gb, 30);
  assert.equal(both.data.filters_not_applied.max_ram_gb, 40, "both bounds are named, neither vanishes");
  assert.match(String(both.data.range_note), /min_ram_gb/);
  assert.match(String(both.data.range_note), /max_ram_gb/);
});

test("rooms resolves Persian labels/digits through the vendored options and discloses unknown ones", async () => {
  const ok = await captureSearch({
    query: "rooms-resolve-probe",
    category: "apartment-rent",
    rooms: ["۲", "سه"],
    limit: 1,
  });
  assert.deepEqual(ok.d.rooms, { repeated_string: { value: ["دو", "سه"] } });
  assert.equal(ok.data.filters_not_applied, undefined);

  const numeric = await captureSearch({
    query: "rooms-numeric-probe",
    category: "apartment-rent",
    rooms: [2, "سه"],
    limit: 1,
  });
  assert.deepEqual(numeric.d.rooms, { repeated_string: { value: ["دو", "سه"] } });

  const bad = await captureSearch({
    query: "rooms-bad-probe",
    category: "apartment-rent",
    rooms: ["پنج"],
    limit: 1,
  });
  assert.ok(!("rooms" in bad.d));
  assert.deepEqual(bad.data.filters_not_applied.rooms, ["پنج"]);
  assert.match(String(bad.data.options_note), /دو/);
  assert.equal(bad.data.filters_note, undefined, "enum failure is not a leaf-support failure");

  const mixed = await captureSearch({
    query: "rooms-mixed-invalid-probe",
    category: "apartment-rent",
    rooms: [2, null],
    limit: 1,
  });
  assert.ok(!("rooms" in mixed.d), "a bad member refuses the whole parameter, not just itself");
  assert.deepEqual(mixed.data.filters_not_applied.rooms, [2, null]);
});

test("an invalid enum on a leaf that lacks the key gets the unsupported note, not another leaf's options", async () => {
  const r = await captureSearch({
    query: "office-toilet-invalid-probe",
    category: "office-sell",
    toilet: "باطل",
    limit: 1,
  });
  assert.ok(!("toilet" in r.d));
  assert.equal(r.data.filters_not_applied.toilet, "باطل");
  assert.match(String(r.data.filters_note), /'office-sell' category does not carry 'toilet'/);
  assert.equal(r.data.options_note, undefined);
});

test("invalid condition, sim_slots, sort and exchange values are all disclosed", async () => {
  const r = await captureSearch({
    query: "bad-enums-probe",
    category: "mobile-phones",
    condition: "excellent",
    sim_slots: "9",
    sort: "sideways",
    exchange: "swap",
    limit: 1,
  });
  assert.ok(!("status" in r.d));
  assert.ok(!("sim_card_slot" in r.d));
  assert.ok(!("sort" in r.d));
  assert.ok(!("exchange" in r.d));
  assert.equal(r.data.filters_not_applied.condition, "excellent");
  assert.equal(r.data.filters_not_applied.sim_slots, "9");
  assert.match(String(r.data.options_note), /like-new/);
  assert.match(String(r.data.options_note), /\+3/);
  assert.equal(r.data.filters_not_applied.sort, "sideways");
  assert.match(String(r.data.sort_note), /newest/);
  assert.equal(r.data.filters_not_applied.exchange, "swap");
  assert.match(String(r.data.exchange_note), /only_exchanges/);

  for (const value of ["3+", "+3", "3"]) {
    const ok = await captureSearch({
      query: `sim-option-${value.replace("+", "plus")}-probe`,
      category: "mobile-phones",
      sim_slots: value,
      limit: 1,
    });
    assert.deepEqual(ok.d.sim_card_slot, { repeated_string: { value: ["+3"] } }, value);
    assert.equal(ok.data.filters_not_applied, undefined, value);
  }
});

test("Persian condition labels reach the wire and unknown car colours list every option", async () => {
  const tablet = await captureSearch({
    query: "tablet-condition-fa-probe",
    category: "mobile-tablet",
    condition: "نو",
    limit: 1,
  });
  assert.deepEqual(tablet.d.status, { repeated_string: { value: ["new"] } });

  const carColor = await captureSearch({
    query: "car-color-invalid-probe",
    category: "light",
    color: "رنگ-ناموجود",
    limit: 1,
  });
  assert.ok(!("color" in carColor.d));
  assert.equal(carColor.data.filters_not_applied.color, "رنگ-ناموجود");
  assert.match(String(carColor.data.options_note), /یشمی/, "the full colour list, not just the first 8");
  assert.match(String(carColor.data.options_note), /نوک‌مدادی/);
});

test("aliases have caller-facing filter lists and resources resolve them", async () => {
  const { TOOLS } = await import("../dist/tools.js");
  const suggest = TOOLS.find((t) => t.name === "divar_suggest");
  const prev = globalThis.fetch;
  globalThis.fetch = async () => jsonRes({ districts: [] });
  let data;
  try {
    data = await suggest.run({ query: "اجاره مغازه" });
  } finally {
    globalThis.fetch = prev;
  }
  assert.equal(data.guessed_category, "shop-rent");
  assert.ok(data.category_filters.cars.includes("min_mileage_km"));
  assert.ok(data.category_filters.cars.includes("body_type"));
  assert.ok(data.category_filters["apartment-sale"].includes("deed_type"));

  const { readResource } = await import("../dist/resources.js");
  const cars = JSON.parse(readResource("divar://category-filters/cars"));
  assert.equal(cars.category, "cars");
  assert.equal(cars.canonical, "light");
  assert.ok(cars.params.includes("min_mileage_km"));
  const saleAlias = JSON.parse(readResource("divar://category-filters/industry-agriculture-business-sale"));
  assert.equal(saleAlias.canonical, "industry-agriculture-business-sell");
  assert.ok(saleAlias.params.includes("min_price_per_sqm_toman"));

  const aliasSearch = await captureSearch({
    query: "industry-sale-alias-probe",
    category: "industry-agriculture-business-sale",
    min_price_per_sqm_toman: 5_000_000,
    limit: 1,
  });
  assert.equal(aliasSearch.d.category.str.value, "industry-agriculture-business-sell");
  assert.deepEqual(aliasSearch.d.price_per_square, { number_range: { minimum: "5000000" } });
});

test("a seller filter option the leaf does not offer (real-estate-business on cars) is disclosed, not sent", async () => {
  const r = await captureSearch({
    query: "car-seller-invalid-probe",
    category: "light",
    seller_type: "real-estate-business",
    limit: 1,
  });
  assert.ok(!("business-type" in r.d));
  assert.equal(r.data.filters_not_applied.seller_type, "real-estate-business");
  assert.match(String(r.data.seller_type_note), /NOT applied/);
});

test("market_price drops shape placeholders above the 5% floor and names them", async () => {
  const faNum = (n) => String(n).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
  const money = (m) => `${faNum((m * 1_000_000).toLocaleString("en-US"))} تومان`;
  const row = (token, price) => ({
    widget_type: "POST_ROW",
    data: { title: "t", token, middle_description_text: price, top_description_text: "", image_count: 1 },
  });
  const rows = Array.from({ length: 10 }, (_, i) => row(`tokShape${i}`, money(100 + i * 10)));
  rows.push(row("tokShapeFake", "۱۱۱,۱۱۱,۱۱۱ تومان"));

  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === "market_price");
  const prev = globalThis.fetch;
  globalThis.fetch = async (u) =>
    String(u).includes("/postlist/w/search")
      ? jsonRes({ list_widgets: rows, pagination: { has_next_page: false } })
      : jsonRes({});
  let data;
  try {
    data = await tool.run({ category: "light", city: "tehran", query: "shape-placeholder-probe" });
  } finally {
    globalThis.fetch = prev;
  }
  assert.equal(data.sample.priced_ads, 10, "the repeated-digit placeholder is out of the median");
  assert.equal(data.sample.median_toman, 145_000_000);
  assert.equal(data.sample.placeholder_prices_excluded, 1);
  assert.deepEqual(data.sample_ads_placeholder_prices.map((c) => c.token), ["tokShapeFake"]);
  assert.equal(data.sample_ads_placeholder_prices[0].price_placeholder_kind, "repeated_digits");
  assert.equal(data.sample_view_used, "honest_asks");
  assert.equal(data.sample_views.honest_asks.left_out_ads, 1);
});

test("a spelling-variant retry is not fired while walking a deeper page", async () => {
  const { TOOLS } = await import("../dist/tools.js");
  const tool = TOOLS.find((t) => t.name === "search_ads");
  const prev = globalThis.fetch;
  const pages = [];
  globalThis.fetch = async (_u, init) => {
    const b = JSON.parse(init.body);
    pages.push(b);
    return jsonRes({ list_widgets: [], pagination: { has_next_page: true, data: { page: 1 } } });
  };
  try {
    await tool.run({ query: "لپ تاپ", page: 2, limit: 1 });
  } finally {
    globalThis.fetch = prev;
  }
  assert.equal(pages.length, 2, "page 1 then page 2 only - no page-1 variant retry");
  assert.ok(pages.every((b) => (b.search_data.query ?? "لپ تاپ") === "لپ تاپ"));
});
