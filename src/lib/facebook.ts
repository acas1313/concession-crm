/**
 * Facebook: the shared group/Page tracker, one-tap searches, and reading a pasted post.
 *
 * Nothing here logs in to Facebook or sends anyone's cookie. Owners browse Facebook
 * themselves; the CRM builds the search links, keeps the roster, and reads text an
 * owner pastes. Pasted text is data: it is matched against fixed patterns or read by
 * the AI as quoted material, never followed as an instruction.
 */
import { all, batch, first, stmt } from "./db";
import { newId, normalizeEmail, nowIso, str } from "./util";

export const FB_CATEGORIES = [
  { id: "vendor_calls", label: "Vendor calls" },
  { id: "food_trucks", label: "Food trucks" },
  { id: "local_community", label: "Local community" },
  { id: "edm_rave", label: "EDM & rave" },
  { id: "weddings", label: "Weddings" },
  { id: "breweries_farms", label: "Breweries & farms" },
] as const;
export const FB_CATEGORY_IDS = FB_CATEGORIES.map((c) => c.id) as readonly string[];
export const fbCategoryLabel = (id: string | null | undefined) => FB_CATEGORIES.find((c) => c.id === id)?.label ?? "Other";

export const FB_STATUSES = [
  { id: "to_find", label: "To join", hint: "Found, nobody has asked to join yet" },
  { id: "requested", label: "Requested", hint: "Asked to join, waiting on an admin" },
  { id: "joined", label: "Joined", hint: "In the group" },
  { id: "watching", label: "Watching", hint: "Public Page the scraper searches for each week" },
  { id: "declined", label: "Declined", hint: "Turned down or not worth it" },
] as const;
export const FB_STATUS_IDS = FB_STATUSES.map((s) => s.id) as readonly string[];
export const fbStatusLabel = (id: string | null | undefined) => FB_STATUSES.find((s) => s.id === id)?.label ?? "To join";

export const PROMO_RULES = [
  { id: "unknown", label: "Not known" },
  { id: "yes", label: "Allowed" },
  { id: "limited", label: "Limited (e.g. one day a week)" },
  { id: "no", label: "Not allowed" },
] as const;
export const PROMO_IDS = PROMO_RULES.map((p) => p.id) as readonly string[];

/**
 * Searches owners run inside their own Facebook app or browser, by area. Facebook's search box takes plain
 * words (no OR), so each place gets its own one-tap search. Same areas as the scraper's fb-search rotation.
 */
export const FB_AREAS = [
  { id: "local", label: "Local", places: ["New Brunswick", "Central Jersey", "Middlesex County", "Somerset County", "Monmouth County", "Edison NJ"] },
  { id: "nj", label: "New Jersey", places: ["NJ", "South Jersey", "North Jersey", "Jersey Shore"] },
  { id: "nyc", label: "NYC", places: ["NYC", "Brooklyn", "Queens", "Bronx", "Staten Island"] },
  { id: "li", label: "Long Island", places: ["Long Island", "Nassau County", "Suffolk County"] },
  { id: "pa", label: "PA", places: ["Philadelphia", "Bucks County", "Lehigh Valley", "Montgomery County PA"] },
  { id: "ct", label: "CT", places: ["Connecticut", "Stamford", "New Haven", "Hartford"] },
  { id: "de", label: "DE", places: ["Delaware", "Wilmington DE"] },
  { id: "fl", label: "Florida", places: ["Florida", "Miami", "Orlando", "Tampa", "Fort Lauderdale", "Jacksonville"] },
  { id: "edm", label: "EDM festivals (national)", places: [] },
] as const;
export type FbAreaId = (typeof FB_AREAS)[number]["id"];
export const fbArea = (id: string | null | undefined) => FB_AREAS.find((a) => a.id === id) ?? FB_AREAS[0];

/** Every community near home, not just one crowd. */
const LOCAL_COMMUNITY_SEARCHES = [
  "Diwali New Brunswick", "Indian events Central Jersey", "Hispanic festival New Jersey", "Puerto Rican festival NJ",
  "Juneteenth New Brunswick", "Caribbean festival NJ", "Lunar New Year Edison", "Filipino events NJ", "Pride Central Jersey",
  "Italian feast NJ", "church festival Middlesex County", "PTA Central Jersey", "Rutgers events", "NJ Rave Family",
  "NJ wedding planning", "NJ breweries",
];

export function groupSearchesFor(id: string | null | undefined): string[] {
  const area = fbArea(id);
  if (area.id === "edm") {
    return ["EDM festival vendors", "festival food vendors", "rave vendors", "music festival vendors", "festival concessions", "EDM events"];
  }
  const [first, ...rest] = area.places;
  const out = [`${first} vendors`, `${first} food trucks`, `${first} events`, ...rest.map((p) => `${p} vendors`)];
  return area.id === "local" ? [...out, ...LOCAL_COMMUNITY_SEARCHES] : out;
}

export function postSearchesFor(id: string | null | undefined): string[] {
  const area = fbArea(id);
  if (area.id === "edm") {
    return ["EDM festival food vendors wanted", "music festival food vendor application", "rave food vendors", "festival vendors wanted",
      "food vendors needed festival"];
  }
  const [first, ...rest] = area.places;
  const out = [`looking for a food truck ${first}`, `food vendors wanted ${first}`, `vendors wanted ${first}`,
    `need food trucks for event ${first}`, ...rest.map((p) => `food truck ${p}`)];
  return area.id === "local" ? [...out, "late night food truck wedding NJ"] : out;
}

/** Facebook's own "Recent posts" filter, as its search page writes it. */
const RECENT_POSTS_FILTER = btoa(JSON.stringify({ "recent_posts:0": JSON.stringify({ name: "recent_posts", args: "" }) }));
export const groupSearchUrl = (q: string) => `https://www.facebook.com/search/groups/?q=${encodeURIComponent(q)}`;
export const recentPostsUrl = (q: string) => `https://www.facebook.com/search/posts/?q=${encodeURIComponent(q)}&filters=${encodeURIComponent(RECENT_POSTS_FILTER)}`;
export const RECENT_POSTS_FILTER_VALUE = RECENT_POSTS_FILTER;

// ── Addresses ────────────────────────────────────────────────────────────────

export interface FbUrl {
  kind: "event" | "group_post" | "group" | "page_post" | "page" | "other";
  id?: string;
  /** Normalized address of the group or Page this belongs to. */
  home?: string;
}

/** What kind of Facebook address this is, from the address alone. */
export function classifyFbUrl(raw: string | null | undefined): FbUrl {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw ?? "") ? raw! : `https://${raw ?? ""}`);
  } catch {
    return { kind: "other" };
  }
  const host = u.hostname.toLowerCase();
  if (!(host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host === "www.fb.com")) return { kind: "other" };
  const parts = u.pathname.split("/").filter(Boolean);
  const q = u.searchParams;
  if (parts[0] === "events") {
    // /events/<id>/ or /events/<place>/<event-name>/<id>/
    const id = [...parts.slice(1)].reverse().find((x) => /^\d{6,}$/.test(x)) ?? (/^\d+$/.test(parts[1] ?? "") ? parts[1] : undefined);
    if (id) return { kind: "event", id };
  }
  if (parts[0] === "groups" && parts[1]) {
    const home = `https://www.facebook.com/groups/${parts[1]}/`;
    if (parts[3] && (parts[2] === "posts" || parts[2] === "permalink")) return { kind: "group_post", id: parts[3], home };
    return { kind: "group", id: parts[1], home };
  }
  if ((parts[0] === "permalink.php" || parts[0] === "story.php") && q.get("story_fbid")) {
    return { kind: "page_post", id: q.get("story_fbid")!, home: q.get("id") ? `https://www.facebook.com/${q.get("id")}` : undefined };
  }
  if (parts[0] === "share" && parts[2]) return { kind: "page_post", id: parts[2] };
  if (parts.length >= 3 && ["posts", "videos", "photos"].includes(parts[1]!)) {
    // /<page>/posts/<id>/ or /<page>/posts/<words-from-the-post>/<id>/
    const id = parts[3] && /^\d+$/.test(parts[3]) ? parts[3] : parts[2];
    return { kind: "page_post", id, home: `https://www.facebook.com/${parts[0]}/` };
  }
  if (parts[0] === "profile.php" && q.get("id")) return { kind: "page", id: q.get("id")!, home: `https://www.facebook.com/profile.php?id=${q.get("id")}` };
  if (parts[0] === "people" && parts[2]) return { kind: "page", id: parts[2], home: `https://www.facebook.com/people/${parts[1]}/${parts[2]}/` };
  if (parts.length === 1 && !["watch", "reel", "photo.php", "search", "login", "marketplace"].includes(parts[0]!)) {
    return { kind: "page", id: parts[0], home: `https://www.facebook.com/${parts[0]}/` };
  }
  return { kind: "other" };
}

/** The source id a pasted post is filed under, so pasting it twice lands on the same lead. */
export function fbSourceId(url: string | null | undefined): string | null {
  const where = classifyFbUrl(url);
  if (!where.id) return null;
  if (where.kind === "event") return `fb-ev-${where.id}`;
  if (where.kind === "group_post" || where.kind === "page_post") return `fb-post-${where.id}`;
  return null;
}

// ── Reading a post: fixed patterns first ─────────────────────────────────────

const SCAM_PATTERNS: [RegExp, string][] = [
  [/\bzelle\b/i, "asks for payment by Zelle"],
  [/\bvenmo\b/i, "asks for payment by Venmo"],
  [/\bcash\s?app\b|\$cashtag/i, "asks for payment by Cash App"],
  [/\bgift\s?cards?\b/i, "mentions gift cards"],
  [/friends\s*(?:and|&)\s*family/i, "asks for PayPal friends-and-family"],
  [/\b(?:dm|pm|message|inbox)\s+(?:me\s+)?(?:for|with)\s+(?:the\s+)?(?:fee|price|pricing|cost|details|info)/i, "hides the fee behind a private message"],
];
const FREE_MAIL = /@(?:gmail|yahoo|aol|hotmail|outlook|icloud|live|msn|comcast|verizon|optonline)\./i;
const OFFICIAL_CLAIM = /\b(?:township|borough|county|city of|town of|department|parks?\s*(?:&|and)\s*rec|official)\b/i;
const MAJOR_EVENT = /\b(?:festival|fest|fair|expo)\b/i;
const OFFICIAL_SITE = /\b[\w-]+\.(?:gov|org|us)\b|https?:\/\/(?!(?:www\.|m\.)?facebook\.com)[\w.-]+\.\w{2,}/i;

/** Warning signs of the vendor-fee scams that circulate in Facebook groups. */
export function scamFlags(text: string): string[] {
  const flags = SCAM_PATTERNS.filter(([re]) => re.test(text)).map(([, why]) => why);
  if (FREE_MAIL.test(text) && (OFFICIAL_CLAIM.test(text) || MAJOR_EVENT.test(text)) && !OFFICIAL_SITE.test(text.replace(/\S+@\S+/g, ""))) {
    flags.push("uses a free personal email for what it says is a town or big event, with no official website");
  }
  return flags;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?<!\d)(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})(?!\d)/g;
const URL_RE = /(?:https?:\/\/|(?<![@\w.])www\.)[^\s<>"'()[\]]+|(?<![@\w.\-/])[a-z0-9][a-z0-9-]{1,62}(?:\.[a-z0-9-]{2,62})*\.(?:com|org|net|us|gov|edu|info|events|fest|co|io|nyc|biz|ee|me|ly|ai|bio|app|page|site|live|tv|link)(?:\/[^\s<>"'()[\]]*)?/gi;
const SOCIAL_HOST = /(^|\.)(facebook\.com|fb\.me|fb\.com|fb\.watch|instagram\.com|tiktok\.com|x\.com|twitter\.com|youtube\.com|youtu\.be|threads\.net|google\.com|goo\.gl|wa\.me|whatsapp\.com|messenger\.com)$/i;
const LINK_HUB = /(^|\.)(linktr\.ee|linkin\.bio|beacons\.ai|lnk\.bio|bio\.link|tap\.bio)$/i;
const FORM_LINK = /docs\.google\.com\/forms|forms\.gle\/|jotform\.com|typeform\.com|forms\.office\.com|cognitoforms\.com|formstack\.com|zeffy\.com/i;
const LISTING_HOST = /(^|\.)(eventeny\.com|eventbrite\.com|festivalnet\.com|zapplication\.org)$/i;

export interface PostLink { url: string; kind: "site" | "form" | "listing" | "hub"; }

/** Links written in a post, social sites left out: the organizer's own site, a form, a listing (Eventeny) or a Linktree. */
export function postLinks(text: string): PostLink[] {
  const out: PostLink[] = [];
  for (const m of text.matchAll(URL_RE)) {
    let raw = m[0].replace(/[.,;:!?)'"…]+$/, "");
    if (!/^https?:/i.test(raw)) raw = `https://${raw}`;
    let host = "";
    try { host = new URL(raw).hostname.toLowerCase().replace(/^www\./, ""); } catch { continue; }
    if (!host.includes(".") || SOCIAL_HOST.test(host) || out.some((l) => l.url === raw)) continue;
    const kind = FORM_LINK.test(raw) ? "form" : LINK_HUB.test(host) ? "hub" : LISTING_HOST.test(host) ? "listing" : "site";
    out.push({ url: raw, kind });
  }
  return out.slice(0, 8);
}
const US_STATES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY",
  louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS",
  missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ", "new mexico": "NM",
  "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR", pennsylvania: "PA",
  "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};
const US_CODES = new Set(Object.values(US_STATES));
/** Region codes count in any case ("nj"); other states only written out or as a capital code ("FL", never "in"). */
const STATES: Record<string, string> = {
  ...US_STATES, nj: "NJ", "n.j.": "NJ", ny: "NY", nyc: "NY", pa: "PA", ct: "CT", de: "DE", md: "MD", fl: "FL",
};
const stateOf = (s: string): string | undefined => STATES[s.toLowerCase()] ?? (s.length === 2 && s === s.toUpperCase() && US_CODES.has(s) ? s : undefined);
const STATE_NAMES = Object.keys(US_STATES).sort((a, b) => b.length - a.length).map((n) => n.replace(/\b[a-z]/g, (c) => c.toUpperCase())).join("|");
const CITY_STATE_RE = new RegExp(`\\b([A-Z][a-zA-Z.'-]+(?:\\s+[A-Z][a-zA-Z.'-]+){0,3}),?\\s+(${[...US_CODES].join("|")}|${STATE_NAMES})\\b`);
const STATE_RE = /\b(NJ|N\.J\.|New Jersey|NYC|New York|PA|Pennsylvania|CT|Connecticut|DE|Delaware|FL|Florida)\b/;
const NOT_CITY = /^(?:in|at|the|and|for|of|central|south|north|jersey|all|every|our|this|near)$/i;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_RE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*[-–]\s*(\d{1,2})(?:st|nd|rd|th)?)?,?\s+((?:19|20)\d{2})\b/i;
const NUM_DATE_RE = /\b(\d{1,2})\/(\d{1,2})\/((?:20)\d{2})\b/;
const FEE_RE = /(?:fee|cost|price|booth|space|spot)[^.$\n]{0,30}\$\s?(\d[\d,]*)|\$\s?(\d[\d,]*)\s*(?:vendor\s+)?(?:fee|per\s+(?:day|spot|space|booth|truck))/i;
const DEADLINE_RE = /(?:deadline|apply by|applications? (?:due|close[sd]?)|due by|register by)[:\s]+([^.\n]{3,40})/i;

export interface PostFacts {
  company_name?: string;
  segment?: string;
  event_name?: string;
  start_date?: string;
  end_date?: string;
  date_text?: string;
  venue?: string;
  city?: string;
  state?: string;
  contact_name?: string;
  contact_role?: string;
  email?: string;
  phone?: string;
  vendor_fee?: number;
  application_url?: string;
  application_deadline?: string;
  deadline_text?: string;
  summary?: string;
  /** The organizer's own website, when the post links it. */
  website?: string;
  /** Every non-social link in the post (site, form, Eventeny, Linktree). */
  links?: string[];
}

const pad = (n: number) => String(n).padStart(2, "0");
function realDate(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}

/** Only what the post states outright. A date without a year is kept as text, never turned into a date. */
export function readPost(text: string): PostFacts {
  const out: PostFacts = {};
  const email = [...text.matchAll(EMAIL_RE)].map((m) => normalizeEmail(m[0].replace(/\.$/, ""))).find(Boolean);
  if (email) out.email = email;
  const phone = [...text.matchAll(PHONE_RE)][0];
  if (phone) out.phone = `(${phone[1]}) ${phone[2]}-${phone[3]}`;
  const links = postLinks(text);
  if (links.length) out.links = links.map((l) => l.url);
  const apply = links.find((l) => l.kind === "form" || l.kind === "listing") ?? links.find((l) => l.kind === "site" && /apply|vendor|application|register|signup|sign-up/i.test(l.url));
  if (apply) out.application_url = apply.url;
  const site = links.find((l) => l.kind === "site");
  if (site) out.website = site.url;

  const cs = text.match(CITY_STATE_RE);
  if (cs) {
    // Keep only the words after the last "in"/"at"/area word, and never a state ("Food Truck In NJ, NY" has no city).
    let words = cs[1]!.split(/\s+/);
    const cut = words.map((w) => NOT_CITY.test(w)).lastIndexOf(true);
    words = words.slice(cut + 1);
    const city = words.join(" ");
    if (city && !words.some((w) => stateOf(w)) && !stateOf(city)) out.city = city;
    out.state = stateOf(cs[2]!);
  } else {
    const st = text.match(STATE_RE);
    if (st) out.state = STATES[st[1]!.toLowerCase()];
  }

  const d = text.match(DATE_RE);
  if (d) {
    const m = MONTHS.indexOf(d[1]!.slice(0, 3).toLowerCase()) + 1;
    const start = realDate(Number(d[4]), m, Number(d[2]));
    if (start) out.start_date = start;
    const end = d[3] ? realDate(Number(d[4]), m, Number(d[3])) : null;
    if (start && end && end > start) out.end_date = end;
  } else {
    const n = text.match(NUM_DATE_RE);
    const start = n ? realDate(Number(n[3]), Number(n[1]), Number(n[2])) : null;
    if (start) out.start_date = start;
  }
  if (!out.start_date) {
    const loose = text.match(/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2}(?:st|nd|rd|th)?\b/i);
    if (loose) out.date_text = loose[0];
  }
  const fee = text.match(FEE_RE);
  const amount = fee ? Number((fee[1] ?? fee[2] ?? "").replace(/,/g, "")) : 0;
  if (amount > 0) out.vendor_fee = amount;
  const dl = text.match(DEADLINE_RE);
  if (dl) out.deadline_text = dl[1]!.trim();
  return out;
}

// ── Checking the AI's reading against the post ───────────────────────────────

const squash = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Keeps an AI-read value only when the post itself supports it: names, places, emails,
 * phones, fees and links must appear in the text, and a date's year must be written there.
 * Whatever can't be checked is dropped, so unknown stays unknown.
 */
export function checkAgainstPost(ai: PostFacts, post: string): PostFacts {
  const text = squash(post);
  const digits = post.replace(/\D/g, "");
  const appears = (v: string | undefined) => (v && squash(v) && text.includes(squash(v)) ? v : undefined);
  const yearWritten = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && post.includes(iso.slice(0, 4)) ? iso : undefined);
  const out: PostFacts = {
    company_name: appears(ai.company_name),
    event_name: appears(ai.event_name),
    venue: appears(ai.venue),
    city: appears(ai.city),
    contact_name: appears(ai.contact_name),
    contact_role: appears(ai.contact_role),
    email: ai.email && post.toLowerCase().includes(ai.email.toLowerCase()) ? normalizeEmail(ai.email) ?? undefined : undefined,
    phone: ai.phone && ai.phone.replace(/\D/g, "").length >= 10 && digits.includes(ai.phone.replace(/\D/g, "").slice(-10)) ? ai.phone : undefined,
    vendor_fee: ai.vendor_fee && ai.vendor_fee > 0 && post.replace(/,/g, "").includes(String(ai.vendor_fee)) ? ai.vendor_fee : undefined,
    application_url: ai.application_url && post.includes(ai.application_url.replace(/\/$/, "").replace(/^https?:\/\/(www\.)?/, "")) ? ai.application_url : undefined,
    start_date: yearWritten(ai.start_date),
    end_date: yearWritten(ai.end_date),
    application_deadline: yearWritten(ai.application_deadline),
    date_text: appears(ai.date_text),
    deadline_text: appears(ai.deadline_text),
    segment: ai.segment,
    summary: str(ai.summary, 300) ?? undefined,
  };
  if (ai.state && /^[A-Z]{2}$/.test(ai.state)) {
    const named = Object.entries(STATES).some(([name, code]) => code === ai.state && new RegExp(`\\b${name.replace(/\./g, "\\.")}\\b`, "i").test(post));
    if (named) out.state = ai.state;
  }
  if (out.start_date && out.end_date && out.end_date < out.start_date) out.end_date = undefined;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== null && v !== "")) as PostFacts;
}

// ── The tracker table ────────────────────────────────────────────────────────

export interface Community {
  id: string;
  name: string;
  url: string;
  kind: string;
  category: string;
  territory: string | null;
  membership_status: string;
  allow_self_promo: string | null;
  posting_rules: string | null;
  admin_contact: string | null;
  owner_id: string | null;
  last_checked_at: string | null;
  notes: string | null;
  source: string | null;
  created_at: string;
  updated_at: string;
  owner_name?: string | null;
}

export const listCommunities = () =>
  all<Community>(
    `SELECT f.*, u.name AS owner_name FROM fb_communities f LEFT JOIN users u ON u.id = f.owner_id
     ORDER BY CASE f.membership_status WHEN 'joined' THEN 0 WHEN 'watching' THEN 1 WHEN 'requested' THEN 2 WHEN 'to_find' THEN 3 ELSE 4 END,
              f.last_checked_at IS NOT NULL, f.last_checked_at, f.name`,
  );

export const getCommunity = (id: string) => first<Community>("SELECT * FROM fb_communities WHERE id = ?", id);

/** A Facebook group or Page address in one standard form, or null if it isn't one. */
export function communityUrl(raw: unknown): { url: string; kind: "group" | "page" } | null {
  const s = str(raw, 500);
  if (!s) return null;
  const where = classifyFbUrl(s);
  if ((where.kind === "group" || where.kind === "group_post") && where.home) return { url: where.home, kind: "group" };
  if ((where.kind === "page" || where.kind === "page_post") && where.home) return { url: where.home, kind: "page" };
  return null;
}

/** Adds groups or Pages not already on the board. Returns how many were new. */
export async function addCommunities(
  items: { name?: unknown; url: unknown; category?: unknown; notes?: unknown }[],
  source: string,
  userId: string | null,
): Promise<{ added: number; known: number; invalid: number }> {
  const now = nowIso();
  const existing = new Set((await all<{ url: string }>("SELECT url FROM fb_communities")).map((r) => r.url));
  const out = { added: 0, known: 0, invalid: 0 };
  const statements: D1PreparedStatement[] = [];
  for (const item of items.slice(0, 200)) {
    const where = communityUrl(item.url);
    if (!where) {
      out.invalid += 1;
      continue;
    }
    if (existing.has(where.url)) {
      out.known += 1;
      continue;
    }
    existing.add(where.url);
    // A group found by search has a name only if the search showed one. Otherwise its address stands in.
    const name = str(item.name, 200) ?? where.url.replace(/^https:\/\/www\.facebook\.com\//, "").replace(/\/$/, "");
    const category = FB_CATEGORY_IDS.includes(String(item.category)) ? String(item.category) : "vendor_calls";
    statements.push(
      stmt(
        `INSERT OR IGNORE INTO fb_communities (id, name, url, kind, category, membership_status, source, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'to_find', ?, ?, ?, ?)`,
        newId(), name, where.url, where.kind, category, source, str(item.notes, 2000), now, now,
      ),
      stmt(
        "INSERT INTO activities (id, user_id, kind, subject, created_at) VALUES (?, ?, 'edit', ?, ?)",
        newId(), userId, `Facebook board: added ${where.kind} "${name}"${source === "manual" ? "" : ` (found by ${source})`}`, now,
      ),
    );
    out.added += 1;
  }
  await batch(statements);
  return out;
}

/** Category → CRM segment, only where the category says it outright. */
export function segmentForCategory(category: string | null | undefined): string | undefined {
  return category === "edm_rave" ? "promoter" : category === "weddings" ? "wedding" : undefined;
}

// ── Group posts the scraper found ────────────────────────────────────────────

export interface FoundPost {
  id: string;
  url: string;
  title: string | null;
  snippet: string | null;
  city: string | null;
  state: string | null;
  start_date: string | null;
  group_url: string | null;
  status: string;
  found_at: string;
}

export const listFoundPosts = (limit = 60) =>
  all<FoundPost>("SELECT * FROM fb_found_posts WHERE status = 'new' ORDER BY found_at DESC, title LIMIT ?", limit);
export const countFoundPosts = async () => (await first<{ n: number }>("SELECT COUNT(*) AS n FROM fb_found_posts WHERE status = 'new'"))?.n ?? 0;
export const getFoundPost = (id: string) => first<FoundPost>("SELECT * FROM fb_found_posts WHERE id = ?", id);
