// Pure helpers: the coercions the projection layer needs. Persian/Arabic
// folding itself is imported from fa-text-utils, shared with digikala-mcp.
import { ZWNJ, faFold, faSearchVariants } from "fa-text-utils";

// Re-exported so the rest of the server can keep importing them from here.
export { ZWNJ, faFold, faSearchVariants };

export function str(v: unknown, fallback = ""): string {
  return typeof v === "string" ? v : fallback;
}

export function num(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : parseFloat(str(v));
  return Number.isFinite(n) ? n : fallback;
}

export function short(s: unknown, n = 220): string | null {
  const t = str(s).replace(/\s+/g, " ").trim();
  if (!t) return null;
  return t.length > n ? t.slice(0, n - 1) + "..." : t;
}

export function stripHtml(s: unknown, n = 220): string | null {
  const t = str(s)
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return short(t, n);
}

export function clampLimit(v: unknown, def = 10, max = 30): number {
  return Math.min(Math.max(Math.floor(num(v, def)) || def, 1), max);
}

export function clampPage(v: unknown, max = 50): number {
  return Math.min(Math.max(Math.floor(num(v, 1)) || 1, 1), max);
}

// Absolute ad URL. The API only returns tokens; the public page is
// https://divar.ir/v/{token}.
export function adUrl(token: unknown, site: string): string | null {
  const t = str(token);
  if (!t) return null;
  return t.startsWith("http") ? t : `${site}/v/${t}`;
}

// First usable image from a Divar image block ({url} or {image:{url}}).
export function imageUrl(images: unknown): string | null {
  if (Array.isArray(images)) {
    for (const it of images) {
      const u = typeof it === "string" ? it : str((it as any)?.url ?? (it as any)?.src);
      if (u) return u;
    }
    return null;
  }
  const img = (images as any)?.image ?? images;
  const u = typeof img === "string" ? img : str(img?.url ?? img?.src);
  return u || null;
}

// Divar prices arrive as Persian-formatted strings ("۱۳۵,۰۰۰,۰۰۰ تومان")
// or plain numbers in Toman. Parse both; "توافقی" (negotiable) is not a
// price, so it stays null rather than becoming 0.
export function toman(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const s = faFold(str(v));
  if (!s || /توافق|تماس|رایگان/.test(s)) return null;
  const digits = s.replace(/[^0-9]/g, "");
  if (!digits) return null;
  const n = parseInt(digits, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Rial values (priceCurrency IRR) become Toman for display.
export function tomanFromRial(v: unknown): number | null {
  const n = typeof v === "number" ? v : parseFloat(str(v));
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n / 10);
}
