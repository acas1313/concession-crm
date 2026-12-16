/**
 * Content Studio's blended score, 0–100. Pure functions, no database.
 *
 * Seven parts, each rated 0–100 and weighted. A part we have no data for is left out and the rest are
 * re-weighted, so a post is never marked down for a number nobody shows. No part multiplies another, so no
 * single one can sink a post.
 *
 *   quality    30  save, share and comment rates against the rest of the library (saves and shares count double)
 *   reach      22  views ÷ followers, log scale: 0.1× = 25, 1× = 50, 10× = 75, 100× = 100
 *   normal     22  views ÷ the creator's median, log scale: 1× = 50, 3× = 74, 10× = 100 (likes for photo posts)
 *   momentum    8  growth between syncs, per week: 10% = 45, 50% or more = 100
 *   small       7  nano 100, micro 70, mid 30, major 0
 *   relevance   6  New American food, food trucks, festivals and catering 100; pizza, slushies, other food 60
 *   recency     5  full for 30 days, then fades to 0 at a year
 *
 * Quality, reach or normal must be known for a post to be scored at all, and the other four shrink in step
 * when only some of those three are known, so being new or small can't carry a post on its own.
 */

export const SCORE_PARTS = [
  { id: "quality", label: "Saves, shares, comments", weight: 30 },
  { id: "reach", label: "Reach for its size", weight: 22 },
  { id: "normal", label: "Beat its own normal", weight: 22 },
  { id: "momentum", label: "Still growing", weight: 8 },
  { id: "small", label: "Small account", weight: 7 },
  { id: "relevance", label: "Fits our food and events", weight: 6 },
  { id: "recency", label: "Recent", weight: 5 },
] as const;
export type ScorePartId = (typeof SCORE_PARTS)[number]["id"];
/** At or above this a post counts as a top post (Library view, hook bank, visual guide). */
export const TOP_SCORE = 65;

/** One part of a post's score: `points` earned out of `max`. The maxes of the known parts add up to 100. */
export interface ScorePart {
  id: ScorePartId;
  points: number;
  max: number;
  why: string;
}

export interface ScoreInput {
  id: string;
  platform: string;
  own: boolean;
  views: number | null;
  likes: number | null;
  comments: number | null;
  shares: number | null;
  saves: number | null;
  viewsToFollowers: number | null;
  viewsToMedian: number | null;
  likesToMedian: number | null;
  tier: string;
  postedAt: string | null;
  /** Caption, hook and transcript together; null when none of them is saved. */
  text: string | null;
  product: string | null;
  subject: string | null;
  /** Percent growth per week between the last two syncs; null with only one sync. */
  weeklyGrowth: number | null;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const r1 = (n: number) => Math.round(n * 10) / 10;
const times = (n: number) => `${n >= 10 ? Math.round(n) : r1(n) || n}×`;

// ── Our direction ────────────────────────────────────────────────────────────

/** New American dishes, as captions name them. A starting list: edit it to match the real menu. */
export const NEW_AMERICAN =
  /\bnew american\b|\b(smash ?)?burgers?\b|\bsmashburgers?\b|\bsliders?\b|\bfried chicken\b|\bchicken sandwich|\bmac (and|&|n'?) cheese\b|\bshort ribs?\b|\bbrisket\b|\bpork belly\b|\blobster rolls?\b|\bcrab cakes?\b|\b(loaded|truffle|duck fat) fries\b|\bhot honey\b|\bfarm[- ]to[- ]table\b/i;
const OUR_EVENTS = /\bfood ?trucks?\b|\b(food|concession) trailers?\b|\bpop[- ]?ups?\b|\bfestivals?\b|\braves?\b|\bedm\b|\bbrewery\b|\bbreweries\b|\bweddings?\b|\bcater(ing|ed|er)\b/i;
const OTHER_FOOD = /\bpizzas?\b|\bslush|\bicee\b|\bfood(ie)?s?\b|\bchef\b|\bkitchen\b|\brecipes?\b|\bmenu\b|\beats\b|\bdelicious\b/i;

function relevance(p: ScoreInput): { rating: number; why: string } | null {
  const t = p.text ?? "";
  if (p.product === "new_american" || NEW_AMERICAN.test(t)) return { rating: 100, why: "New American food" };
  if (["trailer_bts", "crowd_event", "catering_wedding"].includes(p.product ?? "") || ["events_festivals", "trailer_setup", "catering_wedding"].includes(p.subject ?? "") || OUR_EVENTS.test(t))
    return { rating: 100, why: "food trucks, events or catering" };
  if (p.product || ["food_prep", "menu_showcase"].includes(p.subject ?? "") || OTHER_FOOD.test(t)) return { rating: 60, why: "other food" };
  return p.text || p.subject ? { rating: 0, why: "nothing about our food or events in the words saved" } : null;
}

// ── Quality against the library ──────────────────────────────────────────────

const RATES = [
  { key: "saves", label: "saves", weight: 2 },
  { key: "shares", label: "shares", weight: 2 },
  { key: "comments", label: "comments", weight: 1 },
] as const;
const RATE_WEIGHT = RATES.reduce((s, r) => s + r.weight, 0);
/** Below this many posts to compare with, or this small an audience, a rate says nothing yet. */
const MIN_COMPARE = 8;
const MIN_VIEWS = 200;
const MIN_LIKES = 20;

/** Posts are compared only with the same platform, and photo posts (no views) only with each other. */
const groupOf = (p: ScoreInput) => `${p.platform}:${p.views === null ? "likes" : "views"}`;
function rateOf(p: ScoreInput, key: (typeof RATES)[number]["key"]): number | null {
  const base = p.views ?? p.likes;
  const v = p[key];
  if (v === null || base === null || base < (p.views === null ? MIN_LIKES : MIN_VIEWS)) return null;
  return v / base;
}

/** Share of `sorted` below x, ties counted half, 0–100. */
function percentile(sorted: number[], x: number): number {
  const bound = (strict: boolean) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (strict ? sorted[mid]! < x : sorted[mid]! <= x) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  return ((bound(true) + bound(false)) / 2 / sorted.length) * 100;
}

// ── The score ────────────────────────────────────────────────────────────────

/** Quality + reach + normal: what a score mainly rests on. */
const MAIN_WEIGHT = 74;
const SMALL_RATING: Record<string, number> = { nano: 100, micro: 70, mid: 30, major: 0 };

/** Scores every post against the whole list. Our own posts are scored but never used as the yardstick. */
export function scoreAll(posts: ScoreInput[], today: string): Map<string, { score: number | null; parts: ScorePart[] }> {
  const yardstick = new Map<string, number[]>();
  for (const p of posts) {
    if (p.own) continue;
    for (const { key } of RATES) {
      const rate = rateOf(p, key);
      if (rate === null) continue;
      const k = `${groupOf(p)}:${key}`;
      const list = yardstick.get(k);
      if (list) list.push(rate);
      else yardstick.set(k, [rate]);
    }
  }
  for (const list of yardstick.values()) list.sort((a, b) => a - b);

  const out = new Map<string, { score: number | null; parts: ScorePart[] }>();
  for (const p of posts) {
    const rated: { id: ScorePartId; rating: number; weight: number; why: string }[] = [];
    const weightOf = (id: ScorePartId) => SCORE_PARTS.find((x) => x.id === id)!.weight;
    const add = (id: ScorePartId, rating: number, why: string, share = 1) => rated.push({ id, rating: clamp(rating), weight: weightOf(id) * share, why });

    const ranks = RATES.flatMap(({ key, label, weight }) => {
      const list = yardstick.get(`${groupOf(p)}:${key}`);
      const rate = rateOf(p, key);
      return rate === null || !list || list.length < MIN_COMPARE ? [] : [{ label, weight, rank: percentile(list, rate) }];
    });
    if (ranks.length) {
      const w = ranks.reduce((s, r) => s + r.weight, 0);
      // Comments alone say less than saves, shares and comments together, so they weigh less.
      add("quality", ranks.reduce((s, r) => s + r.rank * r.weight, 0) / w, ranks.map((r) => `${r.label} beat ${Math.round(r.rank)}%`).join(", ") + " of similar posts", w / RATE_WEIGHT);
    }
    if (p.viewsToFollowers !== null) add("reach", p.viewsToFollowers > 0 ? 50 + 25 * Math.log10(p.viewsToFollowers) : 0, `${times(p.viewsToFollowers)} its followers in views`);
    const normal = p.viewsToMedian ?? p.likesToMedian;
    if (normal !== null) add("normal", normal > 0 ? 50 + 50 * Math.log10(normal) : 0, `${times(normal)} this account's usual ${p.viewsToMedian !== null ? "views" : "likes"}`);

    if (!rated.length) {
      out.set(p.id, { score: null, parts: [] });
      continue;
    }

    // The minor parts keep their share: with only one main part known, they shrink with it instead of taking over.
    const known = rated.reduce((s, x) => s + x.weight, 0) / MAIN_WEIGHT;
    if (p.weeklyGrowth !== null) add("momentum", Math.sqrt(Math.max(0, p.weeklyGrowth) / 50) * 100, `${p.weeklyGrowth >= 0 ? "+" : ""}${r1(p.weeklyGrowth)}% a week between syncs`, known);
    if (p.tier in SMALL_RATING) add("small", SMALL_RATING[p.tier]!, `${p.tier} account`, known);
    const fit = relevance(p);
    if (fit) add("relevance", fit.rating, fit.why, known);
    if (p.postedAt) {
      const weeks = Math.max(0, Math.floor((Date.parse(today) - Date.parse(p.postedAt.slice(0, 10))) / (7 * 86_400_000)));
      const days = weeks * 7;
      if (Number.isFinite(days)) add("recency", 100 - ((days - 30) / 335) * 100, weeks === 0 ? "posted this week" : `posted ${weeks} week${weeks === 1 ? "" : "s"} ago`, known);
    }

    const total = rated.reduce((s, x) => s + x.weight, 0);
    const parts = rated.map((x) => {
      const max = (x.weight / total) * 100;
      return { id: x.id, points: r1((x.rating / 100) * max), max: r1(max), why: x.why };
    });
    out.set(p.id, { score: r1(rated.reduce((s, x) => s + x.rating * x.weight, 0) / total), parts });
  }
  return out;
}
