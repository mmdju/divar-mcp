// Caption mining: sellers usually skip Divar's structured spec table and write
// the specs into the free-text description instead ("رم ۸، حافظه ۲۵۶"). The
// official table stays untouched - this mines the caption beside it, so an
// agent gets both: what Divar's form says and what the seller's own words say.
//
// Coverage over precision on purpose: every hit carries the exact quote it came
// from, so the caller - not this server - judges whether to trust it. A bare
// number with no keyword never matches, and when the official table already has
// the same spec the caption hit is dropped (the form always wins).
//
// Everything matches on faFold output (Persian digits -> ASCII, Arabic yeh/kaf
// folded, ZWNJ kept), so pattern literals below are written folded: e.g. آکبند
// arrives as اکبند and is spelled that way here. No node: imports - this module
// ships to the Workers edge like the rest of the graph.

import { faFold, str } from "./normalize.js";

export interface CaptionSpec {
  // Machine key, e.g. "storage_gb". Stable vocabulary - see PATTERNS below.
  key: string;
  // Persian label, e.g. "حافظه داخلی".
  label: string;
  // The extracted value, digits normalised to ASCII, e.g. "256 گیگ".
  value: string;
  // ~60 chars of the folded caption around the hit, so the caller can weigh it.
  quote: string;
}

interface Pattern {
  key: string;
  label: string;
  // Folded keywords: when an official spec title contains one as a word, the
  // official table already answers this and the caption hit is dropped.
  official: string[];
  res: RegExp[];
  parse: (m: RegExpMatchArray) => string | null;
}

const MULT: Record<string, number> = { هزار: 1e3, میلیون: 1e6, ملیون: 1e6, میلیارد: 1e9 };

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toInt(raw: string): number | null {
  const d = raw.replace(/[^0-9]/g, "");
  if (!d) return null;
  const n = parseInt(d, 10);
  return Number.isFinite(n) ? n : null;
}

const FA_NUM = "(\\d[\\d\\s,،\\.]*)";
const GB_UNIT = "(ترابایت|ترا|[Tt][Bb]|گیگ|[Gg][Bb]|[Gg][Ii][Gg])";
const MONEY_UNIT = "(میلیارد|میلیون|ملیون|هزار|تومان|تومن)";
const WS = "[\\s\\u200C\\u200D]*";

function moneyValue(numRaw: string, unit: string): string | null {
  const n = toInt(numRaw);
  if (n === null || n <= 0) return null;
  const mult = unit === "تومان" || unit === "تومن" ? 1 : (MULT[unit] ?? 1);
  return `${n * mult} تومان`;
}

const WORD_NUM: Record<string, number> = {
  یک: 1,
  یه: 1,
  تک: 1,
  دو: 2,
  سه: 3,
  چهار: 4,
  پنج: 5,
  شش: 6,
  شیش: 6,
  هفت: 7,
  هشت: 8,
  نه: 9,
  ده: 10,
  اول: 1,
  دوم: 2,
  سوم: 3,
  چهارم: 4,
  پنجم: 5,
  همکف: 0,
  صد: 100,
  یکصد: 100,
  دویست: 200,
  دویصد: 200,
  سیصد: 300,
  چهارصد: 400,
  پانصد: 500,
  پونصد: 500,
};

function wordOrDigits(raw: string): number | null {
  const t = raw.trim();
  if (/^\d/.test(t)) return toInt(t);
  const n = WORD_NUM[t];
  return n === undefined ? null : n;
}

// Folded color names (no آ/ي/ك left after faFold). ZWNJ-tolerant at match time.
const COLORS = [
  "سفید",
  "مشکی",
  "نقره‌ای",
  "خاکستری",
  "طوسی",
  "قرمز",
  "آبی",
  "سبز",
  "زرد",
  "نارنجی",
  "قهوه‌ای",
  "کرم",
  "سرمه‌ای",
  "زرشکی",
  "یشمی",
  "نوک‌مدادی",
  "بژ",
  "موکا",
];
const COLOR_ALT = COLORS.map((c) => c.replace(/-/g, "\\-").replace(/‌/g, "[\\s\\u200C]?")).join("|");

const PATTERNS: Pattern[] = [
  {
    key: "storage_gb",
    label: "حافظه داخلی",
    official: ["حافظه"],
    res: [
      new RegExp(`حافظه${WS}(?:داخلی|جانبی|دستگاه|گوشی)?${WS}(?:در${WS}حدود|حدود|تا|معادل)?${WS}${FA_NUM}${WS}${GB_UNIT}`, "u"),
      new RegExp(`${FA_NUM}${WS}${GB_UNIT}${WS}حافظه`, "u"),
    ],
    parse: (m) => {
      const n = toInt(m[1]);
      if (n === null || n <= 0) return null;
      // A 6-digit "storage" (256000) is digits written out - treat as GB, not MB.
      if (n >= 1000) return /ترا|[Tt][Bb]/.test(m[2]) ? null : `${n} گیگ`;
      if (/ترا|[Tt][Bb]/.test(m[2])) {
        if (n > 32) return null;
        return `${n * 1024} گیگ`;
      }
      if (n > 8192) return null;
      return `${n} گیگ`;
    },
  },
  {
    key: "ram_gb",
    label: "رم",
    official: ["رم"],
    res: [
      // "رم" sits inside "فرمت" - the leading boundary keeps that out.
      new RegExp(`(?:^|[^\\p{L}\\p{N}])رم${WS}${FA_NUM}${WS}(?:گیگ|[Gg][Bb]|[Gg][Ii][Gg])`, "u"),
      new RegExp(`${FA_NUM}${WS}(?:گیگ|[Gg][Bb]|[Gg][Ii][Gg])${WS}رم(?![\\p{L}\\p{N}])`, "u"),
    ],
    parse: (m) => {
      const n = toInt(m[1]);
      if (n === null || n <= 0 || n > 1024) return null;
      return `${n} گیگ`;
    },
  },
  {
    key: "sim_slots",
    label: "سیم‌کارت",
    official: ["سیم"],
    res: [
      new RegExp(`(تک|یک|دو|1|2)${WS}سیم${WS}(?:کارت(?:${WS}ها)?)?`, "u"),
      /dual[\s\-]*sim/i,
    ],
    parse: (m) => {
      if (/dual/i.test(m[0])) return "2 سیم‌کارت";
      const w = m[1] ?? "";
      if (/دو|2/.test(w)) return "2 سیم‌کارت";
      if (/تک|یک|1/.test(w)) return "1 سیم‌کارت";
      return null;
    },
  },
  {
    key: "size_sqm",
    label: "متراژ",
    official: ["متراژ", "مساحت", "زیربنا"],
    res: [
      // "۱۰۰ متر تا مترو" is a distance, not a size - the lookahead drops it.
      new RegExp(`${FA_NUM}\\s*(?:متری|متر\\s*مربع|مترمربع|متر)(?!\\s*تا\\s*(?:مترو|میدان|خیابان|پارک))`, "u"),
      new RegExp(`(صد|یکصد|دویست|دویصد|سیصد|چهارصد|پانصد|پونصد)${WS}(?:متری|متر)`, "u"),
    ],
    parse: (m) => {
      if (/کیلو|سانتی|میلی/.test(m[0])) return null;
      const n = wordOrDigits(m[1]);
      if (n === null || n <= 0 || n > 1000000) return null;
      return `${n} متر`;
    },
  },
  {
    key: "rooms",
    label: "اتاق خواب",
    official: ["خواب"],
    res: [new RegExp(`(یک|دو|سه|چهار|پنج|شش|شیش|هفت|هشت|نه|ده|یه|تک|\\d+)${WS}خوابه`, "u")],
    parse: (m) => {
      const n = wordOrDigits(m[1]);
      if (n === null || n <= 0 || n > 30) return null;
      return `${n} خوابه`;
    },
  },
  {
    key: "floor",
    label: "طبقه",
    official: ["طبقه"],
    res: [new RegExp(`طبقه${WS}(?:ی${WS})?(اول|دوم|سوم|چهارم|پنجم|همکف|\\d+)`, "u")],
    parse: (m) => {
      const n = wordOrDigits(m[1]);
      return n === null ? null : `${n}`;
    },
  },
  {
    key: "mileage_km",
    label: "کارکرد",
    official: ["کارکرد"],
    res: [
      // (?!ه) keeps "کارکرده" (used - a condition, not a number) out of here.
      new RegExp(`کارکرد(?!ه)${WS}(?:خودرو|ماشین)?${WS}:?\\s*${FA_NUM}\\s*(هزار|میلیون)?\\s*(?:کیلومتر|کلیومتر|[Kk][Mm]|تا)?`, "u"),
      new RegExp(`${FA_NUM}\\s*(هزار|میلیون)?\\s*(?:کیلومتر|کلیومتر|[Kk][Mm])\\s*کارکرد(?!ه)`, "u"),
    ],
    parse: (m) => {
      const n = toInt(m[1]);
      if (n === null || n < 0) return null;
      const total = n * (MULT[m[2]] ?? 1);
      if (total > 5000000) return null;
      return `${total} کیلومتر`;
    },
  },
  {
    key: "model_year",
    label: "سال تولید",
    official: ["سال"],
    res: [new RegExp(`(?:مدل|سال${WS}(?:ساخت|تولید))${WS}:?\\s*((?:13|14)\\d{2}|20\\d{2})`, "u")],
    parse: (m) => m[1],
  },
  {
    key: "color",
    label: "رنگ",
    official: ["رنگ"],
    res: [new RegExp(`(?:^|[^\\p{L}\\p{N}])رنگ${WS}:?${WS}(${COLOR_ALT})(?![\\p{L}\\p{N}])`, "u")],
    parse: (m) => m[1].replace(/[\s‌]+/g, " ").trim(),
  },
  {
    key: "condition",
    label: "وضعیت",
    official: ["وضعیت"],
    res: [
      // Longest first: "در حد نو" must win over the bare "نو" inside it.
      // Note اکبند: faFold turns آ into ا, so the folded spelling is written here.
      new RegExp(
        `(?<![\\p{L}\\p{N}])(اکبند|در${WS}حد${WS}نو|دست${WS}دوم|دست${WS}نخورده|کارکرده|صفر${WS}کیلومتر|بدون${WS}خط${WS}و${WS}خش|سالم|تمیز|نو)(?![\\p{L}\\p{N}])`,
        "u"
      ),
    ],
    parse: (m) => m[1].replace(/[\s‌]+/g, " ").trim(),
  },
  {
    key: "deposit_mentioned",
    label: "ودیعه (در متن)",
    official: ["ودیعه", "رهن"],
    res: [new RegExp(`(ودیعه|رهن|پول${WS}پیش)[^0-9]{0,15}${FA_NUM}\\s*${MONEY_UNIT}`, "u")],
    parse: (m) => moneyValue(m[2], m[3]),
  },
  {
    key: "rent_mentioned",
    label: "اجاره (در متن)",
    official: ["اجاره"],
    res: [new RegExp(`(اجاره(?:${WS}ماهانه|${WS}ماهیانه)?|کرایه)[^0-9]{0,15}${FA_NUM}\\s*${MONEY_UNIT}`, "u")],
    parse: (m) => moneyValue(m[2], m[3]),
  },
];

interface CompiledPattern extends Omit<Pattern, "official"> {
  officialRes: RegExp[];
}

const COMPILED: CompiledPattern[] = PATTERNS.map((p) => ({
  ...p,
  officialRes: p.official.map((k) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(k)}(?![\\p{L}\\p{N}])`, "u")),
}));

function quoteOf(text: string, index: number, len: number): string {
  const s = Math.max(0, index - 30);
  const e = Math.min(text.length, index + len + 30);
  let q = text.slice(s, e).replace(/\s+/g, " ").trim();
  if (q.length > 80) q = q.slice(0, 79) + "…";
  return (s > 0 ? "…" : "") + q + (e < text.length ? "…" : "");
}

/**
 * Mine structured specs from a seller's free-text description.
 * @param description the raw caption (folded internally)
 * @param officialTitles titles of the official spec table - a caption hit for a
 * spec the table already has is dropped, never duplicated
 */
export function captionSpecsOf(description: unknown, officialTitles: unknown = []): CaptionSpec[] {
  const raw = str(description);
  if (!raw.trim()) return [];
  // "ۀ" (heh + hamza above) is a stylistic heh: strip it so "حافظهٔ"
  // folds like "حافظه". faFold keeps the mark, so this is caption-side.
  const text = faFold(raw).replace(/\u0654/g, "");
  const officials = (Array.isArray(officialTitles) ? officialTitles : []).map((t) => faFold(str(t)));
  const out: CaptionSpec[] = [];
  const seen = new Set<string>();
  for (const p of COMPILED) {
    if (seen.has(p.key)) continue;
    if (p.officialRes.some((rx) => officials.some((t) => rx.test(t)))) continue;
    for (const re of p.res) {
      const m = re.exec(text);
      if (!m) continue;
      const value = p.parse(m);
      if (value === null || value === "") continue;
      out.push({ key: p.key, label: p.label, value, quote: quoteOf(text, m.index, m[0].length) });
      seen.add(p.key);
      break;
    }
  }
  return out;
}
