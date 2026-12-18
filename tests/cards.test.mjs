// Projection tests with recorded Divar shapes. No network: safe for CI.
// Shapes were captured from the live API (probe, 2026-09-16).
import test from "node:test";
import assert from "node:assert/strict";
import { cardOf, detailsOf, filterCards } from "../dist/project.js";

const ROW = (over = {}) => ({
  "@type": "type.googleapis.com/widgets.PostRowData",
  title: "پژو ۲۰۶ تیپ ۲",
  token: "gaqahlP2",
  action: {
    payload: {
      token: "gaqahlP2",
      web_info: { title: "پژو ۲۰۶", district_persian: "صادقیه", city_persian: "تهران" },
    },
  },
  image_url: "https://postimage01.divarcdn.com/x.webp",
  bottom_description_text: "لحظاتی پیش در صادقیه",
  middle_description_text: "۲۸۰,۰۰۰,۰۰۰ تومان",
  top_description_text: "",
  image_count: 4,
  has_chat: true,
  ...over,
});

const SEARCH_RAW = (rows) => ({
  list_widgets: rows.map((data) => ({ widget_type: "POST_ROW", data })),
  pagination: { has_next_page: true },
});

test("a search row projects to a compact card", () => {
  const card = cardOf(ROW());
  assert.equal(card.token, "gaqahlP2");
  assert.equal(card.title, "پژو ۲۰۶ تیپ ۲");
  assert.equal(card.price_toman, 280000000);
  assert.equal(card.negotiable, false);
  assert.equal(card.district, "صادقیه");
  assert.equal(card.city, "تهران");
  assert.equal(card.image_count, 4);
  assert.equal(card.has_chat, true);
  assert.deepEqual(card.badges, []);
  assert.equal(card.has_video, false);
  assert.equal(card.url, "https://divar.ir/v/gaqahlP2");
});

test("row badges and video flag project honestly", () => {
  const boosted = cardOf(ROW({ red_text: "نردبان شده | فروشگاه" }));
  assert.deepEqual(boosted.badges, ["boosted", "shop"]);
  const video = cardOf(ROW({ image_top_left_tag: { icon: { icon_name: "VIDEOCAM" } } }));
  assert.equal(video.has_video, true);
  assert.deepEqual(video.badges, []);
});

test("a non-price middle line never borrows a number from the top line", () => {
  const card = cardOf(ROW({ middle_description_text: "پرداخت ماهانه", top_description_text: "حداکثر ۱۰۰ میلیون تومان" }));
  assert.equal(card.price_toman, null);
  assert.equal(card.negotiable, false);
});

test("a negotiable ad keeps price null, never 0", () => {
  const card = cardOf(ROW({ middle_description_text: "توافقی", top_description_text: "" }));
  assert.equal(card.price_toman, null);
  assert.equal(card.negotiable, true);
});

test("junk rows are dropped, filters narrow honestly", () => {
  const raw = SEARCH_RAW([
    ROW(),
    ROW({ token: "", title: "" }), // junk
    ROW({ token: "t2", title: "پراید", middle_description_text: "۱۵۰,۰۰۰,۰۰۰ تومان", image_count: 0 }),
  ]);
  assert.equal(filterCards(raw, {}).length, 2);
  assert.equal(filterCards(raw, { maxPrice: 200000000 }).length, 1);
  assert.equal(filterCards(raw, { minPrice: 200000000 }).length, 1);
  assert.equal(filterCards(raw, { onlyPhoto: true }).length, 1);
});

test("only_video keeps rows with the video icon", () => {
  const raw = SEARCH_RAW([
    ROW(),
    ROW({ token: "v2", title: "ویدیودار", image_top_left_tag: { icon: { icon_name: "VIDEOCAM" } } }),
  ]);
  assert.equal(filterCards(raw, { onlyVideo: true }).length, 1);
  assert.equal(filterCards(raw, {}).length, 2);
});

test("price filters drop unpriced ads instead of guessing", () => {
  const raw = SEARCH_RAW([ROW({ middle_description_text: "توافقی" })]);
  assert.equal(filterCards(raw, { maxPrice: 999999999 }).length, 0);
  assert.equal(filterCards(raw, {}).length, 1);
});

const DETAILS_RAW = () => ({
  sections: [
    { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "پراید وانت" } }] },
    {
      section_name: "DESCRIPTION",
      widgets: [{ widget_type: "DESCRIPTION_ROW", data: { text: "ماشین تمیز بدون رنگ" } }],
    },
    {
      section_name: "IMAGE",
      widgets: [{ widget_type: "IMAGE_CAROUSEL", data: { items: [{ url: "a.webp" }, { url: "b.webp" }] } }],
    },
    {
      section_name: "LIST_DATA",
      widgets: [
        { widget_type: "UNEXPANDABLE_ROW", data: { title: "کارکرد", value: "۱۲۰٬۰۰۰" } },
        { widget_type: "UNEXPANDABLE_ROW", data: { title: "مدل", value: "۱۳۹۹" } },
      ],
    },
    {
      section_name: "TAGS",
      widgets: [{ widget_type: "WRAPPER_ROW", data: { chip_list: [{ title: "نمایشگاه" }] } }],
    },
    {
      section_name: "MAP",
      widgets: [{ widget_type: "MAP_ROW", data: { location: { lat: 35.7, lon: 51.4 } } }],
    },
    {
      section_name: "BREADCRUMB",
      widgets: [
        {
          widget_type: "BREADCRUMB",
          data: {
            parent_items: [
              { title: "خودرو", action: { payload: { search_data: { form_data: { data: { category: { str: { value: "vehicles" } } } } } } } },
              { title: "سواری", action: { payload: { search_data: { form_data: { data: { category: { str: { value: "cars" } } } } } } } },
            ],
          },
        },
      ],
    },
    { jsonld: { price: 2800000000, priceCurrency: "IRR" } },
  ],
});

test("details carry district and city from seo.web_info, not from the breadcrumb", () => {
  const raw = DETAILS_RAW();
  // Live shape (probe 2026-09-20, present on light / mobile-phones / apartment-rent):
  // the only structured place an ad's district lives.
  raw.seo = { web_info: { city_persian: "تهران", district_persian: "تهرانپارس جنوبی" } };
  const d = detailsOf(raw, "tok1");
  assert.equal(d.district, "تهرانپارس جنوبی");
  assert.equal(d.city, "تهران");
  // The breadcrumb holds category names, so it must never be mistaken for a city.
  assert.deepEqual(d.breadcrumb, ["خودرو", "سواری"]);
  assert.notEqual(d.city, d.breadcrumb[0]);
});

test("details without a seo block report no city rather than a breadcrumb category", () => {
  const d = detailsOf(DETAILS_RAW(), "tok1");
  assert.equal(d.district, null);
  assert.equal(d.city, null, "breadcrumb[0] is a category name, not a city");
});

test("details project specs, tags, images, map and category", () => {
  const d = detailsOf(DETAILS_RAW(), "tok1");
  assert.equal(d.title, "پراید وانت");
  assert.equal(d.price_toman, 280000000); // IRR / 10
  assert.equal(d.description, "ماشین تمیز بدون رنگ");
  assert.deepEqual(d.images, ["a.webp", "b.webp"]);
  assert.deepEqual(d.specs, [
    { title: "کارکرد", value: "۱۲۰٬۰۰۰" },
    { title: "مدل", value: "۱۳۹۹" },
  ]);
  // The caption's "تمیز" is a caption hit (condition) even here - it rides its
  // own field and never touches the table above.
  assert.deepEqual((d.caption_specs ?? []).map((s) => s.key), ["condition"]);
  assert.deepEqual(d.tags, ["نمایشگاه"]);
  assert.deepEqual(d.location, { lat: 35.7, lon: 51.4 });
  assert.deepEqual(d.category_path, ["vehicles", "cars"]);
  assert.deepEqual(d.breadcrumb, ["خودرو", "سواری"]);
  assert.equal(d.url, "https://divar.ir/v/tok1");
});

test("a caption spec the official table already has is dropped, not duplicated", () => {
  const raw = DETAILS_RAW();
  // "کارکرد" is in the official table above - a caption mileage must not echo it.
  const desc = raw.sections.find((s) => s.section_name === "DESCRIPTION");
  desc.widgets[0].data.text = "کارکرد ۱۲۰ هزار کیلومتر، ماشین سالم";
  const d = detailsOf(raw, "tokCap1");
  assert.ok(!(d.caption_specs ?? []).some((s) => s.key === "mileage_km"), "official کارکرد wins");
  assert.ok((d.caption_specs ?? []).some((s) => s.key === "condition"), "unlisted specs still mine");
});

test("details with an empty caption carry no caption_specs field at all", () => {
  const raw = DETAILS_RAW();
  const desc = raw.sections.find((s) => s.section_name === "DESCRIPTION");
  desc.widgets[0].data.text = "تماس بگیرید";
  const d = detailsOf(raw, "tokCap2");
  assert.ok(!("caption_specs" in d), "absent means nothing mineable, not an empty list");
});

test("details without price stays null and honest", () => {
  const raw = DETAILS_RAW();
  raw.sections = raw.sections.filter((s) => !s.jsonld);
  const d = detailsOf(raw, "tok2");
  assert.equal(d.price_toman, null);
  assert.equal(d.negotiable, false);
});

// --- structured extraction must beat blind regexes -----------------------

// Decoys: numbers a naive /"price":\s*(\d+)/ scan over the whole JSON would
// happily swallow. The real price lives in the jsonld block only.
test("a decoy price object earlier in the JSON cannot override the jsonld price", () => {
  const raw = DETAILS_RAW();
  // A structured object whose numeric price serialises EARLIER than the
  // jsonld block: a whole-JSON regex reads the first "price" it sees.
  raw.sections.unshift({
    section_name: "LIST_DATA",
    widgets: [{ widget_type: "GROUP_FEATURE_ROW", data: { price: 999, title: "related ad price" } }],
  });
  const d = detailsOf(raw, "tokD1");
  assert.equal(d.price_toman, 280000000, "only the top-level jsonld block decides");
});

test("a decoy has_chat boolean earlier in the JSON cannot fake chat availability", () => {
  const raw = DETAILS_RAW();
  raw.sections.unshift({
    section_name: "LIST_DATA",
    widgets: [{ widget_type: "GROUP_FEATURE_ROW", data: { title: "similar ad", has_chat: true } }],
  });
  const d = detailsOf(raw, "tokD2");
  assert.equal(d.has_chat, false, "the field is read from the payload's own chat source, never scanned out of widgets");
});

// Live 2026-09-20: the details payload carries contact.chat_enabled and no
// top-level has_chat at all, so reading the row field answered `false` for ads
// whose seller had chat switched on - and answered it the same way for both
// "no chat" and "did not say".
test("the chat flag is the contact block's, and both names come from that one source", () => {
  const raw = DETAILS_RAW();
  raw.contact = { chat_enabled: true };
  const d = detailsOf(raw, "tokD3");
  assert.equal(d.chat_enabled, true);
  assert.equal(d.has_chat, true, "has_chat and chat_enabled must never disagree");

  // A payload that also carries a (stale) row-level has_chat cannot contradict it.
  const decoy = DETAILS_RAW();
  decoy.has_chat = false;
  decoy.contact = { chat_enabled: true };
  const d2 = detailsOf(decoy, "tokD4");
  assert.equal(d2.has_chat, true);
  assert.equal(d2.chat_enabled, true);

  // No contact block at all: the row field is the only thing left to read.
  const rowOnly = DETAILS_RAW();
  rowOnly.has_chat = true;
  const d3 = detailsOf(rowOnly, "tokD5");
  assert.equal(d3.has_chat, true);
  assert.equal(d3.chat_enabled, true);
});

// Row decoration (badges, the video icon, "x minutes ago") only exists on search
// rows. Reporting [] / false for it on the details lane would read as a fact
// about an ad this lane never checked.
test("the details projection omits row-only facts instead of defaulting them", () => {
  const d = detailsOf(DETAILS_RAW(), "tokD6");
  assert.ok(!("badges" in d), "no invented empty badge list");
  assert.ok(!("has_video" in d), "no invented has_video: false");
  assert.ok(!("time_ago" in d), "no invented time_ago");
  assert.equal(d.image_count, 2, "the photo count is real here: the images are in this payload");
});

// --- specs the details payload always carried and the server used to drop ---

// Live shapes (probe 2026-09-20, light / apartment-sell / mobile-phones):
// GROUP_INFO_ROW holds the title/value pairs one level down in `items` (mileage,
// production year, colour, size, rooms), GROUP_FEATURE_ROW the amenities
// (آسانسور / پارکینگ / انباری) as title-only items, and SCORE_ROW Divar's own
// condition assessment of a car.
const RICH_DETAILS_RAW = () => ({
  sections: [
    { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "پراید ۱۳۱" } }] },
    {
      section_name: "LIST_DATA",
      widgets: [
        {
          widget_type: "GROUP_INFO_ROW",
          data: {
            items: [
              { title: "کارکرد", value: "۱۵۰۰۰۰" },
              { title: "مدل (سال تولید)", value: "۱۳۹۷ - ۲۰۱۸" },
              { title: "رنگ", value: "طوسی" },
              { title: "قیمت پایه", value: "‏۷۱۰,۰۰۰,۰۰۰ تومان" },
              { title: "بی‌ارزش", value: "" },
            ],
          },
        },
        {
          widget_type: "GROUP_FEATURE_ROW",
          data: {
            items: [
              { title: "آسانسور ندارد", icon: { icon_name: "ELEVATOR" } },
              { title: "پارکینگ" },
              { title: "بدون انباری" },
            ],
          },
        },
        {
          widget_type: "SCORE_ROW",
          data: { title: "موتور", descriptive_score: "سالم و پلمپ" },
        },
      ],
    },
  ],
  contact: { chat_enabled: true },
  webengage: { district: "aminhozour", business_type: "personal", brand_model: "Pride 131 SE" },
  seo: { web_info: { city_persian: "تهران", district_persian: "امین حضور", category_slug_persian: "خودرو سواری و وانت" } },
});

test("spec rows one level down, amenities and Divar's condition scores all surface", () => {
  const d = detailsOf(RICH_DETAILS_RAW(), "tokRich1");
  assert.deepEqual(
    d.specs,
    [
      { title: "کارکرد", value: "۱۵۰۰۰۰" },
      { title: "مدل (سال تولید)", value: "۱۳۹۷ - ۲۰۱۸" },
      { title: "رنگ", value: "طوسی" },
      { title: "قیمت پایه", value: "‏۷۱۰,۰۰۰,۰۰۰ تومان" },
    ],
    "GROUP_INFO_ROW items are specs, and an item with no value is not invented as one"
  );
  assert.deepEqual(d.amenities, ["پارکینگ"], "what the ad says it has");
  assert.deepEqual(d.amenities_absent, ["آسانسور ندارد", "بدون انباری"], "and what it says it does not - never mixed in");
  assert.deepEqual(d.condition_scores, [{ title: "موتور", value: "سالم و پلمپ" }]);
  // The filtered spec rows are the same ones the search filters ask about.
  assert.equal(d.price_toman, 710000000, "the price row is read from the specs it just collected");
  assert.equal(d.price_source, "list row 'قیمت پایه'");
});

test("the Latin district slug, the Persian category name and the canonical model ride along", () => {
  const d = detailsOf(RICH_DETAILS_RAW(), "tokRich2");
  assert.equal(d.district_slug, "aminhozour");
  assert.equal(d.district, "امین حضور", "the Persian district is not replaced by the slug");
  assert.equal(d.category_name_fa, "خودرو سواری و وانت");
  assert.equal(d.brand_model, "Pride 131 SE");
});

test("rental numbers come out as two numbers, from the rows or from webengage", () => {
  const rows = (extra) => ({
    sections: [
      { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title: "آپارتمان ۱۰۰ متری" } }] },
      { section_name: "LIST_DATA", widgets: [extra] },
    ],
    webengage: { credit: 1500000000, rent: 100000000 },
  });
  const fromRows = detailsOf(
    rows({
      widget_type: "GROUP_INFO_ROW",
      data: { items: [{ title: "ودیعه", value: "‏۱,۵۰۰,۰۰۰,۰۰۰ تومان" }, { title: "اجارهٔ ماهانه", value: "‏۱۰۰,۰۰۰,۰۰۰ تومان" }] },
    }),
    "tokRent1"
  );
  assert.equal(fromRows.deposit_toman, 1500000000);
  assert.equal(fromRows.monthly_rent_toman, 100000000);
  assert.equal(fromRows.price_toman, 100000000, "the rent is the price, exactly as the search card reports it");
  assert.match(String(fromRows.price_source), /اجاره/);
  // No rows at all: the structured numbers are rounded to the nearest thousand,
  // because the stored value keeps rounding artifacts Divar never displays.
  const fromWebengage = detailsOf(rows({ widget_type: "GROUP_INFO_ROW", data: { items: [] } }), "tokRent2");
  assert.equal(fromWebengage.deposit_toman, 1500000000);
  assert.equal(fromWebengage.monthly_rent_toman, 100000000);
});

test("a row thumbnail is never reported as a search-row fact", () => {
  const d = detailsOf(DETAILS_RAW(), "tokThumb1");
  assert.equal(d.thumbnail, "a.webp", "the first carousel image stands in for the missing row thumbnail");
});

// --- a number in the price field that is not an asking price ------------
// Sellers who will not publish a price type a fake one. Measured live
// (2026-09-20): the cheapest page of a car or phone search is entirely
// "۱,۰۰۰ تومان" ads run by dealers inviting نقد و اقساط. They are real listings,
// so they stay in the list - the number is what gets labelled.

test("the \"۱,۰۰۰ تومان\" ad keeps its number and is labelled as price-on-request", () => {
  const card = cardOf(ROW({ middle_description_text: "۱,۰۰۰ تومان" }));
  assert.equal(card.price_toman, 1000, "the seller's own number is not rewritten");
  assert.equal(card.price_is_placeholder, true);
  assert.equal(card.price_placeholder_kind, "typed_thousand");
  assert.match(String(card.price_note), /ask me for the price/);
  assert.match(String(card.price_note), /1,000 Toman/);
});

test("a repeated digit and an integer-limit price are placeholders; a cheap real ad is not", () => {
  const repeated = cardOf(ROW({ middle_description_text: "۱۱۱,۱۱۱,۱۱۱ تومان" }));
  assert.equal(repeated.price_placeholder_kind, "repeated_digits");
  const sentinel = cardOf(ROW({ middle_description_text: "۴,۲۹۴,۹۶۷,۲۹۵ تومان" }));
  assert.equal(sentinel.price_placeholder_kind, "sentinel_number");
  // 800,000 Toman for a desk is a real asking price: no flag, and the shape rule
  // must not creep up on ordinary cheap listings.
  const real = cardOf(ROW({ middle_description_text: "۸۰۰,۰۰۰ تومان" }));
  assert.equal(real.price_toman, 800000);
  assert.equal(real.price_is_placeholder, false);
  assert.equal(real.price_placeholder_kind, null);
  assert.equal(real.price_note, null);
  // Nor on a car: 1,001,000 is two digits past the cut and means what it says.
  assert.equal(cardOf(ROW({ middle_description_text: "۱,۰۰۱,۰۰۰ تومان" })).price_is_placeholder, false);
});

test("a details payload carries the same placeholder flag as its search row", () => {
  const raw = DETAILS_RAW();
  raw.sections = raw.sections.filter((s) => !s.jsonld);
  raw.sections.unshift({
    section_name: "LIST_DATA",
    widgets: [{ widget_type: "GROUP_INFO_ROW", data: { items: [{ title: "قیمت پایه", value: "۱,۰۰۰ تومان" }] } }],
  });
  const d = detailsOf(raw, "tokPh1");
  assert.equal(d.price_toman, 1000);
  assert.equal(d.price_is_placeholder, true);
  assert.equal(d.price_placeholder_kind, "typed_thousand");
  assert.match(String(d.price_note), /ask me for the price/);
});

test("a card that says nothing about its price is never flagged as a placeholder", () => {
  const negotiable = cardOf(ROW({ middle_description_text: "توافقی" }));
  assert.equal(negotiable.price_toman, null);
  assert.equal(negotiable.price_is_placeholder, false, "no number is not a fake number");
  assert.equal(negotiable.price_note, null);
});

// --- the deposit is a second price field -------------------------------
// Rent and deposit reach this server as two independent lines, so the deposit
// needs its own honesty flag: an ad can state an honest rent and still type a
// 1,000 into the deposit. Shape-only on purpose - a small deposit beside a big
// rent is a real product on Divar (ودیعه کم، اجاره بالا), not a broken number,
// and there is no deposit median anywhere to judge it against.

test("a fake deposit is labelled on its own line, and a real one is left alone", () => {
  const typed = cardOf(ROW({ middle_description_text: "۱۵,۰۰۰,۰۰۰ تومان", top_description_text: "ودیعه ۱,۰۰۰ تومان" }));
  assert.equal(typed.deposit_toman, 1000, "the seller's own number is kept");
  assert.equal(typed.price_is_placeholder, false, "the rent is honest, and that is a separate fact");
  assert.equal(typed.deposit_is_placeholder, true);
  assert.match(String(typed.deposit_note), /deposit/);
  assert.match(String(typed.deposit_note), /1,000 Toman/);
  const real = cardOf(ROW({ middle_description_text: "۱۵,۰۰۰,۰۰۰ تومان", top_description_text: "ودیعه ۳۰۰,۰۰۰,۰۰۰ تومان" }));
  assert.equal(real.deposit_toman, 300000000);
  // The flag rides only when it fires: on a probe of 358 rent ads it fired 2
  // times and never once without a fake rent beside it, so "always false" would
  // be two dead fields on every card in every list. Absent means "not a fake".
  assert.ok(!real.deposit_is_placeholder);
  assert.equal(real.deposit_note, undefined);
  // No deposit line at all (a sale ad) is not a fake deposit.
  assert.ok(!cardOf(ROW()).deposit_is_placeholder);
  assert.equal(cardOf(ROW()).deposit_note, undefined);
});

// --- a room share is not a flat ----------------------------------------
// Measured live 2026-09-21: 5 of 30 ads in a low-deposit Tehran rent search were
// همخونه, and leaving them in moved the median rent by 17.9%. The signal is the
// ad's own title, in either spelling of the compound word.

test("a room share is flagged from the ad's own title, and a whole flat is not", () => {
  const share = cardOf(ROW({ title: "خونه دارم همخونه میخام", middle_description_text: "۵,۰۰۰,۰۰۰ تومان" }));
  assert.equal(share.shared_housing, true);
  assert.match(String(share.shared_housing_note), /shared home/);
  // ZWNJ, a space and the joined form are three strings of the same word.
  assert.equal(cardOf(ROW({ title: "هم\u200Cخونه میشم" })).shared_housing, true);
  assert.equal(cardOf(ROW({ title: "هم خونه،همخونه" })).shared_housing, true);
  assert.equal(cardOf(ROW({ title: "هم اتاقی میخوام" })).shared_housing, true);
  assert.equal(cardOf(ROW({ title: "اتاق برای اجاره در ونک" })).shared_housing, true);
  // Room ads that never say همخونه - every one of these titles came back live
  // from a plain "اتاق" rent search, and none of them contains the hem-khune
  // family the first version of this rule looked for.
  assert.equal(cardOf(ROW({ title: "اجاره اتاق به یک یا دو خانم شاغل یا دانشجو" })).shared_housing, true);
  assert.equal(cardOf(ROW({ title: "اجاره ۱ اتاق از واحد ۷۰ متری به خانم" })).shared_housing, true);
  assert.equal(cardOf(ROW({ title: "اتاق مجردی ۲۰ متری سوییت" })).shared_housing, true);
  // The same search was full of WHOLE flats that merely mention their rooms, so a
  // bare "اتاق" must never be matched - it would flag half a rent list.
  assert.ok(!cardOf(ROW({ title: "دروس/۲۲۰متر/دربست/۳اتاق" })).shared_housing);
  assert.ok(!cardOf(ROW({ title: "پاسداران/فرخی یزدی/دربست/۲۵۰متر/۵اتاق" })).shared_housing);
  assert.ok(!cardOf(ROW({ title: "گاندی ۱۵۰ متر ۲ اتاق مبله" })).shared_housing);
  assert.ok(!cardOf(ROW({ title: "آپارتمان ۸۵ متری دو اتاق خواب" })).shared_housing);
  assert.ok(!cardOf(ROW({ title: "اجارهٔ سوئیت مبله" })).shared_housing);
  // Dropped after the probe: "خوابگاه" matched a whole furnished suite let as
  // staff housing, which is a unit rather than a room in a shared home.
  assert.ok(!cardOf(ROW({ title: "سوئیت مبله کاشانک مناسب خوابگاه پرسنل" })).shared_housing);
  assert.ok(!cardOf(ROW()).shared_housing);
  assert.equal(cardOf(ROW()).shared_housing_note, undefined);
});

test("the details lane carries the deposit flag and the room-share flag too", () => {
  const rent = (title, rows) => ({
    sections: [
      { section_name: "TITLE", widgets: [{ widget_type: "LEGEND_TITLE_ROW", data: { title } }] },
      { section_name: "LIST_DATA", widgets: [{ widget_type: "GROUP_INFO_ROW", data: { items: rows } }] },
    ],
  });
  const d = detailsOf(
    rent("همخونه آقا میخام", [
      { title: "ودیعه", value: "‏۱,۰۰۰ تومان" },
      { title: "اجارهٔ ماهانه", value: "‏۱۵,۰۰۰,۰۰۰ تومان" },
    ]),
    "tokShare1"
  );
  assert.equal(d.deposit_toman, 1000);
  assert.equal(d.deposit_is_placeholder, true);
  assert.equal(d.shared_housing, true);
  assert.match(String(d.shared_housing_note), /room in a shared home/);
  // A full-mortgage rental (رهن کامل) states no deposit-shaped fake: untouched.
  const rahn = detailsOf(
    rent("آپارتمان ۱۰۰ متری", [{ title: "ودیعه", value: "‏۳,۰۰۰,۰۰۰,۰۰۰ تومان" }]),
    "tokShare2"
  );
  assert.ok(!rahn.deposit_is_placeholder);
  assert.ok(!rahn.shared_housing);
  assert.equal(rahn.shared_housing_note, undefined);
});

// --- price_reading: the same finding as evidence --------------------------
// price_is_placeholder / price_placeholder_kind / price_note say WHAT was
// found. price_reading says what was measured, how strong the evidence is and
// which numbers it was judged against - so a caller can weigh the finding
// instead of trusting a boolean. It is absent when nothing fired: "no rule
// spoke about this number" is not the same claim as "this number is verified".

test("a typed-thousand price carries its reading, its rule and its strength", () => {
  const card = cardOf(ROW({ middle_description_text: "۱,۰۰۰ تومان" }));
  assert.equal(card.price_is_placeholder, true, "the legacy flag is untouched");
  assert.equal(card.price_placeholder_kind, "typed_thousand");
  assert.match(String(card.price_note), /ask me for the price/);
  const reading = card.price_reading;
  assert.ok(reading, "a flagged card carries the structured reading too");
  assert.equal(reading.stated_toman, 1000, "the seller's own number is never replaced");
  assert.equal(reading.read, "ask_on_request");
  assert.equal(reading.strength, "certain", "a shape needs no sample to be sure about");
  assert.equal(reading.because.length, 1);
  assert.equal(reading.because[0].signal, "typed_thousand");
  assert.equal(reading.because[0].strength, "certain");
  assert.match(String(reading.because[0].fact), /ask me for the price/);
  assert.equal(reading.because[0].evidence.rule, "price <= 1000", "the rule is the evidence for a shape");
  assert.ok(String(reading.because[0].fact).length < 120, "a fact, not the note again");
});

test("a repeated-digit price reads with its own rule", () => {
  const card = cardOf(ROW({ middle_description_text: "۱۱۱,۱۱۱,۱۱۱ تومان" }));
  assert.equal(card.price_placeholder_kind, "repeated_digits");
  assert.equal(card.price_reading.because[0].signal, "repeated_digits");
  assert.equal(card.price_reading.because[0].evidence.rule, "one digit repeated five or more times");
});

test("an honest number carries no reading at all - nothing fired", () => {
  const card = cardOf(ROW());
  assert.equal(card.price_toman, 280000000);
  assert.ok(!("price_reading" in card), "absent means no rule spoke, not a clean bill of health");
  // "توافقی" is no number at all, which is a different fact from a fake one.
  const negotiable = cardOf(ROW({ middle_description_text: "توافقی" }));
  assert.ok(!("price_reading" in negotiable));
});

test("the details lane reads a typed-thousand price exactly as the row lane does", () => {
  const raw = DETAILS_RAW();
  raw.sections = raw.sections.filter((s) => !s.jsonld);
  raw.sections.push({ jsonld: { price: 10000, priceCurrency: "IRR" } });
  const d = detailsOf(raw, "tokRead1");
  assert.equal(d.price_toman, 1000);
  assert.equal(d.price_is_placeholder, true);
  assert.equal(d.price_reading.read, "ask_on_request");
  assert.equal(d.price_reading.because[0].signal, "typed_thousand");
  assert.equal(d.price_reading.stated_toman, 1000);
});
