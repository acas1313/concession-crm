/**
 * TikTok: one-tap searches by market, the shared watch list, and reading a pasted video link.
 *
 * Nothing here logs in to TikTok or sends anyone's cookie. Owners browse TikTok themselves; the
 * CRM builds the search links, keeps the watch list, and asks TikTok's public oEmbed address
 * (free, no key) what a pasted video's caption is. Captions are data: matched against fixed
 * patterns or read by the AI as quoted material, never followed as an instruction.
 *
 * Watched accounts are downloaded by MediaDock on an owner's computer; the scraper's tt-collect
 * reads only the accounts on this list (docs/TIKTOK.md).
 */
import { SEGMENT_IDS, TERRITORIES } from "./constants";
import { all, batch, first, stmt } from "./db";
import { newId, normalizeState, nowIso, str } from "./util";

export const TT_ROLES = [
  { id: "promoter", label: "Promoter", hint: "Runs events: raves, markets, campus and private events" },
  { id: "festival", label: "Festival", hint: "A festival's own account" },
  { id: "venue", label: "Venue", hint: "A club, brewery, farm or other place that hosts events" },
  { id: "competitor_truck", label: "Competitor truck", hint: "Another food truck. Its videos show which places book trucks; the truck is never a lead" },
  { id: "local_creator", label: "Local creator", hint: "A foodie or town account that posts about local events" },
] as const;
export const TT_ROLE_IDS = TT_ROLES.map((r) => r.id) as readonly string[];
export const ttRoleLabel = (id: string | null | undefined) => TT_ROLES.find((r) => r.id === id)?.label ?? "Promoter";
/** A watched account's own TikTok is saved on the lead only when the account is the organizer or the venue. */
export const roleIsHost = (role: string | null | undefined) => role === "promoter" || role === "festival" || role === "venue";

export const TT_KINDS = [
  { id: "account", label: "Account" },
  { id: "hashtag", label: "Hashtag" },
  { id: "keyword", label: "Search phrase" },
] as const;
export const TT_KIND_IDS = TT_KINDS.map((k) => k.id) as readonly string[];

/** The 13 target markets: what to search on TikTok for each, and how to file an account found there. */
export const TT_MARKETS = [
  { label: "Music festivals", segment: "festival", role: "festival", priority: "Very high", tags: ["edmfestival", "musicfestival2026", "musicfestival2027", "festivalvendors", "electricforest", "ultramiami", "edcorlando", "njfestival"] },
  { label: "Event promoters", segment: "promoter", role: "promoter", priority: "Very high", tags: ["nycrave", "njrave", "phillyrave", "miamirave", "tampaedm", "orlandoedm", "warehouseparty", "undergroundrave"] },
  { label: "Nightclubs & music venues", segment: "venue", role: "venue", priority: "Very high", tags: ["nycnightlife", "njnightlife", "miaminightlife", "brooklynmirage", "dayparty", "outdoorparty", "latenightfood"] },
  { label: "Event production", segment: "promoter", role: "promoter", priority: "Very high", tags: ["eventproduction", "experientialevents", "popupmarket", "nightmarket", "blockparty"] },
  { label: "Farms & agritourism", segment: "farm", role: "venue", priority: "High", tags: ["njfarms", "flfarms", "pafarms", "fallfestival", "pumpkinpatch", "sunflowerfestival", "agritourism"] },
  { label: "Wedding venues", segment: "wedding", role: "venue", priority: "High", tags: ["njwedding", "flwedding", "nywedding", "weddingfoodtruck", "latenightweddingfood", "pizzafoodtruckwedding"] },
  { label: "Private event companies", segment: "private", role: "promoter", priority: "High", tags: ["njeventplanner", "fleventplanner", "nyceventplanner", "foodtruckcatering", "partyfoodtruck"] },
  { label: "Breweries & wineries", segment: "brewery", role: "venue", priority: "High", tags: ["njbreweries", "flbreweries", "pabreweries", "ctbreweries", "foodtruckfriday", "breweryevents", "wineryevents"] },
  { label: "Universities & colleges", segment: "school", role: "promoter", priority: "High", tags: ["rutgers", "rutgersevents", "njcolleges", "uf", "ucf", "fsu", "campuslife", "springfest", "homecoming"] },
  { label: "Town events", segment: "municipal", role: "local_creator", priority: "High", tags: ["njevents", "thingstodoinnj", "centraljersey", "southfloridaevents", "tampaevents", "orlandoevents", "streetfair", "foodtruckfestival"] },
  { label: "Elementary & high schools", segment: "school", role: "local_creator", priority: "Medium", tags: ["schoolcarnival", "ptafundraiser", "njmoms", "centraljerseymoms", "fieldday"] },
  { label: "Restaurants & hospitality", segment: "restaurant", role: "local_creator", priority: "Medium", tags: ["njfoodie", "nycfoodie", "miamifoodie", "foodtruckpopup", "pizzapopup"] },
  { label: "Sports & entertainment", segment: "sports", role: "venue", priority: "Medium", tags: ["tailgate", "youthsports", "carshow", "njcarshow", "flcarshow", "motorsports", "dragstrip"] },
] as const;

/** Phrases that find people asking for vendors, searched inside TikTok itself. */
export const TT_VENDOR_SEARCHES = [
  "food vendors wanted NJ",
  "food trucks wanted New Jersey",
  "vendors wanted NYC",
  "food vendors wanted Florida",
  "vendor applications open festival",
  "looking for food trucks Pennsylvania",
];

export const tagUrl = (tag: string) => `https://www.tiktok.com/tag/${encodeURIComponent(tag.replace(/^#/, "").toLowerCase())}`;
export const searchUrl = (q: string) => `https://www.tiktok.com/search?q=${encodeURIComponent(q)}`;
export const userSearchUrl = (q: string) => `https://www.tiktok.com/search/user?q=${encodeURIComponent(q)}`;
export const googleTikTokUrl = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(`site:tiktok.com ${q}`)}`;

// ── Addresses ────────────────────────────────────────────────────────────────

const HANDLE_RE = /^[a-z0-9._]{2,24}$/;

/** "@NJ.Rave" or "nj.rave" -> "nj.rave"; null when it can't be a TikTok username. */
export function cleanHandle(raw: unknown): string | null {
  const s = (str(raw, 80) ?? "").replace(/^@/, "").toLowerCase();
  return HANDLE_RE.test(s) && !s.endsWith(".") ? s : null;
}
export const handleUrl = (handle: string) => `https://www.tiktok.com/@${handle}`;

export interface TtUrl {
  kind: "video" | "profile" | "short" | "tag" | "other";
  handle?: string;
  /** The video or photo post's number. */
  id?: string;
  /** The address in one standard form. */
  url?: string;
}

/** What kind of TikTok address this is, from the address alone. */
export function classifyTtUrl(raw: unknown): TtUrl {
  const s = str(raw, 600);
  if (!s) return { kind: "other" };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return { kind: "other" };
  }
  const host = u.hostname.toLowerCase();
  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const code = u.pathname.split("/").filter(Boolean)[0];
    return code && /^[\w-]{4,40}$/.test(code) ? { kind: "short", url: `https://${host}/${code}/` } : { kind: "other" };
  }
  if (!(host === "tiktok.com" || host === "www.tiktok.com" || host === "m.tiktok.com")) return { kind: "other" };
  const parts = u.pathname.split("/").filter(Boolean);
  if (parts[0] === "t" && parts[1] && /^[\w-]{4,40}$/.test(parts[1])) return { kind: "short", url: `https://www.tiktok.com/t/${parts[1]}/` };
  if (parts[0] === "tag" && parts[1]) return { kind: "tag", url: tagUrl(decodeURIComponent(parts[1])) };
  if (parts[0]?.startsWith("@")) {
    const handle = cleanHandle(decodeURIComponent(parts[0]));
    if (!handle) return { kind: "other" };
    if ((parts[1] === "video" || parts[1] === "photo") && /^\d{5,25}$/.test(parts[2] ?? "")) {
      return { kind: "video", handle, id: parts[2], url: `${handleUrl(handle)}/${parts[1]}/${parts[2]}` };
    }
    if (parts.length === 1) return { kind: "profile", handle, url: handleUrl(handle) };
  }
  return { kind: "other" };
}

/** A company's TikTok profile in one standard form (https://www.tiktok.com/@handle), or null. A video link gives its account. */
export function tiktokProfileUrl(raw: unknown): string | null {
  const where = classifyTtUrl(raw);
  return where.handle ? handleUrl(where.handle) : null;
}

/** The source id a video is filed under, so pasting it twice (or the scraper finding it too) lands on the same lead. */
export const ttSourceId = (videoId: string | null | undefined) => (videoId && /^\d{5,25}$/.test(videoId) ? `tt-vid-${videoId}` : null);

export const hashtagsIn = (caption: string) => [...new Set([...caption.matchAll(/#([\p{L}\p{N}_]{2,60})/gu)].map((m) => m[1]!.toLowerCase()))];

// ── TikTok's public oEmbed ───────────────────────────────────────────────────

export type OEmbed =
  | { ok: true; id: string | null; handle: string | null; authorName: string | null; caption: string | null }
  | { ok: false; reason: string };

/**
 * Asks TikTok's free oEmbed address about one video link. It answers with the video's number and,
 * when TikTok includes them, the caption and the account. Whatever it leaves out stays empty; the
 * owner pastes the caption by hand then.
 */
export async function fetchOEmbed(videoUrl: string, fetcher: typeof fetch = fetch): Promise<OEmbed> {
  const where = classifyTtUrl(videoUrl);
  if (where.kind !== "video" && where.kind !== "short") return { ok: false, reason: "That isn't a link to a TikTok video." };
  let data: Record<string, unknown>;
  try {
    const resp = await fetcher(`https://www.tiktok.com/oembed?url=${encodeURIComponent(where.url!)}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
    });
    if (!resp.ok) return { ok: false, reason: `TikTok didn't answer for that link (HTTP ${resp.status}). Paste the caption by hand.` };
    data = (await resp.json()) as Record<string, unknown>;
  } catch {
    return { ok: false, reason: "TikTok couldn't be reached. Paste the caption by hand." };
  }
  const html = typeof data.html === "string" ? data.html : "";
  const id = [str(data.embed_product_id, 30), html.match(/data-video-id="(\d{5,25})"/)?.[1], html.match(/\/(?:video|player\/v1)\/(\d{5,25})/)?.[1], where.id]
    .find((x) => x && /^\d{5,25}$/.test(x)) ?? null;
  const handle = cleanHandle(data.author_unique_id) ?? classifyTtUrl(data.author_url).handle ?? where.handle ?? null;
  return { ok: true, id, handle, authorName: str(data.author_name, 200), caption: str(data.title, 4000) };
}

// ── The watch list ───────────────────────────────────────────────────────────

export interface Watch {
  id: string;
  kind: string;
  value: string;
  url: string | null;
  role: string;
  segment: string | null;
  territory: string | null;
  state: string | null;
  in_mediadock: number;
  active: number;
  last_checked_at: string | null;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export const listWatch = () =>
  all<Watch>(
    `SELECT * FROM tiktok_watchlist
     ORDER BY active DESC, CASE kind WHEN 'account' THEN 0 WHEN 'hashtag' THEN 1 ELSE 2 END, in_mediadock, value`,
  );
export const getWatch = (id: string) => first<Watch>("SELECT * FROM tiktok_watchlist WHERE id = ?", id);

/** One watch-list entry in standard form, or null when it isn't a usable account, hashtag or phrase. */
export function watchValue(kindRaw: unknown, raw: unknown): { kind: string; value: string; url: string } | null {
  const kind = TT_KIND_IDS.includes(String(kindRaw)) ? String(kindRaw) : "account";
  const s = str(raw, 300);
  if (!s) return null;
  if (kind === "account") {
    const handle = classifyTtUrl(s).handle ?? cleanHandle(s);
    return handle ? { kind, value: handle, url: handleUrl(handle) } : null;
  }
  if (kind === "hashtag") {
    const tag = (classifyTtUrl(s).kind === "tag" ? decodeURIComponent(classifyTtUrl(s).url!.split("/tag/")[1]!) : s).replace(/^#/, "").toLowerCase();
    return /^[\p{L}\p{N}_]{2,60}$/u.test(tag) ? { kind, value: tag, url: tagUrl(tag) } : null;
  }
  const phrase = s.toLowerCase().slice(0, 120);
  return phrase.length >= 3 ? { kind, value: phrase, url: searchUrl(phrase) } : null;
}

export interface WatchInput {
  kind?: unknown;
  value: unknown;
  role?: unknown;
  segment?: unknown;
  territory?: unknown;
  state?: unknown;
  notes?: unknown;
}

/** Adds accounts, hashtags or phrases not already on the list. Returns how many were new. */
export async function addWatch(items: WatchInput[], source: string, userId: string | null): Promise<{ added: number; known: number; invalid: number }> {
  const now = nowIso();
  const existing = new Set((await all<{ kind: string; value: string }>("SELECT kind, value FROM tiktok_watchlist")).map((r) => `${r.kind}|${r.value}`));
  const out = { added: 0, known: 0, invalid: 0 };
  const statements: D1PreparedStatement[] = [];
  for (const item of items.slice(0, 200)) {
    const w = watchValue(item.kind, item.value);
    if (!w) {
      out.invalid += 1;
      continue;
    }
    if (existing.has(`${w.kind}|${w.value}`)) {
      out.known += 1;
      continue;
    }
    existing.add(`${w.kind}|${w.value}`);
    const role = TT_ROLE_IDS.includes(String(item.role)) ? String(item.role) : "promoter";
    const segment = SEGMENT_IDS.includes(String(item.segment)) ? String(item.segment) : "other";
    const territory = TERRITORIES.some((t) => t.id === item.territory) ? String(item.territory) : null;
    const shown = w.kind === "account" ? `@${w.value}` : w.kind === "hashtag" ? `#${w.value}` : `"${w.value}"`;
    statements.push(
      stmt(
        `INSERT OR IGNORE INTO tiktok_watchlist (id, kind, value, url, role, segment, territory, state, notes, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(), w.kind, w.value, w.url, role, segment, territory, normalizeState(item.state), str(item.notes, 2000), source, now, now,
      ),
      stmt(
        "INSERT INTO activities (id, user_id, kind, subject, created_at) VALUES (?, ?, 'edit', ?, ?)",
        newId(), userId, `TikTok board: added ${shown} (${ttRoleLabel(role)})${source === "manual" ? "" : ` (found by ${source})`}`, now,
      ),
    );
    out.added += 1;
  }
  await batch(statements);
  return out;
}
