/**
 * LinkedIn: who to look for per kind of lead, whether a job title approves vendors, LinkedIn
 * addresses, one-tap searches, and reading a pasted profile or post.
 *
 * Nothing here logs in to LinkedIn or sends anyone's cookie. Owners search LinkedIn themselves
 * from their own browser; the CRM builds the links and reads text an owner pastes. Pasted text
 * is data: it is matched against fixed patterns or read by the AI as quoted material, never
 * followed as an instruction. Emails are never guessed from name patterns.
 */
import { all, first } from "./db";
import TITLES from "./linkedin-titles.json";
import { normalizeEmail, str } from "./util";

export { TITLES as LINKEDIN_TITLES };

export const PRIORITIES = [
  { id: "very_high", label: "Very high" },
  { id: "high", label: "High" },
  { id: "medium", label: "Medium" },
] as const;
const PRIORITY_RANK: Record<string, number> = { very_high: 0, high: 1, medium: 2 };
export const priorityLabel = (id: string | null | undefined) => PRIORITIES.find((p) => p.id === id)?.label ?? null;

export const CROSS_MARKET_TITLES: readonly string[] = TITLES.cross_market_titles;
export const VENDOR_TITLES: readonly string[] = TITLES.vendor_titles;
export const LI_GEOS = TITLES.geos;
export type LiGeo = { id: string; label: string; search: string };

/** Local (around the home base, e.g. "New Brunswick, NJ" -> "New Brunswick") first, then the target areas. */
export function geosWithLocal(homeLabel: string | null | undefined): LiGeo[] {
  const [cityPart, statePart] = (homeLabel ?? "").split(",");
  const city = (cityPart ?? "").trim();
  // With the state spelled out, so "New Brunswick" finds New Jersey and not the Canadian province.
  const code = (statePart ?? "").trim().toUpperCase();
  const name = Object.entries(STATE_NAMES).find(([, c]) => c === code)?.[0];
  const state = name ? name.replace(/\b[a-z]/g, (ch) => ch.toUpperCase()) : "";
  const search = state ? `${city}, ${state}` : city;
  return city ? [{ id: "Local", label: `Local (${city})`, search }, ...LI_GEOS] : [...LI_GEOS];
}

/** Every title to look for on a lead of this segment, best market first. Segments the plan doesn't cover use the cross-market titles. */
export function titlesForSegment(segment: string | null | undefined): string[] {
  const rows = TITLES.markets.filter((m) => m.segment === segment).sort((a, b) => PRIORITY_RANK[a.priority]! - PRIORITY_RANK[b.priority]!);
  const titles = [...new Set(rows.flatMap((m) => m.titles))];
  return titles.length ? titles : [...VENDOR_TITLES];
}

/** The segment's best priority (a segment with two markets takes the higher one), or null when the plan doesn't rank it. */
export function priorityForSegment(segment: string | null | undefined): string | null {
  const rows = TITLES.markets.filter((m) => m.segment === segment);
  if (!rows.length) return null;
  return rows.map((m) => m.priority).sort((a, b) => PRIORITY_RANK[a]! - PRIORITY_RANK[b]!)[0]!;
}

// ── Contact authority: fixed rules on the job title ──────────────────────────

const STOP = new Set(["of", "the", "for", "at", "a", "an"]);
const LEADING_ROLE = new Set(["director", "manager", "coordinator", "producer", "president", "owner", "founder", "promoter", "planner"]);

/** Lowercase words with "&"/"F&B" spelled out and plurals trimmed, so "Director of Events" and "Events Director" compare equal. */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/\bf\s*&\s*b\b|\bf\s+and\s+b\b/g, " food and beverage ")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w));
}

/** "Festival Director" also matches "Director of the Festival" (the role word moved to the front). */
function variants(title: string): string[] {
  const w = words(title);
  const out = [w.join(" ")];
  const last = w[w.length - 1];
  if (w.length > 1 && last && LEADING_ROLE.has(last)) out.push([last, ...w.slice(0, -1)].join(" "));
  return out;
}

const RULES: { level: "approver" | "influencer" | "general"; phrases: string[] }[] = (["approver", "influencer", "general"] as const).map((level) => ({
  level,
  phrases: TITLES.authority[level].flatMap(variants),
}));
const LEVELS = ["approver", "influencer", "general", "unknown"] as const;
export type Authority = (typeof LEVELS)[number];

/**
 * Whether this contact approves food vendors, from fixed rules on the job title (docs/LINKEDIN.md):
 * the highest level any listed title in the role reaches. "Former"/"retired" roles are unknown;
 * "assistant"/"intern" roles drop one level. A contact with no name (an info@ inbox) is general.
 * No title the rules know, and no name to go on, is unknown: nothing is guessed.
 */
export function authorityFor(role: string | null | undefined, opts: { name?: string | null; email?: string | null } = {}): Authority {
  const r = role ? ` ${words(role).join(" ")} ` : "";
  if (r.trim()) {
    if (/ (former|ex|retired|past|previou(?:s|sly)) /.test(r)) return "unknown";
    let best = 3;
    RULES.forEach((rule, i) => {
      if (i < best && rule.phrases.some((p) => r.includes(` ${p} `))) best = i;
    });
    if (best < 3) {
      if (/ (assistant|intern|internship) /.test(r)) best = Math.min(best + 1, 2);
      return LEVELS[best]!;
    }
  }
  if (!opts.name && opts.email) return "general";
  return "unknown";
}

/** A valid stored authority, or the rules' answer when none (or an unknown one) is given. */
export function authorityOf(given: unknown, role: string | null, name: string | null, email: string | null): Authority {
  const g = typeof given === "string" ? given.trim().toLowerCase() : "";
  if ((LEVELS as readonly string[]).includes(g) && g !== "unknown") return g as Authority;
  return authorityFor(role, { name, email });
}

// ── Addresses ────────────────────────────────────────────────────────────────

export interface LiUrl {
  kind: "profile" | "company" | "post" | "other";
  /** Standard address: https://www.linkedin.com/in/<slug>/ or /company/<slug>/; a post's address without its query. */
  url?: string;
  slug?: string;
  /** A post's activity id, when the address carries one. */
  id?: string;
}

/** What kind of LinkedIn address this is, from the address alone. */
export function classifyLiUrl(raw: unknown): LiUrl {
  const s = str(raw, 600);
  if (!s) return { kind: "other" };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return { kind: "other" };
  }
  const host = u.hostname.toLowerCase();
  if (!(host === "linkedin.com" || host.endsWith(".linkedin.com") || host === "lnkd.in")) return { kind: "other" };
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  if (parts[0] === "in" && parts[1]) {
    const slug = parts[1].toLowerCase();
    return { kind: "profile", slug, url: `https://www.linkedin.com/in/${encodeURIComponent(slug)}/` };
  }
  if ((parts[0] === "company" || parts[0] === "school" || parts[0] === "showcase") && parts[1]) {
    const slug = parts[1].toLowerCase();
    return { kind: "company", slug, url: `https://www.linkedin.com/${parts[0]}/${encodeURIComponent(slug)}/` };
  }
  if (parts[0] === "posts" && parts[1]) {
    const id = parts[1].match(/activity-(\d{6,})/)?.[1];
    return { kind: "post", id, slug: parts[1].split("_")[0], url: `https://www.linkedin.com/posts/${encodeURIComponent(parts[1])}/` };
  }
  if (parts[0] === "feed" && parts[1] === "update" && parts[2]) {
    const id = parts[2].match(/activity:(\d{6,})/)?.[1];
    return { kind: "post", id, url: `https://www.linkedin.com/feed/update/${encodeURIComponent(parts[2])}/` };
  }
  if (parts[0] === "pulse" && parts[1]) return { kind: "post", url: `https://www.linkedin.com/pulse/${encodeURIComponent(parts[1])}/` };
  return { kind: "other" };
}

/** A person's profile address in standard form, or null. */
export const profileUrl = (raw: unknown) => {
  const l = classifyLiUrl(raw);
  return l.kind === "profile" ? l.url! : null;
};
/** A company (or school / showcase) page address in standard form, or null. */
export const companyPageUrl = (raw: unknown) => {
  const l = classifyLiUrl(raw);
  return l.kind === "company" ? l.url! : null;
};

/** The source id a pasted profile or post is filed under, so pasting it twice lands on the same lead. */
export function liSourceId(raw: unknown): string | null {
  const l = classifyLiUrl(raw);
  if (l.kind === "post" && l.id) return `li-post-${l.id}`;
  if (l.kind === "profile" && l.slug) return `li-in-${l.slug}`;
  return null;
}

// ── One-tap searches (opened in the owner's own browser) ─────────────────────

const quote = (t: string) => (/\s/.test(t) ? `"${t}"` : t);
const anyOf = (titles: readonly string[]) => (titles.length === 1 ? quote(titles[0]!) : `(${titles.map(quote).join(" OR ")})`);

export const peopleSearchUrl = (q: string) => `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(q)}`;
export const companySearchUrl = (q: string) => `https://www.linkedin.com/search/results/companies/?keywords=${encodeURIComponent(q)}`;
export const postSearchUrl = (q: string) =>
  `https://www.linkedin.com/search/results/content/?keywords=${encodeURIComponent(q)}&sortBy=${encodeURIComponent('"date_posted"')}`;
/** The same search through Google ("X-Ray"): works without being signed in to LinkedIn. */
export const xrayUrl = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(q)}`;

export interface LeadLookup {
  titles: string[];
  priority: string | null;
  people: string;
  vendorPeople: string;
  company: string;
  posts: string;
  xrayPeople: string;
  xrayCompany: string;
}

/** The one-tap searches for a lead: its segment's titles, the vendor titles, its company page and recent posts. */
export function leadLookup(companyName: string, segment: string | null | undefined, state?: string | null, city?: string | null): LeadLookup {
  const name = companyName.replace(/"/g, "").trim();
  const titles = titlesForSegment(segment);
  const top = titles.slice(0, 5);
  const where = [state, city].filter(Boolean).map((p) => `"${p}"`);
  return {
    titles,
    priority: priorityForSegment(segment),
    people: peopleSearchUrl(`"${name}" AND ${anyOf(top)}`),
    vendorPeople: peopleSearchUrl(`"${name}" AND ${anyOf(VENDOR_TITLES)}`),
    company: companySearchUrl(name),
    posts: postSearchUrl(`"${name}"`),
    xrayPeople: xrayUrl(`site:linkedin.com/in "${name}" ${anyOf(top)}`),
    xrayCompany: xrayUrl(`site:linkedin.com/company "${name}"${where.length ? ` (${where.join(" OR ")})` : ""}`),
  };
}

/** A saved title × place search for the board. */
export const titleGeoSearch = (title: string, geo: string) => peopleSearchUrl(`${quote(title)} AND "${geo}"`);

/** Recent-post searches for the board (the plan's Track 2 post queries, run inside LinkedIn). */
export const POST_SEARCHES = [
  '"food vendors" New Jersey',
  '"vendors wanted" festival',
  '"food truck" event New Jersey',
  '"concessions" festival Florida',
  '"employee appreciation" food truck',
  '"festival vendors" NYC',
  '"campus event" food truck',
  '"summer picnic" food truck',
];

// ── Reading a pasted profile or post ─────────────────────────────────────────

export interface LiFacts {
  person_name?: string;
  job_title?: string;
  company_name?: string;
  company_website?: string;
  company_linkedin?: string;
  segment?: string;
  email?: string;
  phone?: string;
  city?: string;
  state?: string;
  event_name?: string;
  start_date?: string;
  end_date?: string;
  date_text?: string;
  recurrence?: string;
  attendance?: number;
  application_url?: string;
  summary?: string;
}

const STATE_NAMES: Record<string, string> = {
  "new jersey": "NJ", "new york": "NY", pennsylvania: "PA", connecticut: "CT", delaware: "DE", florida: "FL", maryland: "MD",
  massachusetts: "MA", "rhode island": "RI", virginia: "VA", georgia: "GA", california: "CA", texas: "TX", michigan: "MI",
  illinois: "IL", tennessee: "TN", colorado: "CO", nevada: "NV", "north carolina": "NC", "south carolina": "SC", ohio: "OH",
};
const STATE_CODES = new Set([...Object.values(STATE_NAMES), "NJ", "NY", "PA", "CT", "DE", "FL"]);
const CITY_STATE = new RegExp(
  `\\b([A-Z][a-zA-Z.'-]+(?:[ \\t]+[A-Z][a-zA-Z.'-]+){0,2}),[ \\t]*(${Object.keys(STATE_NAMES).map((n) => n.replace(/\b\w/g, (c) => c.toUpperCase())).join("|")}|${[...STATE_CODES].join("|")})\\b`,
);
const NOT_CITY = /^(?:greater|in|at|the|and|area|metro|metropolitan|based|located|of)$/i;
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?<!\d)(?:\+?1[\s.-]?)?\(?([2-9]\d{2})\)?[\s.-]?(\d{3})[\s.-]?(\d{4})(?!\d)/;
const URL_RE = /https?:\/\/[^\s<>"')]+/gi;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const DATE_RE = /\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s*[-–]\s*(\d{1,2})(?:st|nd|rd|th)?)?,?\s+((?:19|20)\d{2})\b/i;
const RECURRENCE_RE = /\b(annual|annually|yearly|every year|monthly|every month|weekly|every week|every (?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;
const ATTENDANCE_RE = /\b(\d{1,3}(?:,\d{3})+|\d{3,7})\+?\s*(?:k\b)?\s*(?:attendees|guests|people|fans|visitors|festival-?goers|ravers)\b/i;
const PERSON = /^[A-Z][a-zA-Z'’.-]+(?:\s+[A-Z][a-zA-Z'’.-]+){1,3}$/;
const NOT_PERSON = /\b(LinkedIn|Follow|Connect|Message|Premium|Feed|Home|About|Activity|Experience|Posts?|Events?|Festival|Productions?|Group|LLC|Inc)\b/;

const pad = (n: number) => String(n).padStart(2, "0");
function realDate(y: number, m: number, d: number): string | null {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
}
const stateCode = (s: string) => STATE_NAMES[s.toLowerCase()] ?? (STATE_CODES.has(s.toUpperCase()) ? s.toUpperCase() : undefined);

/** Only what the pasted text states outright: the top lines of a profile, emails, phones, links, a place, a dated event. */
export function readLinkedIn(text: string): LiFacts {
  const out: LiFacts = {};
  const lines = text.split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  // A copied profile or post starts "Name", then "Title at Company" (sometimes "· 2nd" or a pronoun line between).
  const nameIdx = lines.slice(0, 6).findIndex((l) => PERSON.test(l.replace(/\s*[·•].*$/, "").replace(/\s*\((?:she|he|they)\/\w+\)\s*$/i, "")) && !NOT_PERSON.test(l));
  if (nameIdx >= 0) {
    out.person_name = lines[nameIdx]!.replace(/\s*[·•].*$/, "").replace(/\s*\((?:she|he|they)\/\w+\)\s*$/i, "").trim();
    const headline = lines.slice(nameIdx + 1, nameIdx + 4).find((l) => /\s(?:at|@)\s/.test(l) && l.length < 160);
    if (headline) {
      const [role, company] = headline.split(/\s(?:at|@)\s/, 2).map((x) => x.split(/\s[|·•]\s/)[0]!.trim());
      if (role && role.length <= 120) out.job_title = role;
      if (company && company.length <= 120) out.company_name = company;
    }
  }
  const email = [...text.matchAll(EMAIL_RE)].map((m) => normalizeEmail(m[0].replace(/\.$/, ""))).find(Boolean);
  if (email) out.email = email;
  const phone = text.match(PHONE_RE);
  if (phone) out.phone = `(${phone[1]}) ${phone[2]}-${phone[3]}`;
  for (const m of text.matchAll(URL_RE)) {
    const u = m[0].replace(/[.,;:!?]+$/, "");
    const li = classifyLiUrl(u);
    if (li.kind === "company" && !out.company_linkedin) out.company_linkedin = li.url;
    else if (li.kind === "other" && /apply|vendor|application|form|register|signup|forms\.gle|jotform|eventeny|typeform/i.test(u) && !out.application_url) out.application_url = u;
    else if (li.kind === "other" && !out.company_website && !/lnkd\.in|bit\.ly|linktr\.ee|instagram|facebook|eventbrite/i.test(u)) out.company_website = u;
  }
  const cs = text.match(CITY_STATE);
  if (cs) {
    const ws = cs[1]!.split(/\s+/);
    const cut = ws.map((w) => NOT_CITY.test(w)).lastIndexOf(true);
    const city = ws.slice(cut + 1).join(" ");
    const code = stateCode(cs[2]!);
    if (code) {
      out.state = code;
      if (city && !stateCode(city)) out.city = city;
    }
  }
  const d = text.match(DATE_RE);
  if (d) {
    const m = MONTHS.indexOf(d[1]!.slice(0, 3).toLowerCase()) + 1;
    const start = realDate(Number(d[4]), m, Number(d[2]));
    if (start) out.start_date = start;
    const end = d[3] ? realDate(Number(d[4]), m, Number(d[3])) : null;
    if (start && end && end > start) out.end_date = end;
  }
  const rec = text.match(RECURRENCE_RE);
  if (rec) out.recurrence = rec[1]!.toLowerCase().replace("annually", "annual").replace("every year", "annual").replace("yearly", "annual");
  const att = text.match(ATTENDANCE_RE);
  if (att) {
    const n = Number(att[1]!.replace(/,/g, ""));
    if (n >= 50 && n < 5_000_000) out.attendance = n;
  }
  return out;
}

const squash = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * Keeps an AI-read value only when the pasted text supports it: names, titles, places, emails, phones,
 * links and crowd sizes must appear there, a date's year must be written, and a repeat ("annual") must be
 * stated. Whatever can't be checked is dropped, so unknown stays unknown.
 */
export function checkAgainstText(ai: LiFacts, pasted: string): LiFacts {
  const text = squash(pasted);
  const digits = pasted.replace(/\D/g, "");
  const appears = (v: string | undefined) => (v && squash(v) && text.includes(squash(v)) ? v : undefined);
  const yearWritten = (iso: string | undefined) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && pasted.includes(iso.slice(0, 4)) ? iso : undefined);
  const linkIn = (u: string | undefined) => (u && pasted.toLowerCase().includes(u.replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "").toLowerCase()) ? u : undefined);
  const out: LiFacts = {
    person_name: appears(ai.person_name),
    job_title: appears(ai.job_title),
    company_name: appears(ai.company_name),
    company_website: linkIn(ai.company_website),
    company_linkedin: linkIn(ai.company_linkedin),
    city: appears(ai.city),
    event_name: appears(ai.event_name),
    email: ai.email && pasted.toLowerCase().includes(ai.email.toLowerCase()) ? (normalizeEmail(ai.email) ?? undefined) : undefined,
    phone: ai.phone && ai.phone.replace(/\D/g, "").length >= 10 && digits.includes(ai.phone.replace(/\D/g, "").slice(-10)) ? ai.phone : undefined,
    application_url: linkIn(ai.application_url),
    start_date: yearWritten(ai.start_date),
    end_date: yearWritten(ai.end_date),
    date_text: appears(ai.date_text),
    recurrence: ai.recurrence && RECURRENCE_RE.test(pasted) ? ai.recurrence : undefined,
    attendance: ai.attendance && ai.attendance > 0 && pasted.replace(/,/g, "").includes(String(ai.attendance)) ? ai.attendance : undefined,
    segment: ai.segment,
    summary: str(ai.summary, 300) ?? undefined,
  };
  if (ai.state && /^[A-Z]{2}$/.test(ai.state)) {
    const named = Object.entries(STATE_NAMES).some(([name, code]) => code === ai.state && pasted.toLowerCase().includes(name)) || new RegExp(`\\b${ai.state}\\b`).test(pasted);
    if (named) out.state = ai.state;
  }
  if (out.start_date && out.end_date && out.end_date < out.start_date) out.end_date = undefined;
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined && v !== null && v !== "")) as LiFacts;
}

// ── A connection note an owner sends by hand ─────────────────────────────────

/** A plain note with only facts the CRM holds, for when the AI isn't set up. LinkedIn caps notes at 300 characters. */
export function templateNote(p: { contactName: string | null; about: string | null; home: string }): string {
  const first = p.contactName?.split(/\s+/)[0];
  const note =
    `Hi${first ? ` ${first}` : ""}, I run a pizza and frozen-drink concession trailer based near ${p.home}.` +
    `${p.about ? ` I'd love to be considered as a food vendor for ${p.about}.` : " I'd love to be considered as a food vendor at your events."}` +
    " Happy to send our menu and setup details. Thanks!";
  return note.slice(0, 300);
}

// ── Posts the scraper found ──────────────────────────────────────────────────

export interface LiFoundPost {
  id: string;
  url: string;
  title: string | null;
  snippet: string | null;
  author: string | null;
  city: string | null;
  state: string | null;
  start_date: string | null;
  status: string;
  found_at: string;
}

export const listLiFoundPosts = (limit = 60) =>
  all<LiFoundPost>("SELECT * FROM li_found_posts WHERE status = 'new' ORDER BY found_at DESC, title LIMIT ?", limit);
export const countLiFoundPosts = async () => (await first<{ n: number }>("SELECT COUNT(*) AS n FROM li_found_posts WHERE status = 'new'"))?.n ?? 0;
export const getLiFoundPost = (id: string) => first<LiFoundPost>("SELECT * FROM li_found_posts WHERE id = ?", id);
