/** Small pure helpers: ids, dates, cleaning of typed and scraped values. */

export const nowIso = () => new Date().toISOString();
export const newId = () => crypto.randomUUID();

const TZ = "America/New_York";

/** Today's date (YYYY-MM-DD) where the business operates. */
export function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from today to `iso` (negative = past). */
export function daysUntil(iso: string): number {
  return Math.round((Date.parse(`${iso}T12:00:00Z`) - Date.parse(`${today()}T12:00:00Z`)) / 86_400_000);
}

/** Trimmed single-line text, or null when empty. Anything that isn't text or a number is null. */
export function str(value: unknown, max = 2000): string | null {
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

/** Like str() but keeps line breaks (notes, email bodies). */
export function text(value: unknown, max = 20_000): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/\r\n/g, "\n").trim();
  return cleaned ? cleaned.slice(0, max) : null;
}

/** A finite number, or null. Accepts "1,200" and "$350". */
export function num(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  const cleaned = value.replace(/[$,\s]/g, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

/** A real calendar date as YYYY-MM-DD, or null. Accepts ISO dates and timestamps, and M/D/YYYY. */
export function isoDate(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  let y: number;
  let m: number;
  let d: number;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const us = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (iso) [y, m, d] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (us) [y, m, d] = [Number(us[3]), Number(us[1]), Number(us[2])];
  else return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return null;
  return date.toISOString().slice(0, 10);
}

/** Letters and digits only, lowercase: "Joe's Farm, LLC" and "Joes Farm" match after this. */
export function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/&/g, " and ")
    .replace(/\b(llc|inc|co|corp|ltd|the)\b/g, " ")
    .replace(/[^a-z0-9]/g, "");
}

/** Hosts many businesses share. A link there says nothing about who the business is. */
const SHARED_HOSTS = [
  "facebook.com", "fb.com", "instagram.com", "tiktok.com", "linkedin.com", "x.com", "twitter.com", "youtube.com",
  "eventbrite.com", "eventeny.com", "dice.fm", "ra.co", "edmtrain.com", "ticketmaster.com", "linktr.ee", "google.com",
  "goo.gl", "bit.ly", "yelp.com", "theknot.com", "weddingwire.com", "roaminghunger.com", "streetfoodfinder.com",
  "wixsite.com", "squarespace.com", "godaddysites.com", "weebly.com", "wordpress.com", "square.site",
];

/** A web address with a scheme, or null if it isn't one. */
export function normalizeUrl(value: unknown): string | null {
  const s = str(value);
  if (!s) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

/** The business's own domain ("joesfarm.com"), or null for no website or a shared host. */
export function normalizeDomain(value: unknown): string | null {
  const url = normalizeUrl(value);
  if (!url) return null;
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  for (const shared of SHARED_HOSTS) if (host === shared || host.endsWith(`.${shared}`)) return null;
  return host;
}

export function normalizeEmail(value: unknown): string | null {
  const s = str(value, 254)?.toLowerCase() ?? null;
  return s && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s) ? s : null;
}

export function normalizeState(value: unknown): string | null {
  const s = str(value)?.toUpperCase() ?? null;
  return s && /^[A-Z]{2}$/.test(s) ? s : null;
}

/** A tel: link for a typed phone number. */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

const dateFmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-US", { timeZone: "UTC", ...opts });

/** "Sat, Jun 14" (adds the year when it isn't this year). */
export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return "";
  const sameYear = iso.slice(0, 4) === today().slice(0, 4);
  return dateFmt({ weekday: "short", month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) }).format(d);
}

export function fmtRange(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "";
  if (!end || end === start) return fmtDate(start);
  const a = new Date(`${start}T12:00:00Z`);
  const b = new Date(`${end}T12:00:00Z`);
  const year = start.slice(0, 4) === today().slice(0, 4) ? "" : `, ${start.slice(0, 4)}`;
  const short = dateFmt({ month: "short", day: "numeric" });
  if (start.slice(0, 7) === end.slice(0, 7)) return `${short.format(a)}–${b.getUTCDate()}${year}`;
  return `${short.format(a)} – ${short.format(b)}${year}`;
}

/** "Jun 14, 3:05 PM" in the business's time zone, from an ISO timestamp. */
export function fmtWhen(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(iso));
}

/** "in 3 days", "today", "2 days ago". */
export function relDay(iso: string): string {
  const n = daysUntil(iso);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export function money(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);
}

export function place(city: string | null | undefined, state: string | null | undefined): string {
  return [city, state].filter(Boolean).join(", ");
}
