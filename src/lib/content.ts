/**
 * Content Studio (docs/CONTENT_STUDIO.md): accounts we study for content ideas, the posts MediaDock
 * downloads from them, the small-account-first outlier math, and the one import path every post
 * takes (the scraper's POST /api/content/import and the Quick-Paste screen both use importContent).
 *
 * Rules kept here:
 * - A missing number stays NULL. A ratio is only worked out when both sides are known.
 * - Imports fill blanks and refresh counts. They never touch starred, owner notes or anything an owner edited.
 * - Captions, transcripts and comments are data. They are matched against fixed word lists, never followed.
 */
import { NEW_AMERICAN, scoreAll, type ScorePart } from "./content-score";
import { all, batch, first, stmt } from "./db";
import { newId, nowIso, str, text, today, addDays } from "./util";

// ── Choices ──────────────────────────────────────────────────────────────────

type Choice = { id: string; label: string };
const ids = (list: readonly Choice[]) => list.map((c) => c.id) as readonly string[];
export const labelOf = (list: readonly Choice[], id: string | null | undefined) => (id ? (list.find((c) => c.id === id)?.label ?? id) : "");

export const PLATFORMS = [
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "youtube", label: "YouTube" },
] as const;
export const PLATFORM_IDS = ids(PLATFORMS);

export const MEDIA_KINDS = [
  { id: "reel", label: "Reel" },
  { id: "tiktok_video", label: "TikTok video" },
  { id: "carousel", label: "Carousel" },
  { id: "photo", label: "Photo" },
  { id: "story", label: "Story" },
  { id: "short", label: "Short" },
] as const;
export const MEDIA_KIND_IDS = ids(MEDIA_KINDS);

export const CATEGORIES = [
  { id: "competitor_new_american", label: "New American competitor" },
  { id: "competitor_pizza", label: "Pizza competitor" },
  { id: "competitor_drinks", label: "Drinks / slushy competitor" },
  { id: "food_truck_general", label: "Food truck (other)" },
  { id: "festival_rave", label: "Festival / rave" },
  { id: "local_foodie", label: "Local foodie / events page" },
  { id: "wedding_catering", label: "Wedding / catering" },
  { id: "viral_food_style", label: "Viral food creator" },
  { id: "own_brand", label: "Our own account" },
] as const;
export const CATEGORY_IDS = ids(CATEGORIES);

export const TIERS = [
  { id: "nano", label: "Nano (under 10K)" },
  { id: "micro", label: "Micro (10K–50K)" },
  { id: "mid", label: "Mid (50K–250K)" },
  { id: "major", label: "Major (250K+)" },
  { id: "unknown", label: "Unknown" },
] as const;
export const TIER_IDS = ids(TIERS);

export const HOOK_TYPES = [
  { id: "visual_pull_pour", label: "Visual pull / pour" },
  { id: "numbers_transparency", label: "Numbers / transparency" },
  { id: "rush_pov", label: "Rush POV" },
  { id: "festival_energy", label: "Festival energy" },
  { id: "local_callout", label: "Local callout" },
  { id: "question_hot_take", label: "Question / hot take" },
  { id: "before_after", label: "Before / after" },
] as const;
export const TRANSITIONS = [
  { id: "quick_cuts", label: "Quick cuts" },
  { id: "match_cut", label: "Match cut" },
  { id: "speed_ramp", label: "Speed ramp" },
  { id: "single_take", label: "Single take" },
  { id: "text_reveal", label: "Text reveal" },
] as const;
export const PACING = [
  { id: "fast", label: "Fast" },
  { id: "medium", label: "Medium" },
  { id: "slow_asmr", label: "Slow / ASMR" },
] as const;
export const LIGHTING = [
  { id: "daylight", label: "Daylight" },
  { id: "golden_hour", label: "Golden hour" },
  { id: "night_neon", label: "Night / neon" },
  { id: "indoor_warm", label: "Indoor warm" },
  { id: "mixed", label: "Mixed" },
] as const;
export const AUDIO_TYPES = [
  { id: "trending_sound", label: "Trending sound" },
  { id: "voiceover", label: "Voiceover" },
  { id: "asmr_natural", label: "ASMR / natural" },
  { id: "music_only", label: "Music only" },
  { id: "voiceover_plus_music", label: "Voiceover + music" },
] as const;
export const CTA_TYPES = [
  { id: "comment", label: "Comment" },
  { id: "tag_friend", label: "Tag a friend" },
  { id: "link_in_bio", label: "Link in bio" },
  { id: "dm_keyword", label: "DM a keyword" },
  { id: "save", label: "Save this" },
  { id: "visit_location", label: "Come visit" },
  { id: "none", label: "No call to action" },
] as const;
export const SUBJECTS = [
  { id: "food_prep", label: "Food prep" },
  { id: "events_festivals", label: "Events / festivals" },
  { id: "customer_reactions", label: "Customer reactions" },
  { id: "storytelling", label: "Storytelling" },
  { id: "trailer_setup", label: "Trailer setup" },
  { id: "catering_wedding", label: "Catering / wedding" },
  { id: "menu_showcase", label: "Menu showcase" },
  { id: "local_promo", label: "Local promo" },
] as const;
export const STYLES = [
  { id: "asmr_sensory", label: "ASMR / sensory" },
  { id: "fast_montage", label: "Fast montage" },
  { id: "talking_head", label: "Talking head" },
  { id: "bts_vlog", label: "Behind the scenes" },
  { id: "text_hook", label: "Text hook" },
  { id: "customer_reaction", label: "Customer reaction" },
  { id: "carousel", label: "Carousel" },
] as const;
export const PRODUCTS = [
  { id: "new_american", label: "New American" },
  { id: "pizza", label: "Pizza" },
  { id: "slushy", label: "Slushy" },
  { id: "combo", label: "Pizza + slushy" },
  { id: "trailer_bts", label: "Trailer / BTS" },
  { id: "crowd_event", label: "Crowd / event" },
  { id: "catering_wedding", label: "Catering / wedding" },
] as const;
export const PROMOS = [
  { id: "none", label: "No promo" },
  { id: "discount", label: "Discount" },
  { id: "collaboration", label: "Collaboration" },
  { id: "giveaway", label: "Giveaway" },
  { id: "limited_drop", label: "Limited drop" },
  { id: "bundle", label: "Bundle" },
] as const;

export const STATUSES = [
  { id: "idea", label: "Idea" },
  { id: "to_film", label: "To film" },
  { id: "filmed", label: "Filmed" },
  { id: "ready", label: "Ready" },
  { id: "posted", label: "Posted" },
  { id: "skipped", label: "Skipped" },
] as const;
export const STATUS_IDS = ids(STATUSES);

export const GOALS = [
  { id: "steady_growth", label: "Steady growth" },
  { id: "festival_blitz", label: "Festival weekend blitz" },
  { id: "local_popup", label: "Local pop-up / brewery week" },
  { id: "catering_wedding", label: "Wedding & catering push" },
  { id: "brand_launch", label: "Brand launch hype" },
  { id: "promo_collab", label: "Giveaway / collab promo" },
] as const;
export const GOAL_IDS = ids(GOALS);

/** The eight AI Studio actions on a post, in button order. */
export const AI_ACTIONS = [
  { id: "analyze_performance", label: "Analyze performance" },
  { id: "extract_structure", label: "Extract creative structure" },
  { id: "successful_elements", label: "Identify successful elements" },
  { id: "adapt_brand", label: "Adapt to my brand" },
  { id: "original_script", label: "Write an original script" },
  { id: "storyboard", label: "Make a storyboard" },
  { id: "shot_list", label: "Make a shot list" },
  { id: "compare_own", label: "Compare with my posts" },
] as const;
export type AiActionId = (typeof AI_ACTIONS)[number]["id"];
export const AI_ACTION_IDS = ids(AI_ACTIONS);

/** Which choice list each tag column takes its values from. Used by the edit form and by the AI fill. */
export const TAG_FIELDS = {
  media_kind: MEDIA_KINDS,
  hook_type: HOOK_TYPES,
  transitions: TRANSITIONS,
  pacing: PACING,
  visual_lighting: LIGHTING,
  audio_type: AUDIO_TYPES,
  cta_type: CTA_TYPES,
  subject_matter: SUBJECTS,
  content_style: STYLES,
  product_focus: PRODUCTS,
  promo_type: PROMOS,
} as const;
export const pick = (list: readonly Choice[], value: unknown): string | null => (ids(list).includes(String(value)) ? String(value) : null);

// ── Rows ─────────────────────────────────────────────────────────────────────

export interface ContentAccount {
  id: string;
  platform: string;
  handle: string;
  display_name: string | null;
  profile_url: string | null;
  category: string;
  is_own_brand: number;
  track_for_content: number;
  also_track_for_leads: number;
  in_mediadock: number;
  active: number;
  follower_count: number | null;
  size_tier: string | null;
  median_views: number | null;
  avg_engagement_rate: number | null;
  post_count: number;
  last_synced_at: string | null;
  notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

export interface ContentPost {
  id: string;
  account_id: string | null;
  platform: string;
  external_id: string;
  post_url: string;
  creator_handle: string;
  creator_followers_at_import: number | null;
  media_kind: string | null;
  posted_at: string | null;
  posted_time: string | null;
  posted_dow: string | null;
  thumbnail_url: string | null;
  local_file_hint: string | null;
  transcript: string | null;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  metrics_at: string | null;
  views_to_followers: number | null;
  views_to_median: number | null;
  likes_to_median: number | null;
  /** The blended 0–100 score, and what each part added (JSON list of ScorePart). */
  outlier_score: number | null;
  score_parts: string | null;
  is_small_breakout: number;
  save_rate: number | null;
  saves_per_like: number | null;
  share_rate: number | null;
  engagement_rate: number | null;
  duration_sec: number | null;
  hook_text: string | null;
  hook_type: string | null;
  transitions: string | null;
  pacing: string | null;
  visual_colors: string | null;
  visual_typography: string | null;
  visual_lighting: string | null;
  camera_angles: string | null;
  audio_type: string | null;
  music_genre: string | null;
  sound_name: string | null;
  is_trending_audio: number | null;
  caption: string | null;
  keywords_json: string | null;
  hashtags_json: string | null;
  cta_type: string | null;
  cta_text: string | null;
  subject_matter: string | null;
  content_style: string | null;
  product_focus: string | null;
  promo_type: string | null;
  promo_details: string | null;
  top_comments: string | null;
  sentiment_positive: string | null;
  sentiment_complaints: string | null;
  audience_faqs: string | null;
  why_it_worked: string | null;
  adaptation_idea: string | null;
  ai_analyzed_at: string | null;
  starred: number;
  owner_notes: string | null;
  source: string;
  created_at: string;
  updated_at: string;
}

/** A library card: the post plus its account's tier and whether the account is ours. */
export type LibraryPost = ContentPost & { size_tier: string | null; is_own_brand: number | null; followers: number | null };

export interface PostOutput {
  id: string;
  post_id: string;
  action_kind: string;
  output_text: string;
  model: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface Pillar {
  id: string;
  name: string;
  target_pct: number;
  description: string;
  example_angles: string | null;
  sort_order: number;
  updated_at: string;
}

export interface RoadmapItem {
  id: string;
  roadmap_id: string | null;
  target_date: string | null;
  target_time: string | null;
  platform: string;
  media_kind: string | null;
  pillar_id: string | null;
  title: string;
  subject_matter: string | null;
  content_style: string | null;
  promo_type: string | null;
  audio_cue: string | null;
  visual_cue: string | null;
  hook_draft: string | null;
  script_draft: string | null;
  storyboard_draft: string | null;
  shot_list: string | null;
  caption_draft: string | null;
  cta_draft: string | null;
  hashtags: string | null;
  inspiration_post_ids: string | null;
  status: string;
  published_url: string | null;
  own_views: number | null;
  own_likes: number | null;
  own_saves: number | null;
  owner_id: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// ── The outlier math (small accounts first) ──────────────────────────────────

/** Follower count → size tier. Unknown followers → "unknown", never a guess. */
export function sizeTier(followers: number | null | undefined): string {
  if (followers === null || followers === undefined || !Number.isFinite(followers) || followers < 0) return "unknown";
  if (followers < 10_000) return "nano";
  if (followers < 50_000) return "micro";
  if (followers < 250_000) return "mid";
  return "major";
}

/** How many posts an account needs before its median counts as its "normal". */
export const MEDIAN_MIN_POSTS = 5;
/** views ÷ followers at or above this, from an account under 50K followers, is a small-account breakout. */
export const BREAKOUT_VTF = 5;

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;
/** a ÷ b as a ratio, or null when either side is unknown or b is 0. */
const ratio = (a: number | null | undefined, b: number | null | undefined) =>
  a === null || a === undefined || b === null || b === undefined || b <= 0 ? null : a / b;
const pct = (a: number | null | undefined, b: number | null | undefined) => {
  const r = ratio(a, b);
  return r === null ? null : round(r * 100, 2);
};

export interface Derived {
  views_to_followers: number | null;
  views_to_median: number | null;
  likes_to_median: number | null;
  is_small_breakout: number;
  save_rate: number | null;
  saves_per_like: number | null;
  share_rate: number | null;
  engagement_rate: number | null;
}

/**
 * The plain ratios on a post. Rates are percentages (6.2 = 6.2%). Instagram photos and carousels show no
 * views, so those get likes ÷ the creator's median likes instead. The 0–100 score is in content-score.ts.
 */
export function derive(
  m: { views: number | null; likes: number | null; comments: number | null; shares: number | null; saves: number | null },
  followers: number | null,
  creatorMedian: number | null,
  creatorMedianLikes: number | null = null,
): Derived {
  const vtf = ratio(m.views, followers);
  const vtm = ratio(m.views, creatorMedian);
  const ltm = m.views === null ? ratio(m.likes, creatorMedianLikes) : null;
  // Engagement needs likes and comments at least; shares and saves count when known (Instagram rarely shows shares).
  const engaged = m.likes !== null && m.comments !== null ? m.likes + m.comments + (m.shares ?? 0) + (m.saves ?? 0) : null;
  return {
    views_to_followers: vtf === null ? null : round(vtf),
    views_to_median: vtm === null ? null : round(vtm),
    likes_to_median: ltm === null ? null : round(ltm),
    is_small_breakout: followers !== null && followers < 50_000 && vtf !== null && vtf >= BREAKOUT_VTF ? 1 : 0,
    save_rate: pct(m.saves, m.views),
    saves_per_like: pct(m.saves, m.likes),
    share_rate: pct(m.shares, m.views),
    engagement_rate: pct(engaged, m.views),
  };
}

/**
 * Refreshes an account's tier, median and averages, then its posts' ratios, then the whole library's scores.
 * Own-brand posts are scored too (they power "Compare with my posts").
 */
export async function recomputeAccounts(accountIds: string[]): Promise<void> {
  const statements: D1PreparedStatement[] = [];
  const now = nowIso();
  for (const accountId of [...new Set(accountIds)]) {
    const account = await first<ContentAccount>("SELECT * FROM content_accounts WHERE id = ?", accountId);
    if (!account) continue;
    const posts = await all<ContentPost>("SELECT * FROM content_posts WHERE account_id = ?", accountId);
    const viewed = posts.map((p) => p.views).filter((v): v is number => v !== null);
    const med = viewed.length >= MEDIAN_MIN_POSTS ? Math.round(median(viewed)!) : null;
    // Likes baseline from the posts that show no views (photos, carousels), for the likes fallback.
    const liked = posts.filter((p) => p.views === null).map((p) => p.likes).filter((v): v is number => v !== null);
    const medLikes = liked.length >= MEDIAN_MIN_POSTS ? median(liked) : null;
    const derived = posts.map((p) => ({ p, d: derive(p, p.creator_followers_at_import ?? account.follower_count, med, medLikes) }));
    const rates = derived.map((x) => x.d.engagement_rate).filter((r): r is number => r !== null);
    const avgEng = rates.length ? round(rates.reduce((a, b) => a + b, 0) / rates.length) : null;
    statements.push(
      stmt(
        "UPDATE content_accounts SET size_tier = ?, median_views = ?, avg_engagement_rate = ?, post_count = ?, updated_at = ? WHERE id = ?",
        sizeTier(account.follower_count), med, avgEng, posts.length, now, accountId,
      ),
    );
    for (const { p, d } of derived) {
      statements.push(
        stmt(
          `UPDATE content_posts SET views_to_followers = ?, views_to_median = ?, likes_to_median = ?, is_small_breakout = ?,
             save_rate = ?, saves_per_like = ?, share_rate = ?, engagement_rate = ? WHERE id = ?`,
          d.views_to_followers, d.views_to_median, d.likes_to_median, d.is_small_breakout,
          d.save_rate, d.saves_per_like, d.share_rate, d.engagement_rate, p.id,
        ),
      );
    }
  }
  await batch(statements);
  await rescoreLibrary();
}

type ScoreRow = Pick<
  ContentPost,
  | "id" | "platform" | "views" | "likes" | "comments" | "shares" | "saves" | "views_to_followers" | "views_to_median" | "likes_to_median"
  | "posted_at" | "product_focus" | "subject_matter" | "outlier_score" | "score_parts"
> & { words: string | null; followers: number | null; own: number };

/**
 * Scores every post again. All of them, because quality is a rank against the rest of the library and recency
 * moves with the calendar. Only rows whose score changed are written.
 */
export async function rescoreLibrary(): Promise<void> {
  const day = today();
  const [rows, snaps] = await Promise.all([
    all<ScoreRow>(
      `SELECT p.id, p.platform, p.views, p.likes, p.comments, p.shares, p.saves, p.views_to_followers, p.views_to_median, p.likes_to_median,
         p.posted_at, p.product_focus, p.subject_matter, p.outlier_score, p.score_parts,
         NULLIF(TRIM(COALESCE(p.caption, '') || ' ' || COALESCE(p.hook_text, '') || ' ' || COALESCE(p.transcript, '')), '') AS words,
         COALESCE(p.creator_followers_at_import, a.follower_count) AS followers, COALESCE(a.is_own_brand, 0) AS own
       FROM content_posts p LEFT JOIN content_accounts a ON a.id = p.account_id`,
    ),
    all<{ post_id: string; snapshot_date: string; views: number | null; likes: number | null }>(
      "SELECT post_id, snapshot_date, views, likes FROM content_post_snapshots WHERE snapshot_date >= ? ORDER BY post_id, snapshot_date DESC",
      addDays(day, -45),
    ),
  ]);
  const history = new Map<string, typeof snaps>();
  for (const s of snaps) {
    const list = history.get(s.post_id);
    if (list) list.push(s);
    else history.set(s.post_id, [s]);
  }
  /** Percent growth per week, from the latest sync back to the nearest one at least 3 days older. */
  const growth = (r: ScoreRow): number | null => {
    const key = r.views === null ? "likes" : "views";
    const list = (history.get(r.id) ?? []).filter((s) => s[key] !== null);
    const latest = list[0];
    if (!latest) return null;
    const gap = (s: { snapshot_date: string }) => (Date.parse(latest.snapshot_date) - Date.parse(s.snapshot_date)) / 86_400_000;
    const before = list.find((s) => gap(s) >= 3);
    const g = before ? ratio(latest[key]! - before[key]!, before[key]) : null;
    return g === null ? null : ((g * 100) / gap(before!)) * 7;
  };
  const scores = scoreAll(
    rows.map((r) => ({
      id: r.id, platform: r.platform, own: r.own === 1, views: r.views, likes: r.likes, comments: r.comments, shares: r.shares, saves: r.saves,
      viewsToFollowers: r.views_to_followers, viewsToMedian: r.views_to_median, likesToMedian: r.likes_to_median, tier: sizeTier(r.followers),
      postedAt: r.posted_at, text: r.words, product: r.product_focus, subject: r.subject_matter, weeklyGrowth: growth(r),
    })),
    day,
  );
  const changed: D1PreparedStatement[] = [];
  for (const r of rows) {
    const { score, parts } = scores.get(r.id)!;
    const json = parts.length ? JSON.stringify(parts) : null;
    if (score !== r.outlier_score || json !== r.score_parts) changed.push(stmt("UPDATE content_posts SET outlier_score = ?, score_parts = ? WHERE id = ?", score, json, r.id));
  }
  await batch(changed);
}

export function scoreParts(json: string | null | undefined): ScorePart[] {
  try {
    const v = JSON.parse(json ?? "[]") as unknown;
    return Array.isArray(v) ? (v as ScorePart[]) : [];
  } catch {
    return [];
  }
}

// ── Addresses ────────────────────────────────────────────────────────────────

const TT_HANDLE = /^[a-z0-9._]{2,24}$/;
const IG_HANDLE = /^[a-z0-9._]{1,30}$/;
const IG_RESERVED = new Set(["p", "reel", "reels", "tv", "stories", "explore", "accounts", "direct", "about", "legal", "developer"]);

/** "@NJ.Pizza" → "nj.pizza" for the platform, or null when it can't be a username there. */
export function cleanContentHandle(platform: string, raw: unknown): string | null {
  const s = (str(raw, 80) ?? "").replace(/^@/, "").toLowerCase();
  if (!s || s.endsWith(".")) return null;
  if (platform === "tiktok") return TT_HANDLE.test(s) ? s : null;
  if (platform === "instagram") return IG_HANDLE.test(s) && !IG_RESERVED.has(s) ? s : null;
  return /^[a-z0-9._-]{2,60}$/.test(s) ? s : null;
}

export function profileUrl(platform: string, handle: string): string {
  if (platform === "tiktok") return `https://www.tiktok.com/@${handle}`;
  if (platform === "instagram") return `https://www.instagram.com/${handle}/`;
  return `https://www.youtube.com/@${handle}`;
}

export interface ContentUrl {
  platform: string | null;
  kind: "post" | "profile" | "short" | "other";
  handle?: string;
  externalId?: string;
  mediaKind?: string;
  url?: string;
}

/** Works out what a pasted TikTok, Instagram or YouTube address points to, from the address alone. */
export function classifyContentUrl(raw: unknown): ContentUrl {
  const s = str(raw, 600);
  if (!s) return { platform: null, kind: "other" };
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return { platform: null, kind: "other" };
  }
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  const parts = u.pathname.split("/").filter(Boolean).map((p) => decodeURIComponent(p));
  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    return parts[0] && /^[\w-]{4,40}$/.test(parts[0]) ? { platform: "tiktok", kind: "short", url: `https://${host}/${parts[0]}/` } : { platform: "tiktok", kind: "other" };
  }
  if (host === "tiktok.com") {
    if (parts[0] === "t" && parts[1] && /^[\w-]{4,40}$/.test(parts[1])) return { platform: "tiktok", kind: "short", url: `https://www.tiktok.com/t/${parts[1]}/` };
    if (parts[0]?.startsWith("@")) {
      const handle = cleanContentHandle("tiktok", parts[0]);
      if (!handle) return { platform: "tiktok", kind: "other" };
      if ((parts[1] === "video" || parts[1] === "photo") && /^\d{5,25}$/.test(parts[2] ?? "")) {
        return {
          platform: "tiktok", kind: "post", handle, externalId: parts[2], mediaKind: parts[1] === "photo" ? "carousel" : "tiktok_video",
          url: `https://www.tiktok.com/@${handle}/${parts[1]}/${parts[2]}`,
        };
      }
      if (parts.length === 1) return { platform: "tiktok", kind: "profile", handle, url: profileUrl("tiktok", handle) };
    }
    return { platform: "tiktok", kind: "other" };
  }
  if (host === "instagram.com" || host === "instagr.am") {
    // /p/CODE, /reel/CODE, /reels/CODE, /tv/CODE, also /handle/p/CODE and /handle/reel/CODE
    const at = parts.findIndex((p) => p === "p" || p === "reel" || p === "reels" || p === "tv");
    if (at >= 0 && parts[at + 1] && /^[\w-]{5,40}$/.test(parts[at + 1]!)) {
      const code = parts[at + 1]!;
      const handle = at === 1 ? (cleanContentHandle("instagram", parts[0]) ?? undefined) : undefined;
      const kind = parts[at] === "p" ? undefined : "reel";
      return { platform: "instagram", kind: "post", handle, externalId: code, mediaKind: kind, url: `https://www.instagram.com/${parts[at] === "p" ? "p" : "reel"}/${code}/` };
    }
    if (parts[0] === "stories" && parts[1] && /^\d{5,25}$/.test(parts[2] ?? "")) {
      const handle = cleanContentHandle("instagram", parts[1]);
      if (handle) return { platform: "instagram", kind: "post", handle, externalId: `story-${parts[2]}`, mediaKind: "story", url: `https://www.instagram.com/stories/${handle}/${parts[2]}/` };
    }
    if (parts.length === 1) {
      const handle = cleanContentHandle("instagram", parts[0]);
      if (handle) return { platform: "instagram", kind: "profile", handle, url: profileUrl("instagram", handle) };
    }
    return { platform: "instagram", kind: "other" };
  }
  if (host === "youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? parts[0] : parts[0] === "shorts" ? parts[1] : u.searchParams.get("v");
    if (id && /^[\w-]{6,20}$/.test(id)) return { platform: "youtube", kind: "post", externalId: id, mediaKind: "short", url: `https://www.youtube.com/shorts/${id}` };
    if (parts[0]?.startsWith("@")) {
      const handle = cleanContentHandle("youtube", parts[0]);
      if (handle) return { platform: "youtube", kind: "profile", handle, url: profileUrl("youtube", handle) };
    }
    return { platform: "youtube", kind: "other" };
  }
  return { platform: null, kind: "other" };
}

// ── Reading captions with fixed word lists ───────────────────────────────────

export const hashtagsOf = (caption: string) => [...new Set([...caption.matchAll(/#([\p{L}\p{N}_]{2,60})/gu)].map((m) => m[1]!.toLowerCase()))];

/** Words that matter to a New American food trailer that also does pizza and slushies. Only words actually in the caption are kept. */
const KEYWORDS = [
  "new american", "burger", "burgers", "smash burger", "smashburger", "sliders", "fried chicken", "chicken sandwich", "mac and cheese", "short rib",
  "brisket", "pork belly", "lobster roll", "crab cake", "loaded fries", "truffle fries", "hot honey", "farm to table",
  "pizza", "slice", "cheese", "pepperoni", "wood fired", "woodfired", "dough", "crust", "oven", "margherita", "garlic knots",
  "slushy", "slushie", "slush", "frozen", "lemonade", "icee", "drink", "mocktail",
  "food truck", "trailer", "pop-up", "popup", "festival", "rave", "edm", "concert", "brewery", "winery", "farm", "market",
  "wedding", "catering", "private event", "late night", "after party", "line", "sold out", "menu", "new item", "special",
];
export function keywordsOf(caption: string): string[] {
  const lower = caption.toLowerCase();
  return KEYWORDS.filter((k) => new RegExp(`(^|[^a-z])${k.replace(/[-]/g, "[- ]?")}([^a-z]|$)`).test(lower));
}

/** The promotion a caption plainly announces, "none" when it announces none. Null when there's no caption to read. */
export function promoOf(caption: string | null): string | null {
  if (!caption) return null;
  const c = caption.toLowerCase();
  if (/\bgiveaway\b|\bto win\b|\bwinner\b|\bwe'?re giving away\b/.test(c)) return "giveaway";
  if (/\bcollab\b|\bcollaboration\b|\bteamed up\b|\bpartnered with\b|\bin partnership\b/.test(c)) return "collaboration";
  if (/\bbundle\b|\bcombo deal\b|\bmeal deal\b/.test(c)) return "bundle";
  if (/\d+\s?% off|\bbogo\b|\bbuy one,? get one\b|\bhalf off\b|\bdiscount\b|\bpromo code\b|\$\d+ off\b/.test(c)) return "discount";
  if (/\blimited (time|edition|drop)\b|\btoday only\b|\bwhile (they|supplies) last\b|\bone day only\b|\bthis weekend only\b/.test(c)) return "limited_drop";
  return "none";
}

/** The call to action a caption plainly makes, with the words it uses. */
export function ctaOf(caption: string | null): { type: string; text: string } | null {
  if (!caption) return null;
  const rules: [string, RegExp][] = [
    ["dm_keyword", /\b(dm|message) (us|me)\b[^.!?\n]{0,60}/i],
    ["link_in_bio", /\blink in (our |my )?bio\b[^.!?\n]{0,40}/i],
    ["tag_friend", /\btag (a|your|someone|the)\b[^.!?\n]{0,60}/i],
    ["save", /\bsave (this|for later|it)\b[^.!?\n]{0,40}/i],
    ["comment", /\b(comment|drop a|let us know|tell us)\b[^.!?\n]{0,60}/i],
    ["visit_location", /\b(come (see|visit|find|through)|find us at|catch us at|pull up|stop by)\b[^.!?\n]{0,80}/i],
  ];
  for (const [type, re] of rules) {
    const m = caption.match(re);
    if (m) return { type, text: m[0].trim().slice(0, 200) };
  }
  return null;
}

/** What the post shows, when the caption names it plainly. */
export function productOf(caption: string | null): string | null {
  if (!caption) return null;
  const c = caption.toLowerCase();
  const pizza = /\bpizza|\bslice|\bpepperoni|\bmargherita/.test(c);
  const slushy = /\bslush|\bicee\b|\bfrozen (drink|lemonade)/.test(c);
  if (/\bnew american\b/.test(c)) return "new_american";
  if (pizza && slushy) return "combo";
  if (pizza) return "pizza";
  if (slushy) return "slushy";
  if (NEW_AMERICAN.test(c)) return "new_american";
  if (/\bwedding|\bcatering|\bcatered\b/.test(c)) return "catering_wedding";
  return null;
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** "Mon"–"Sun" for a YYYY-MM-DD date, or null. */
export function dowOf(date: string | null): string | null {
  if (!date || !/^\d{4}-\d{2}-\d{2}/.test(date)) return null;
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : DOW[d.getUTCDay()]!;
}

/** A timestamp's date and New York clock time. A bare date gives no time (unknown, not midnight). */
export function splitPosted(value: unknown): { date: string | null; time: string | null } {
  const s = str(value, 40);
  if (!s) return { date: null, time: null };
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { date: s, time: null };
  if (/^\d{9,11}$/.test(s)) return splitPosted(new Date(Number(s) * 1000).toISOString());
  if (/^\d{8}$/.test(s)) return { date: `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`, time: null };
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return { date: null, time: null };
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .formatToParts(d)
      .map((p) => [p.type, p.value]),
  );
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}

// ── The one import path ──────────────────────────────────────────────────────

const count = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(/[,\s]/g, "").replace(/(\d)(k|m)$/i, (_, d, u) => `${d}${u.toLowerCase() === "k" ? "e3" : "e6"}`));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};

export interface AccountUpdate {
  platform?: unknown;
  handle?: unknown;
  display_name?: unknown;
  follower_count?: unknown;
}

export interface PostInput {
  platform?: unknown;
  external_id?: unknown;
  url?: unknown;
  handle?: unknown;
  followers?: unknown;
  media_kind?: unknown;
  posted_at?: unknown;
  duration_sec?: unknown;
  views?: unknown;
  likes?: unknown;
  comments?: unknown;
  shares?: unknown;
  saves?: unknown;
  caption?: unknown;
  transcript?: unknown;
  top_comments?: unknown;
  thumbnail_url?: unknown;
  local_file_hint?: unknown;
  sound_name?: unknown;
}

export interface ImportResult {
  received: number;
  created: number;
  updated: number;
  failed: number;
  errors: { index: number; error: string }[];
  postIds: string[];
}

export const MAX_CONTENT_IMPORT = 200;

/** Finds or adds an account. New accounts from an import start as content-only (never leads). */
async function ensureAccount(platform: string, handle: string, now: string, cache: Map<string, ContentAccount>): Promise<ContentAccount> {
  const key = `${platform}|${handle}`;
  const known = cache.get(key) ?? (await first<ContentAccount>("SELECT * FROM content_accounts WHERE platform = ? AND handle = ?", platform, handle));
  if (known) {
    cache.set(key, known);
    return known;
  }
  const id = newId();
  await stmt(
    `INSERT INTO content_accounts (id, platform, handle, profile_url, category, created_at, updated_at) VALUES (?, ?, ?, ?, 'food_truck_general', ?, ?)
     ON CONFLICT(platform, handle) DO NOTHING`,
    id, platform, handle, profileUrl(platform, handle), now, now,
  ).run();
  const row = (await first<ContentAccount>("SELECT * FROM content_accounts WHERE platform = ? AND handle = ?", platform, handle))!;
  cache.set(key, row);
  return row;
}

/**
 * Adds or refreshes posts. Counts (views, likes…) take the newest known value; every other field only
 * fills a blank; starred, owner notes and anything an owner set are never touched. Appends today's
 * snapshot for each post and account, then recomputes the outlier math for the accounts touched.
 */
export async function importContent(source: string, accountUpdates: AccountUpdate[], posts: PostInput[], userId: string | null): Promise<ImportResult> {
  const now = nowIso();
  const day = today();
  const cache = new Map<string, ContentAccount>();
  const touched = new Set<string>();
  const result: ImportResult = { received: posts.length, created: 0, updated: 0, failed: 0, errors: [], postIds: [] };
  const statements: D1PreparedStatement[] = [];

  for (const a of accountUpdates.slice(0, MAX_CONTENT_IMPORT)) {
    const platform = pick(PLATFORMS, a.platform);
    const handle = platform ? cleanContentHandle(platform, a.handle) : null;
    if (!platform || !handle) continue;
    const acct = await ensureAccount(platform, handle, now, cache);
    const followers = count(a.follower_count);
    statements.push(
      stmt(
        `UPDATE content_accounts SET follower_count = COALESCE(?, follower_count), display_name = COALESCE(display_name, ?),
           size_tier = ?, last_synced_at = ?, updated_at = ? WHERE id = ?`,
        followers, str(a.display_name, 200), sizeTier(followers ?? acct.follower_count), now, now, acct.id,
      ),
    );
    if (followers !== null) acct.follower_count = followers;
    touched.add(acct.id);
  }

  for (const [index, p] of posts.slice(0, MAX_CONTENT_IMPORT).entries()) {
    const where = classifyContentUrl(p.url);
    const platform = pick(PLATFORMS, p.platform) ?? where.platform;
    const handle = platform ? (cleanContentHandle(platform, p.handle) ?? where.handle ?? null) : null;
    const externalId = str(p.external_id, 80) ?? where.externalId ?? null;
    if (!platform || !handle || !externalId) {
      result.failed += 1;
      result.errors.push({ index, error: !platform ? "unknown platform" : !handle ? "missing or invalid handle" : "missing external_id (or a post link it can be read from)" });
      continue;
    }
    const postUrl =
      where.kind === "post" && where.url ? where.url
      : platform === "tiktok" ? `https://www.tiktok.com/@${handle}/video/${externalId}`
      : platform === "instagram" ? `https://www.instagram.com/p/${externalId}/`
      : `https://www.youtube.com/shorts/${externalId}`;
    const acct = await ensureAccount(platform, handle, now, cache);
    touched.add(acct.id);
    const caption = text(p.caption, 8000);
    const { date, time } = splitPosted(p.posted_at);
    const m = { views: count(p.views), likes: count(p.likes), comments: count(p.comments), shares: count(p.shares), saves: count(p.saves) };
    const followers = count(p.followers) ?? acct.follower_count;
    const cta = ctaOf(caption);
    const existing = await first<{ id: string }>("SELECT id FROM content_posts WHERE (platform = ? AND external_id = ?) OR post_url = ?", platform, externalId, postUrl);
    const id = existing?.id ?? newId();
    const fill = {
      media_kind: pick(MEDIA_KINDS, p.media_kind) ?? where.mediaKind ?? (platform === "tiktok" ? "tiktok_video" : null),
      posted_at: date,
      posted_time: time,
      posted_dow: dowOf(date),
      thumbnail_url: str(p.thumbnail_url, 1000),
      local_file_hint: str(p.local_file_hint, 500),
      transcript: text(p.transcript, 20_000),
      duration_sec: count(p.duration_sec),
      sound_name: str(p.sound_name, 200),
      caption,
      keywords_json: caption ? JSON.stringify(keywordsOf(caption)) : null,
      hashtags_json: caption ? JSON.stringify(hashtagsOf(caption)) : null,
      cta_type: cta?.type ?? null,
      cta_text: cta?.text ?? null,
      product_focus: productOf(caption),
      promo_type: promoOf(caption),
      top_comments: text(p.top_comments, 8000),
    };
    if (existing) {
      const sets = Object.keys(fill).map((k) => `${k} = COALESCE(${k}, ?)`).join(", ");
      statements.push(
        stmt(
          `UPDATE content_posts SET ${sets},
             creator_followers_at_import = COALESCE(creator_followers_at_import, ?),
             views = COALESCE(?, views), likes = COALESCE(?, likes), comments = COALESCE(?, comments),
             shares = COALESCE(?, shares), saves = COALESCE(?, saves), metrics_at = ?, updated_at = ? WHERE id = ?`,
          ...Object.values(fill), followers, m.views, m.likes, m.comments, m.shares, m.saves, now, now, id,
        ),
      );
      result.updated += 1;
    } else {
      const cols = Object.keys(fill);
      statements.push(
        stmt(
          `INSERT INTO content_posts (id, account_id, platform, external_id, post_url, creator_handle, creator_followers_at_import,
             views, likes, comments, shares, saves, metrics_at, source, created_at, updated_at, ${cols.join(", ")})
           VALUES (${Array(16 + cols.length).fill("?").join(", ")})`,
          id, acct.id, platform, externalId, postUrl, handle, followers,
          m.views, m.likes, m.comments, m.shares, m.saves, now, source, now, now, ...Object.values(fill),
        ),
      );
      result.created += 1;
    }
    if (Object.values(m).some((v) => v !== null)) {
      statements.push(
        stmt(
          `INSERT INTO content_post_snapshots (id, post_id, snapshot_date, views, likes, comments, shares, saves, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(post_id, snapshot_date) DO UPDATE SET views = COALESCE(excluded.views, views), likes = COALESCE(excluded.likes, likes),
             comments = COALESCE(excluded.comments, comments), shares = COALESCE(excluded.shares, shares), saves = COALESCE(excluded.saves, saves)`,
          newId(), id, day, m.views, m.likes, m.comments, m.shares, m.saves, now,
        ),
      );
    }
    result.postIds.push(id);
  }

  // Posts first (one transaction per chunk), then the math, then the account's snapshot for today.
  await batch(statements);
  await recomputeAccounts([...touched]);
  const snaps: D1PreparedStatement[] = [];
  for (const accountId of touched) {
    snaps.push(
      stmt(
        `INSERT INTO content_account_snapshots (id, account_id, snapshot_date, follower_count, median_views, avg_engagement_rate, post_count, created_at)
         SELECT ?, id, ?, follower_count, median_views, avg_engagement_rate, post_count, ? FROM content_accounts WHERE id = ?
         ON CONFLICT(account_id, snapshot_date) DO UPDATE SET follower_count = excluded.follower_count, median_views = excluded.median_views,
           avg_engagement_rate = excluded.avg_engagement_rate, post_count = excluded.post_count`,
        newId(), day, now, accountId,
      ),
    );
  }
  snaps.push(
    stmt(
      "INSERT INTO activities (id, user_id, kind, subject, body, created_at) VALUES (?, ?, 'import', ?, ?, ?)",
      newId(), userId, `Content Studio: ${result.created} new, ${result.updated} refreshed post${result.received === 1 ? "" : "s"} (${source})`,
      result.failed ? `${result.failed} skipped: ${result.errors.slice(0, 5).map((e) => `#${e.index} ${e.error}`).join("; ")}` : null, now,
    ),
  );
  await batch(snaps);
  return result;
}

// ── Accounts ─────────────────────────────────────────────────────────────────

/**
 * Accounts the scraper's content-discover found. They wait, inactive, under "Suggested" on the Accounts
 * tab until an owner keeps or dismisses them. Accounts already listed are left alone. No follower floor.
 */
export async function suggestAccounts(items: { platform?: unknown; handle?: unknown; url?: unknown; category?: unknown; notes?: unknown }[], source: string) {
  const out = { added: 0, known: 0, invalid: 0 };
  const now = nowIso();
  const statements: D1PreparedStatement[] = [];
  const seen = new Set<string>();
  for (const item of items.slice(0, MAX_CONTENT_IMPORT)) {
    const where = classifyContentUrl(item.url ?? item.handle);
    const platform = pick(PLATFORMS, item.platform) ?? where.platform;
    const handle = platform ? (cleanContentHandle(platform, item.handle) ?? where.handle ?? null) : null;
    if (!platform || !handle) {
      out.invalid += 1;
      continue;
    }
    const key = `${platform}|${handle}`;
    if (seen.has(key) || (await first("SELECT 1 FROM content_accounts WHERE platform = ? AND handle = ?", platform, handle))) {
      out.known += 1;
      continue;
    }
    seen.add(key);
    const category = pick(CATEGORIES, item.category);
    statements.push(
      stmt(
        `INSERT OR IGNORE INTO content_accounts (id, platform, handle, profile_url, category, active, notes, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?)`,
        newId(), platform, handle, profileUrl(platform, handle), category && category !== "own_brand" ? category : "food_truck_general", text(item.notes, 1000), source, now, now,
      ),
    );
    out.added += 1;
  }
  if (out.added) {
    statements.push(stmt("INSERT INTO activities (id, kind, subject, created_at) VALUES (?, 'import', ?, ?)", newId(), `Content Studio: ${out.added} suggested account${out.added === 1 ? "" : "s"} (${source})`, now));
  }
  await batch(statements);
  return out;
}

export type AccountRow = ContentAccount & { top_multiple: number | null; followers_30d: number | null; median_30d: number | null };

/** Accounts with their best breakout and the follower / median change over about 30 days. */
export function listAccounts(): Promise<AccountRow[]> {
  const since = addDays(today(), -30);
  return all<AccountRow>(
    `SELECT a.*,
       (SELECT MAX(views_to_followers) FROM content_posts p WHERE p.account_id = a.id) AS top_multiple,
       a.follower_count - (SELECT s.follower_count FROM content_account_snapshots s WHERE s.account_id = a.id AND s.snapshot_date <= ? AND s.follower_count IS NOT NULL ORDER BY s.snapshot_date DESC LIMIT 1) AS followers_30d,
       a.median_views - (SELECT s.median_views FROM content_account_snapshots s WHERE s.account_id = a.id AND s.snapshot_date <= ? AND s.median_views IS NOT NULL ORDER BY s.snapshot_date DESC LIMIT 1) AS median_30d
     FROM content_accounts a
     ORDER BY a.is_own_brand DESC, a.active DESC, CASE a.size_tier WHEN 'nano' THEN 0 WHEN 'micro' THEN 1 WHEN 'mid' THEN 2 WHEN 'major' THEN 3 ELSE 4 END, a.handle`,
    since, since,
  );
}

export const getAccount = (id: string) => first<ContentAccount>("SELECT * FROM content_accounts WHERE id = ?", id);
export const getPost = (id: string) =>
  first<LibraryPost>(
    `SELECT p.*, a.size_tier, a.is_own_brand, COALESCE(p.creator_followers_at_import, a.follower_count) AS followers
     FROM content_posts p LEFT JOIN content_accounts a ON a.id = p.account_id WHERE p.id = ?`,
    id,
  );

// ── Showing numbers ──────────────────────────────────────────────────────────

/** 3200 → "3.2K", 1_250_000 → "1.3M". Null → "". */
export function fmtCount(n: number | null | undefined): string {
  if (n === null || n === undefined) return "";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(n >= 10_000 ? 0 : 1).replace(/\.0$/, "")}K`;
  return String(n);
}
export const fmtPct = (n: number | null | undefined) => (n === null || n === undefined ? "" : `${n >= 10 ? n.toFixed(0) : n.toFixed(1)}%`);
export const fmtX = (n: number | null | undefined) => (n === null || n === undefined ? "" : `${n >= 10 ? Math.round(n) : n.toFixed(1).replace(/\.0$/, "")}×`);

/** The one badge a card shows: the stronger of the two breakout signals. */
export function outlierBadge(p: Pick<ContentPost, "views_to_followers" | "views_to_median" | "likes_to_median">): { text: string; strong: boolean } | null {
  const vtf = p.views_to_followers;
  const vtm = p.views_to_median;
  if (vtf === null && vtm === null) return p.likes_to_median === null ? null : { text: `${fmtX(p.likes_to_median)} median likes`, strong: p.likes_to_median >= 3 };
  if (vtf !== null && (vtm === null || vtf >= vtm)) return { text: `${fmtX(vtf)} followers`, strong: vtf >= 3 };
  return { text: `${fmtX(vtm)} median`, strong: (vtm ?? 0) >= 3 };
}

export const parseList = (json: string | null | undefined): string[] => {
  try {
    const v = JSON.parse(json ?? "[]") as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
};
