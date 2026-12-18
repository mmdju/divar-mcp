// Projection layer: raw Divar JSON -> small, high-signal objects.
//
// This is the whole point of the server. One details page is ~24KB of
// widget wrappers and tracking; a search page is 24 ads of the same. An
// agent cannot afford any of that, so every tool returns compact records
// built here and nothing else.
//
// Field paths were verified against the live API (probe, 2026-09-16):
// search rows live on list_widgets[].data (title, token, Persian price
// lines, image thumbnails); details live on sections[] widgets
// (TITLE / DESCRIPTION / IMAGE / LIST_DATA / TAGS / MAP). Prices arrive
// as Persian strings ("۱۳۵,۰۰۰,۰۰۰ تومان") or IRR numbers - both are
// normalised to Toman. "توافقی" (negotiable) is not a price: it stays
// null rather than becoming a misleading 0.

import {
  ATTRIBUTION,
  CATEGORIES,
  CATEGORY_ALIASES,
  CATEGORY_FILTERS,
  CITIES,
  DIVAR_SITE,
  TTL,
  leafAcceptsFilter,
} from "./config.js";
import { cached } from "./cache.js";
import { UpstreamError, divarCall } from "./http.js";
import { adUrl, faFold, imageUrl, num, short, str, toman, tomanFromRial } from "./normalize.js";
import { captionSpecsOf, type CaptionSpec } from "./caption.js";

// Why a number in the price field is not an asking price. Sellers who will not
// publish a price type a fake one instead; on Divar that is 1,000 Toman (measured
// live: the cheapest page of cars and phones is entirely "۱,۰۰۰ تومان" ads run by
// dealers inviting نقد و اقساط), sometimes a repeated digit (111,111,111) or an
// int-limit number. Those are real listings and stay in every list - hiding them
// would hide supply - so `price_toman` keeps the seller's number and these say
// how to read it.
export type PricePlaceholderKind =
  | "typed_thousand"
  | "repeated_digits"
  | "sentinel_number"
  // Set by the tools layer, which is the only place that has a market sample.
  | "far_below_market";

export interface PricePlaceholder {
  kind: PricePlaceholderKind;
  note: string;
  // The same finding as a fact an agent can weigh instead of prose it must
  // trust: what was measured, and which rule fired (see PriceReading).
  fact: string;
  evidence: Record<string, unknown>;
}

// --- price reading ------------------------------------------------------
//
// One number in a price field can be read two ways, and the caller - not this
// server - should be the one deciding which reading to act on. So every finding
// travels as a SIGNAL: what was seen, how strong the evidence is, and the
// numbers it was judged against. `strength` is the honest part of the design:
//   - "certain": a shape that needs no sample (۱,۰۰۰ Toman is nobody's asking
//     price anywhere on Divar), true whatever the market does tomorrow;
//   - "strong": measured against a sample this call actually fetched, with the
//     median and the sample size in `evidence` so the caller can re-judge it;
//   - "weak": a softer hint - kept for signals whose evidence is thin.
// Nothing is hidden and nothing is decided here: an ad with a signal is still in
// every list, still counted, and the legacy price_is_placeholder / price_note
// fields ride beside this block unchanged.
export type PriceSignalName = PricePlaceholderKind;
export type PriceSignalStrength = "certain" | "strong" | "weak";

export interface PriceSignal {
  signal: PriceSignalName;
  strength: PriceSignalStrength;
  fact: string;
  evidence: Record<string, unknown>;
}

// What the number IS, in one word: the seller will not state a price
// (ask_on_request), or the number looks like a price but sits implausibly low
// against a measured market (suspect). Both are readings of the same field.
export type PriceReadingKind = "ask_on_request" | "suspect";

export interface PriceReading {
  // The seller's own number, always as typed - the reading never replaces it.
  stated_toman: number;
  read: PriceReadingKind;
  // The strongest evidence behind the reading.
  strength: PriceSignalStrength;
  because: PriceSignal[];
}

const SIGNAL_STRENGTH: Record<PriceSignalName, PriceSignalStrength> = {
  typed_thousand: "certain",
  repeated_digits: "certain",
  sentinel_number: "certain",
  // Only ever set by the tools layer, which is where a market sample exists.
  far_below_market: "strong",
};

const STRENGTH_RANK: Record<PriceSignalStrength, number> = { weak: 0, strong: 1, certain: 2 };

// Shape-only reading, for the lanes that have no sample to judge against
// (search rows, ad_details, get_ads_batch).
export function priceReadingOf(price: number | null): PriceReading | null {
  const p = pricePlaceholderOf(price);
  if (p === null || price === null) return null;
  return {
    stated_toman: Math.round(price),
    read: p.kind === "far_below_market" ? "suspect" : "ask_on_request",
    strength: SIGNAL_STRENGTH[p.kind],
    because: [{ signal: p.kind, strength: SIGNAL_STRENGTH[p.kind], fact: p.fact, evidence: p.evidence }],
  };
}

// Add a signal to a reading (or start one), keeping the strongest strength and
// letting a certain shape outrank a measured market every time: "the seller
// typed ۱,۰۰۰" does not become weaker because a sample was also consulted.
export function addPriceSignal(
  reading: PriceReading | null,
  signal: PriceSignal,
  stated: number
): PriceReading {
  const because = [...(reading?.because ?? []), signal];
  const strength = because.reduce<PriceSignalStrength>(
    (best, s) => (STRENGTH_RANK[s.strength] > STRENGTH_RANK[best] ? s.strength : best),
    "weak"
  );
  return {
    stated_toman: reading?.stated_toman ?? Math.round(stated),
    read: because.some((s) => s.strength === "certain") ? "ask_on_request" : "suspect",
    strength,
    because,
  };
}

// The market-side signal, built where the sample is: the price, the median it
// was judged against, how much of that median it is, and how many ads the
// median rests on. Every number is in `evidence`, so a caller that disagrees
// with the 5% rule can read the share and decide for itself.
export function marketSignal(price: number, medianToman: number, basis: string, sampleAds: number): PriceSignal {
  // Three significant digits, not one decimal: a live car sample had a
  // 10,000-Toman ad beside a 2,075,000,000 median, and rounding that share to
  // one decimal published "0%" - a number that says nothing and reads like a
  // bug. Below 0.01% the sentence says "under 0.01%" instead of printing a
  // string of zeros, while `evidence` keeps the real ratio.
  const share = Number(((price / medianToman) * 100).toPrecision(3));
  return {
    signal: "far_below_market",
    strength: "strong",
    fact:
      `${price.toLocaleString("en-US")} Toman is ${share < 0.01 ? "under 0.01%" : `${share}%`} of ${basis} ` +
      `(${Math.round(medianToman).toLocaleString("en-US")} Toman over ${sampleAds} ad(s)) - too cheap for this market to be a bargain.`,
    evidence: {
      basis,
      median_toman: Math.round(medianToman),
      sample_ads: sampleAds,
      share_percent: share,
      threshold_percent: 5,
    },
  };
}

// Detects the placeholder shapes that need no sample to be sure about: a price
// at or under 1,000 Toman (nothing on Divar trades that cheap), a single digit
// repeated five or more times, and the int-limit values people type to mean "no
// price". Anything subtler - "10,000,000 Toman for a Pride" - needs a market
// sample and is flagged by the tools layer instead (flagFarBelowMarket).
// A real ad is never flagged: 800,000 Toman for a desk is left alone.
export function pricePlaceholderOf(price: number | null): PricePlaceholder | null {
  if (price === null || !Number.isFinite(price)) return null;
  const shown = Math.round(price).toLocaleString("en-US");
  if (price <= 1000) {
    return {
      kind: "typed_thousand",
      note:
        `The seller typed ${shown} Toman into the price field - on Divar that is how people say "ask me for the price" ` +
        "(نقد و اقساط / تماس بگیرید), not an asking price. Treat the ad as price-on-request.",
      // One short line, not the note again: the note is prose for a human, this
      // is the fact for a machine, and a page where every card is flagged pays
      // for both.
      fact: `${shown} Toman is the shape sellers type to mean "ask me for the price", so the field is not an asking price.`,
      evidence: { rule: "price <= 1000" },
    };
  }
  if (/^(\d)\1{4,}$/.test(String(Math.round(price)))) {
    return {
      kind: "repeated_digits",
      note:
        `The price is a repeated digit (${shown} Toman) - a placeholder typed so the ad sorts to the top of ` +
        "price-sorted lists, not an asking price.",
      fact: `${shown} Toman is one digit repeated - typed to top a price-sorted list, not an asking price.`,
      evidence: { rule: "one digit repeated five or more times" },
    };
  }
  if (price >= 1_000_000_000_000 || price === 2_147_483_647 || price === 4_294_967_295) {
    return {
      kind: "sentinel_number",
      note: `The price is ${shown} Toman - an integer-limit value nobody asks: a placeholder, not an asking price.`,
      fact: `${shown} Toman is an integer-limit value nobody asks - typed to mean "no price".`,
      evidence: { rule: "price >= 1e12 or an int32/int64 limit" },
    };
  }
  return null;
}

// The tools layer knows one thing the projection cannot: what the market for this
// query costs. An ad priced far under that median carries a real-looking number
// that still is not an asking price, so it gets the same flag with the evidence
// in its note (the sample median it was judged against).
// A rent list holds two different products side by side: a whole unit, and a
// room in a shared one (همخونه / هماتاقی). The second is priced as a room, and
// live 2026-09-21 a Tehran rent search capped at a 300,000,000-Toman deposit
// came back with 5 room shares among 30 ads - leaving them in moved the median
// rent from 14,000,000 to 16,500,000 Toman (17.9%), which is the difference
// between "around the market" and "over it" for an honest unit. The signal is
// the ad's OWN title wording, so every alternative below was measured on live
// rent searches first:
//   - the hem-khune/hem-otaqi family in its three spellings (ZWNJ, space,
//     joined - faFold keeps ZWNJ, so they are three different byte sequences);
//   - "اجاره اتاق" / "اتاق از واحد" / "اتاق مجرد" / "اتاق برای اجاره" - live, a
//     "اتاق" search returned room ads titled "اجاره اتاق به یک یا دو خانم" and
//     "اجاره ۱ اتاق از واحد ۷۰ متری", which the family above does not reach;
//   - a bare "اتاق" is deliberately NOT matched: the same search returned whole
//     flats titled "دربست ۵ اتاق" and "۲ اتاق مبله", which a bare match flags.
//   - "اتاق <size> متری مجرد" ("یک اتاق ۱۵ متری مجردی") was probed and left out:
//     over 238 live ads on eight queries the rule hit 2 ads and both were real
//     rooms (whole flats using "مناسب مجرد" / "خانه مجردی" were untouched), so
//     the precision was perfect - but 2 ads cannot move a median, and a rule that
//     cannot move a median is one more thing to break later.
// "خوابگاه" was removed after this probe: its only live hit was "سوئیت مبله کاشانک
// مناسب خوابگاه پرسنل" - a whole furnished suite let as staff housing, not a
// room in a shared home. A room share that does not say so is indistinguishable
// from a cheap small unit, so the note says that instead of letting the flag read
// like a guarantee.
const SHARED_HOUSING_RE =
  /هم[\s\u200C]?خونه|هم[\s\u200C]?خانه|هم[\s\u200C]?اتاقی|هم[\s\u200C]?اتاق|اجاره[\s\u200C]?اتاق|اتاق[\s\u200C]+از[\s\u200C]|اتاق[\s\u200C]+مجرد|اتاق[\s\u200C]+برای[\s\u200C]+اجاره/;

export const SHARED_HOUSING_NOTE =
  "The ad's own title says همخونه / هماتاقی / اجاره اتاق: it is a room in a shared home, not a whole unit, so " +
  "this number is a room's price rather than a flat's rent. A room share that does not say so in its title looks " +
  "like any other cheap ad - the flag follows the wording, it is not a guarantee.";

export function sharedHousingOf(title: string | null): boolean {
  return SHARED_HOUSING_RE.test(faFold(str(title)));
}

// The deposit is a second price field and gets the same honesty treatment as the
// first: the rent and the deposit reach this server as two independent lines, so
// a rental with an honest rent can still carry a typed 1,000 in its deposit.
// Shape-only on purpose - there is no "far below market" layer here, because a
// small deposit beside a high rent is a real product on Divar (ودیعه کم، اجاره
// بالا), not a broken number, and there is no deposit median to judge it against.
export function depositPlaceholderOf(deposit: number | null): string | null {
  if (deposit === null || pricePlaceholderOf(deposit) === null) return null;
  return (
    `The deposit (ودیعه) line reads ${Math.round(deposit).toLocaleString("en-US")} Toman - the shape people use when ` +
    "they will not state a number (on Divar that is how they say \"call me\"), so the deposit is on request rather " +
    "than this figure. The rent beside it is a separate number."
  );
}

export function flagFarBelowMarket(card: AdCard, medianToman: number, basis: string, sampleAds: number): AdCard {
  if (card.price_is_placeholder || card.price_toman === null || medianToman <= 0) return card;
  if (card.price_toman >= medianToman * 0.05) return card;
  const signal = marketSignal(card.price_toman, medianToman, basis, sampleAds);
  return {
    ...card,
    // The legacy flag stays exactly as it was - one boolean, one prose note -
    // and the structured reading rides beside it (see PriceReading).
    price_is_placeholder: true,
    price_placeholder_kind: "far_below_market",
    price_note:
      `${card.price_toman.toLocaleString("en-US")} Toman is under 5% of ${basis} ` +
      `(${Math.round(medianToman).toLocaleString("en-US")} Toman) - far too cheap for this market, so it is a ` +
      "placeholder price rather than a bargain.",
    price_reading: addPriceSignal(card.price_reading ?? null, signal, card.price_toman),
  };
}

export interface AdCard {
  token: string;
  title: string;
  price_toman: number | null;
  negotiable: boolean;
  // True when the number in the price field is not the seller's asking price
  // (see pricePlaceholderOf). The ad itself is fine - this is about the number.
  price_is_placeholder: boolean;
  price_placeholder_kind: PricePlaceholderKind | null;
  price_note: string | null;
  district: string | null;
  city: string | null;
  time_ago: string | null;
  image_count: number;
  has_chat: boolean;
  // Row badges, read live from red_text (e.g. "نردبان شده", "فروشگاه")
  // and the photo/video tag icon (CAMERA vs VIDEOCAM).
  badges: string[];
  has_video: boolean;
  url: string | null;
  // The row's own thumbnail (image_url). Agents that render cards need it, and
  // it costs nothing - it is already in the response we fetched.
  thumbnail: string | null;
  // Rent rows carry TWO numbers on purpose: the top line is the deposit (ودیعه)
  // and the middle line is the monthly rent (اجاره), or "رهن کامل" when the rent
  // is zero. price_toman stays the monthly rent so it matches what Divar shows as
  // the price, and the deposit rides beside it - for a renter it is usually the
  // bigger number, and dropping it made whole rentals look like they cost one
  // month's rent.
  deposit_toman: number | null;
  // Present only when a signal fired (see PriceReading): absent means no rule
  // spoke about this number, not that the number was verified. The legacy
  // price_is_placeholder / price_placeholder_kind / price_note fields stay
  // exactly where they were - this block is the same finding as evidence.
  price_reading?: PriceReading;
  // Present ONLY when the number in the deposit field is not the seller's
  // deposit (see depositPlaceholderOf). The ad is fine - this is about the
  // number, exactly like price_is_placeholder above, with one difference that
  // the probe bought: the price fields are always present because the price is
  // the number every caller reads, while these fire on 3 ads out of 358 - so
  // "always false" would add two dead fields to every card in every list. Absent
  // means "that line is not a placeholder".
  deposit_is_placeholder?: true;
  deposit_note?: string;
  // Same contract, for the rental product: present only when the ad's own title
  // says this is a room in a shared home rather than a whole unit, so a rent
  // median can leave it out (market_price does) while every list still shows it.
  shared_housing?: true;
  shared_housing_note?: string;
}

// The details payload carries none of the row decoration: badges ("boosted" /
// "shop"), the video tag and the "x minutes ago" line live on the search ROW.
// They are omitted here rather than defaulted, because `has_video: false` or
// `badges: []` would read as facts about an ad this lane never checked.
// Absent means "search_ads has it", not "no video".
export interface AdDetails extends Omit<AdCard, "badges" | "has_video" | "time_ago"> {
  description: string | null;
  images: string[];
  specs: Array<{ title: string; value: string }>;
  // Specs the seller wrote into the free-text caption instead of the official
  // table (see caption.ts). Present only when something was found: absent means
  // the caption held nothing mineable, never "the specs are complete". The
  // official `specs` above always win - a caption hit for a spec the table
  // already has is dropped, never duplicated.
  caption_specs?: CaptionSpec[];
  tags: string[];
  location: { lat: number | null; lon: number | null } | null;
  category_path: string[];
  breadcrumb: string[];
  // Three fields the details payload has always carried and this server used to
  // drop on the floor. None of them costs an extra request.
  // seo.unavailable_after - when the ad is taken down; an ad that expires in two
  // days is a different proposition from one that expires next month.
  expires_at: string | null;
  // contact.chat_enabled - whether the seller can be messaged at all. The same
  // fact as has_chat in this payload (both are filled from contact.chat_enabled,
  // see chatOf), kept under both names because 0.5.0 shipped this one.
  chat_enabled: boolean;
  // webengage.business_type / business_ref - "personal" or a store, and for a
  // store the brand token behind divar.ir/pro/<token>.
  seller_type: string | null;
  business_token: string | null;
  // Where price_toman came from: "jsonld", the LIST_DATA row it was read from
  // ("list row 'قیمت پایه'") or the structured fallback ("webengage.price"). Null
  // when the payload carries no price at all - which is information, not a gap to
  // paper over.
  price_source: string | null;
  // Rentals only: the deposit (ودیعه) and the monthly rent (اجاره) as separate
  // numbers, because a single "price" cannot hold both.
  deposit_toman: number | null;
  monthly_rent_toman: number | null;
  // GROUP_FEATURE_ROW items: آسانسور / پارکینگ / انباری and friends. These are
  // the amenities the search filters ask for, so a caller that filtered on them
  // should be able to see them confirmed on the ad.
  amenities: string[];
  // The same row also states what a place does NOT have - live text reads
  // "آسانسور ندارد" right beside a bare "انباری" - and mixing the two would tell
  // a skimming caller that an ad has an elevator when it says the opposite.
  amenities_absent: string[];
  // GROUP_FEATURE_ROW aside, Divar ships its own condition assessment for cars
  // in SCORE_ROW (موتور / وضعیت شاسی‌ها / بدنه / گیربکس = سالم و پلمپ, خط و خش
  // جزیی, تعیین‌نشده). It is free, needs no login, and was being thrown away.
  condition_scores: Array<{ title: string; value: string }>;
  // webengage.district is the Latin slug ("kooy-e-ferdos") while the row's city
  // and district are Persian; both are useful for different joins.
  district_slug: string | null;
  // The Persian name of the leaf ("خودرو سواری و وانت"), which the breadcrumb
  // path alone does not state as a category label.
  category_name_fa: string | null;
  // webengage.brand_model is the canonical model string ("Toyota Yaris Sedan
  // 1500cc") - the same value the search filter resolves to, so an agent can
  // compare ads by model without re-resolving text.
  brand_model: string | null;
}

// --- search rows -------------------------------------------------------

function priceFromRow(data: any): { price: number | null; negotiable: boolean } {
  // Live shape: middle_description_text holds the price ("۲۸۰,۰۰۰,۰۰۰ تومان"
  // or "توافقی"); top holds mileage/condition ("۶۰۰,۰۰۰ کیلومتر"). The middle
  // line is authoritative when present: falling through to top lets a salary
  // line ("حداکثر ۱۰۰ میلیون تومان") fake a price for a non-price ad
  // ("پرداخت ماهانه"). So middle decides alone; top is only a fallback
  // when middle is empty.
  const middle = str(data?.middle_description_text);
  const top = str(data?.top_description_text);
  if (middle) {
    const p = toman(middle);
    if (p !== null) return { price: p, negotiable: false };
    return /توافق|تماس/.test(faFold(middle)) ? { price: null, negotiable: true } : { price: null, negotiable: false };
  }
  if (top) {
    const p = toman(top);
    if (p !== null) return { price: p, negotiable: false };
    if (/توافق|تماس/.test(faFold(top))) return { price: null, negotiable: true };
  }
  return { price: null, negotiable: false };
}

export function cardOf(data: any): AdCard {
  const token = str(data?.token ?? data?.action?.payload?.token);
  const { price, negotiable } = priceFromRow(data);
  const placeholder = pricePlaceholderOf(price);
  const priceReading = priceReadingOf(price);
  const topText = str(data?.top_description_text);
  const deposit = /ودیعه/.test(faFold(topText)) ? toman(topText) : null;
  const depositNote = depositPlaceholderOf(deposit);
  const title = str(data?.title);
  const shared = sharedHousingOf(title);
  // Badges: red_text holds labels ("boosted" for نردبان شده, "shop" for
  // فروشگاه, sometimes both); the thumbnail tag icon tells CAMERA (photos,
  // text is the count) from VIDEOCAM (has video).
  const badges: string[] = [];
  if (str(data?.red_text).includes("نردبان")) badges.push("boosted");
  if (str(data?.red_text).includes("فروشگاه")) badges.push("shop");
  const iconName = str(data?.image_top_left_tag?.icon?.icon_name);
  return {
    token,
    title,
    price_toman: price,
    negotiable,
    price_is_placeholder: placeholder !== null,
    price_placeholder_kind: placeholder?.kind ?? null,
    price_note: placeholder?.note ?? null,
    ...(priceReading ? { price_reading: priceReading } : {}),
    district: str(data?.action?.payload?.web_info?.district_persian) || null,
    city: str(data?.action?.payload?.web_info?.city_persian) || null,
    time_ago: str(data?.bottom_description_text) || null,
    image_count: num(data?.image_count, 0),
    has_chat: data?.has_chat === true,
    badges,
    has_video: iconName === "VIDEOCAM",
    url: adUrl(token, DIVAR_SITE),
    thumbnail: str(data?.image_url) || null,
    deposit_toman: deposit,
    ...(depositNote ? { deposit_is_placeholder: true as const, deposit_note: depositNote } : {}),
    ...(shared ? { shared_housing: true as const, shared_housing_note: SHARED_HOUSING_NOTE } : {}),
  };
}

export function filterCards(
  raw: any,
  opts: { minPrice?: number; maxPrice?: number; onlyPhoto?: boolean; onlyVideo?: boolean }
): AdCard[] {
  const rows = (raw?.list_widgets ?? []).filter((w: any) => str(w?.widget_type).includes("POST"));
  const out: AdCard[] = [];
  for (const row of rows) {
    const card = cardOf(row?.data ?? {});
    if (!card.token || !card.title) continue;
    if (opts.onlyPhoto && card.image_count < 1) continue;
    if (opts.onlyVideo && !card.has_video) continue;
    if (opts.minPrice !== undefined && (card.price_toman === null || card.price_toman < opts.minPrice)) continue;
    if (opts.maxPrice !== undefined && (card.price_toman === null || card.price_toman > opts.maxPrice)) continue;
    out.push(card);
  }
  return out;
}

// --- details -----------------------------------------------------------

function sectionsOf(raw: any): any[] {
  return Array.isArray(raw?.sections) ? raw.sections : [];
}

// The details payload carries its own top-level jsonld block:
// { price: <IRR number>, priceCurrency: "IRR" }. Reading it directly (instead
// of regexing the whole serialized page) survives decoy price objects inside
// widgets and shape changes elsewhere in the payload.
function jsonldOf(raw: any): { price?: unknown; priceCurrency?: unknown } | null {
  for (const sec of sectionsOf(raw)) {
    if (sec && typeof sec === "object" && "jsonld" in sec) return sec.jsonld ?? null;
  }
  return null;
}

// Chat availability. On the details payload it is contact.chat_enabled that
// exists - the top-level has_chat is a SEARCH ROW field and is simply absent
// here (checked live 2026-09-20), so reading it answered `false` for ads whose
// seller had chat switched on. The row field stays as the fallback for payloads
// that carry no contact block, and both output fields are filled from this one
// function so they can never contradict each other.
function chatOf(raw: any): boolean {
  if (typeof raw?.contact?.chat_enabled === "boolean") return raw.contact.chat_enabled;
  return raw?.has_chat === true;
}

function widgetText(raw: any, section: string, type: string): string | null {
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== section) continue;
    for (const w of sec?.widgets ?? []) {
      if (w?.widget_type !== type) continue;
      const t = str(w?.data?.text) || str(w?.data?.title);
      if (t) return t;
    }
  }
  return null;
}

export function detailsOf(raw: any, token: string): AdDetails {
  const title = widgetText(raw, "TITLE", "LEGEND_TITLE_ROW") ?? "";
  // Price comes from the payload's own jsonld block (IRR -> Toman).
  const jsonld = jsonldOf(raw);
  const irrPrice =
    jsonld && jsonld.priceCurrency === "IRR" ? tomanFromRial(jsonld.price) : null;

  // LIST_DATA is a mixed bag: UNEXPANDABLE_ROW carries title/value pairs,
  // GROUP_INFO_ROW carries the SAME shape one level down in `items`, and
  // GROUP_FEATURE_ROW/SCORE_ROW carry the amenities and Divar's condition
  // assessment. Reading only UNEXPANDABLE_ROW silently dropped the specs that
  // decide a purchase - mileage, production year and colour on a car; size, year
  // built and rooms on a home; elevator/parking/storage on either.
  const specs: Array<{ title: string; value: string }> = [];
  const amenities: string[] = [];
  const amenitiesAbsent: string[] = [];
  const conditionScores: Array<{ title: string; value: string }> = [];
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== "LIST_DATA") continue;
    for (const w of sec?.widgets ?? []) {
      const type = str(w?.widget_type);
      if (type === "GROUP_INFO_ROW") {
        for (const it of w?.data?.items ?? []) {
          const t = str(it?.title);
          const v = str(it?.value);
          if (t && v) specs.push({ title: t, value: v });
        }
        continue;
      }
      if (type === "GROUP_FEATURE_ROW") {
        // items here are {title, icon} - the title is the amenity, there is no
        // value to pair it with - and a title can be a NEGATIVE ("آسانسور
        // ندارد"). The two lists are reported apart so neither is mistaken for
        // the other, and nothing is dropped.
        for (const it of w?.data?.items ?? []) {
          const t = str(it?.title);
          if (!t) continue;
          if (/(ندارد|ندارند|نیست|بدون)/.test(faFold(t))) amenitiesAbsent.push(t);
          else amenities.push(t);
        }
        continue;
      }
      if (type === "SCORE_ROW") {
        const t = str(w?.data?.title);
        const v = str(w?.data?.descriptive_score);
        if (t && v) conditionScores.push({ title: t, value: v });
        continue;
      }
      const t = str(w?.data?.title);
      const v = str(w?.data?.value);
      if (t && v) specs.push({ title: t, value: v });
    }
  }

  // jsonld is the documented price source, but it is NOT the live one: every
  // details payload checked on 2026-09-20 (light, mobile-phones, apartment-rent)
  // shipped no jsonld at all, and the only price in the payload is a LIST_DATA
  // row - "قیمت پایه" for cars, "قیمت" for phones, "اجارهٔ ماهانه" for rentals.
  // Without this fallback price_toman was null for every ad fetched live, which
  // silently took the price out of ad_details, compare_ads and every verdict
  // market_price could have given.
  //
  // Rows are matched by exact (folded) title, never by scanning the payload for
  // "تومان": a deposit (ودیعه) is a different number from a price. For rentals
  // the row that agrees with the search card is the monthly rent (اجاره), so an
  // ad with only a deposit line (رهن کامل) stays null in both lanes instead of
  // reporting a deposit as a price.
  const foldedTitle = (s: { title: string }) => faFold(s.title).replace(/\s+/g, " ").trim();
  const rowPrice = (() => {
    const exact = (name: string) => specs.find((s) => foldedTitle(s) === name);
    const sale = exact("قیمت پایه") ?? exact("قیمت");
    if (sale) {
      const v = toman(sale.value);
      if (v !== null) return { value: v, source: `list row '${sale.title}'` };
    }
    const rent = specs.find((s) => /^اجاره/.test(foldedTitle(s)));
    if (rent) {
      const v = toman(rent.value);
      if (v !== null) return { value: v, source: `list row '${rent.title}'` };
    }
    return { value: null as number | null, source: null as string | null };
  })();

  // Structured fallback: webengage carries the same numbers as integers. They
  // agree with the displayed text to within under 1000 Toman - the stored value
  // keeps rounding artifacts (15,000,000,512 for an ad Divar shows as
  // 15,000,000,000) - so the displayed text stays primary and these are used only
  // when nothing else is there, rounded to the nearest thousand so no artifact
  // ever reaches a caller.
  const wa = raw?.webengage ?? {};
  const round1000 = (n: number | null): number | null => (n === null ? null : Math.round(n / 1000) * 1000);
  const waPrice = round1000(toman(wa.price));
  const priceToman = irrPrice ?? rowPrice.value ?? waPrice;
  const priceSource =
    irrPrice !== null ? "jsonld" : (rowPrice.source ?? (waPrice !== null ? "webengage.price" : null));

  // Rental numbers. A single `price` cannot hold both, so they are reported
  // separately: the row text first (what the ad displays), the structured values
  // as the fallback. "0" from Divar means "none" here, and toman() already turns
  // 0 into null rather than a fake zero.
  const depositRow = specs.find((s) => /ودیعه/.test(foldedTitle(s)));
  const rentRow = specs.find((s) => /^اجاره/.test(foldedTitle(s)));
  const depositToman = (depositRow ? toman(depositRow.value) : null) ?? round1000(toman(wa.credit));
  const monthlyRentToman = (rentRow ? toman(rentRow.value) : null) ?? round1000(toman(wa.rent));

  const pricePlaceholder = pricePlaceholderOf(priceToman);
  const priceReading = priceReadingOf(priceToman);
  // Both flags come from one field on this lane (the deposit row), and both
  // ride on each card: a shortlist of rentals cannot be read without them.
  const depositNote = depositPlaceholderOf(depositToman);
  const shared = sharedHousingOf(title);

  const tags: string[] = [];
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== "TAGS") continue;
    for (const w of sec?.widgets ?? []) {
      // Live shape: chip_list is {chips:[{text,...}]}, not a bare array.
      const chips = Array.isArray(w?.data?.chip_list)
        ? w.data.chip_list
        : (w?.data?.chip_list?.chips ?? []);
      if (!Array.isArray(chips)) continue;
      for (const c of chips) {
        const t = str(c?.title ?? c?.text);
        if (t) tags.push(t);
      }
    }
  }

  const images: string[] = [];
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== "IMAGE") continue;
    for (const w of sec?.widgets ?? []) {
      const items = w?.data?.items;
      if (!Array.isArray(items)) continue;
      for (const it of items) {
        // Live shape: {image:{url, thumbnail_url}}.
        const u = imageUrl(it?.image ?? it) ?? str(it?.url);
        if (u) images.push(u);
      }
    }
  }

  let location: AdDetails["location"] = null;
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== "MAP") continue;
    // Live shape: location.exact_data.point.{latitude,longitude}.
    const loc = sec?.widgets?.[0]?.data?.location;
    const pt = loc?.exact_data?.point ?? loc;
    if (pt) {
      const lat = num(pt?.latitude ?? pt?.lat, 0) || null;
      const lon = num(pt?.longitude ?? pt?.lon ?? pt?.lng, 0) || null;
      if (lat !== null || lon !== null) location = { lat, lon };
    }
  }

  const breadcrumb: string[] = [];
  const slugs: string[] = [];
  for (const sec of sectionsOf(raw)) {
    if (sec?.section_name !== "BREADCRUMB") continue;
    for (const p of sec?.widgets?.[0]?.data?.parent_items ?? []) {
      const t = str(p?.title);
      if (t) breadcrumb.push(t);
      const slug = p?.action?.payload?.search_data?.form_data?.data?.category?.str?.value;
      if (typeof slug === "string" && slug) slugs.push(slug);
    }
  }

  const description = widgetText(raw, "DESCRIPTION", "DESCRIPTION_ROW");
  const negotiable = !priceToman && /توافق/.test(faFold(description ?? ""));
  // Caption mining runs on the RAW caption (description is cut to 600 chars for
  // display - a spec past that cut would otherwise never be seen). Hits for
  // specs the official table already carries are dropped inside captionSpecsOf.
  const captionSpecs = captionSpecsOf(description, specs.map((s) => s.title));
  // District and city come from the payload's own seo.web_info block (verified
  // live 2026-09-20 on light / mobile-phones / apartment-rent: both keys are
  // present, while the widgets only carry them baked into a subtitle like
  // "لحظاتی پیش در تهران، تهرانپارس جنوبی"). The breadcrumb is deliberately NOT
  // a fallback: it carries category names ("وسایل نقلیه", "خودرو"), and using
  // its first entry as the city reported "خودرو" as the city of a car ad.
  const webInfo = raw?.seo?.web_info ?? raw?.seo?.post_seo_schema?.web_info ?? {};
  const district = str(webInfo.district_persian) || null;
  const city = str(webInfo.city_persian) || null;

  // Present on every details payload checked (light / mobile-phones /
  // apartment-rent). Kept nullable rather than defaulted: a missing expiry is
  // "unknown", and reporting an unknown as a date would be worse than null.
  const expiresAt = str(raw?.seo?.unavailable_after) || null;
  const sellerType = str(raw?.webengage?.business_type) || null;
  // Empty string for a private seller - null says "not a store" without implying
  // a token that does not exist.
  const businessToken = str(raw?.webengage?.business_ref) || null;

  return {
    token,
    title,
    price_toman: priceToman,
    price_source: priceSource,
    price_is_placeholder: pricePlaceholder !== null,
    price_placeholder_kind: pricePlaceholder?.kind ?? null,
    price_note: pricePlaceholder?.note ?? null,
    ...(priceReading ? { price_reading: priceReading } : {}),
    deposit_toman: depositToman,
    ...(depositNote ? { deposit_is_placeholder: true as const, deposit_note: depositNote } : {}),
    ...(shared ? { shared_housing: true as const, shared_housing_note: SHARED_HOUSING_NOTE } : {}),
    monthly_rent_toman: monthlyRentToman,
    amenities,
    amenities_absent: amenitiesAbsent,
    condition_scores: conditionScores,
    district_slug: str(wa.district) || null,
    category_name_fa: str(raw?.seo?.web_info?.category_slug_persian) || null,
    brand_model: str(wa.brand_model) || null,
    negotiable,
    district,
    city,
    image_count: images.length,
    has_chat: chatOf(raw),
    url: adUrl(token, DIVAR_SITE),
    // The details payload has no row thumbnail; the first carousel image is the
    // equivalent, and the caller already gets the full list in `images`.
    thumbnail: images[0] ?? null,
    description: description ? short(description, 600) : null,
    images: images.slice(0, 10),
    specs,
    ...(captionSpecs.length ? { caption_specs: captionSpecs } : {}),
    tags,
    location,
    category_path: [...new Set(slugs)],
    breadcrumb,
    expires_at: expiresAt,
    chat_enabled: chatOf(raw),
    seller_type: sellerType,
    business_token: businessToken,
  };
}

export function emptyList(message: string, suggestion?: string, extra: Record<string, unknown> = {}) {
  return {
    items: [],
    returned: 0,
    message,
    ...(suggestion ? { suggestion } : {}),
    ...extra,
    attribution: ATTRIBUTION,
  };
}

// --- cached endpoints ---------------------------------------------------

export interface SearchOpts {
  query?: string;
  city?: string;
  cities?: string[];
  category?: string;
  districts?: string[];
  minPrice?: number;
  maxPrice?: number;
  onlyPhoto?: boolean;
  onlyVideo?: boolean;
  // Category-specific filters, passed through ONLY when the key is known
  // good for the active category (see CATEGORY_FILTERS). Unknown keys are
  // silently ignored upstream, so guessing would lie to the user.
  filters?: Record<string, unknown>;
  page?: number;
  paginationData?: unknown;
}

function cityIds(opts: SearchOpts): string[] {
  const ids = [...(opts.cities ?? []), ...(opts.city ? [opts.city] : [])].filter(Boolean);
  return ids.length ? [...new Set(ids)].slice(0, 5) : [CITIES.tehran];
}

function searchBody(opts: SearchOpts, page: number): any {
  const data: Record<string, unknown> = {};
  // `cars` searches as its filter-capable light leaf (vehicles is its own leaf).
  const leaf = opts.category ? (CATEGORY_ALIASES[opts.category] ?? opts.category) : undefined;
  if (leaf) data.category = { str: { value: leaf } };
  if (opts.districts?.length) data.districts = { repeated_string: { value: opts.districts } };
  if (opts.minPrice !== undefined || opts.maxPrice !== undefined) {
    data.price = {
      number_range: {
        ...(opts.minPrice !== undefined ? { minimum: String(opts.minPrice) } : {}),
        ...(opts.maxPrice !== undefined ? { maximum: String(opts.maxPrice) } : {}),
      },
    };
  }
  if (opts.onlyPhoto) data["has-photo"] = { boolean: { value: true } };
  // Allow-list: only verified keys for the active category pass through.
  // Checked against the leaf so cars/* aliases share light's keys, and against
  // the same predicate tools.ts uses to disclose what was left out.
  if (opts.filters) {
    for (const [k, v] of Object.entries(opts.filters)) {
      if (leafAcceptsFilter(leaf, k)) data[k] = v;
    }
  }
  const searchData: Record<string, unknown> = { form_data: { data } };
  if (opts.query) searchData.query = opts.query;
  return {
    city_ids: cityIds(opts),
    search_data: searchData,
    pagination_data:
      page > 1 && opts.paginationData
        ? opts.paginationData
        : { "@type": "type.googleapis.com/post_list.PaginationData", page },
  };
}

// One request body -> one cache key. Exported because the page walk in
// tools.ts has to ask "is this page already fetched?" without fetching it.
export function searchKey(opts: SearchOpts, page = 1): string {
  return `search:${JSON.stringify(searchBody(opts, page))}`;
}

export function searchRaw(opts: SearchOpts, page = 1): Promise<any> {
  if (!opts.query && !opts.category && !opts.districts?.length) {
    throw new UpstreamError(
      'A search needs a "query", a "category", or "districts". Use divar_suggest first if you only have a vague idea.',
      "usage"
    );
  }
  // Unresolved-city input is disclosed in the tool response (tools.ts), never
  // on the wire - so requests differing only in bad city text share one cache
  // entry and upstream sees identical, valid bodies.
  return cached(searchKey(opts, page), TTL.search, () =>
    divarCall("POST", "/v8/postlist/w/search", searchBody(opts, page), { lane: "search" })
  );
}

export function detailsRaw(token: string): Promise<any> {
  if (!token || !/^[A-Za-z0-9_-]{4,}$/.test(token)) {
    throw new UpstreamError(
      "That does not look like a Divar ad token (e.g. 'gaqahlP2'). Copy the token from search results, or the letters after divar.ir/v/.",
      "usage"
    );
  }
  return cached(`details:${token}`, TTL.details, () =>
    divarCall("GET", `/v8/posts-v2/web/${token}`, undefined, { lane: "details" })
  );
}

export function districtsRaw(cityId: string): Promise<any> {
  return cached(`districts:${cityId}`, TTL.suggest, () =>
    divarCall("GET", `/v8/places/cities/${cityId}/districts`, undefined, { lane: "search" })
  );
}

export { CATEGORIES, CATEGORY_FILTERS, CITIES };

