/**
 * Lead Finder: the owners' control center for everything that finds leads (docs/LEAD_FINDER.md).
 *
 * - Cloud jobs run on GitHub (the scraper repository's run-job workflow). "Run now" starts one; weekly
 *   runs start by themselves and ask GET /api/finder/config first, so a source that is switched off, or
 *   the pause switch, stops them before a single search is spent.
 * - Mac jobs (MediaDock + the Claude app) can't be started from here. They report in when they finish.
 * - The scraper reports to POST /api/finder/runs. What it sends is data: numbers and plain text, shown as is.
 * - Every edit an owner makes here is written to the activities table.
 */
import { env } from "cloudflare:workers";
import { aiConfigured, aiUsage } from "./ai";
import { SEGMENT_IDS } from "./constants";
import { all, batch, first, run, stmt } from "./db";
import { countFoundPosts, FB_AREAS } from "./facebook";
import { countLiFoundPosts } from "./linkedin";
import { activity } from "./opps";
import { getSettings } from "./settings";
import { listWatch } from "./tiktok";
import { isoDate, newId, normalizeUrl, nowIso, num, str, text, today } from "./util";

// ── Vocabulary ───────────────────────────────────────────────────────────────

export const AREAS = FB_AREAS.map((a) => ({ id: a.id as string, label: a.id === "edm" ? "Nationwide EDM" : a.label as string }));
export const AREA_IDS = AREAS.map((a) => a.id);
export const areaLabel = (id: string | null | undefined) => AREAS.find((a) => a.id === id)?.label ?? null;

/** What an owner picks when adding a website, and how the scraper reads it. */
export const SITE_KINDS = [
  { id: "festival_site", label: "Festival or venue site" },
  { id: "wp_events", label: "Brewery or farm site" },
  { id: "calendar_feed", label: "Town or school calendar" },
] as const;
export const SITE_KIND_IDS = SITE_KINDS.map((k) => k.id) as readonly string[];
export const TARGET_KIND_IDS = [...SITE_KIND_IDS, "competitor_truck", "instagram_account"] as readonly string[];
export const siteKindLabel = (id: string) => SITE_KINDS.find((k) => k.id === id)?.label ?? "Website";

/**
 * Ticket and festival sites, each with its own job ("site-<id>"). Their rules don't allow automatic reading, so the
 * scraper only searches the web for their events (concession_scraper/connectors/event_sites.py) and never opens them.
 */
export const EVENT_SITES = [
  { id: "dice", label: "DICE", url: "https://dice.fm", example: "Brooklyn warehouse party", rank: 4 },
  { id: "eventbrite", label: "Eventbrite", url: "https://www.eventbrite.com", example: "New Jersey beer festival", rank: 4 },
  { id: "ra", label: "Resident Advisor", url: "https://ra.co/events", example: "Asbury Park", rank: 4 },
  { id: "edmtrain", label: "EDMTrain", url: "https://edmtrain.com", example: "Atlantic City", rank: 25 },
  { id: "festivalnet", label: "FestivalNet", url: "https://festivalnet.com", example: "New Jersey craft fair", rank: 18 },
  { id: "partiful", label: "Partiful", url: "https://partiful.com", example: "Brooklyn day party", rank: 9 },
  { id: "allevents", label: "AllEvents", url: "https://allevents.in", example: "New Jersey night market", rank: null },
  { id: "musicfestivalwizard", label: "Music Festival Wizard", url: "https://www.musicfestivalwizard.com", example: "New Jersey", rank: 39 },
  { id: "fairsandfestivals", label: "Fairs and Festivals", url: "https://www.fairsandfestivals.net", example: "New Jersey", rank: 32 },
] as const;

/** Worth a look, but nothing reads them automatically. */
export const BY_HAND_SITES = [
  { label: "Shotgun", url: "https://shotgun.live/en/cities/new-york", what: "Club nights and raves in New York" },
  { label: "Posh", url: "https://posh.vip/explore", what: "Parties and pop-up events" },
  { label: "Tixr", url: "https://www.tixr.com", what: "Food and music festivals" },
  { label: "Bandsintown", url: "https://www.bandsintown.com", what: "Concerts and tour dates" },
  { label: "Roaming Hunger", url: "https://roaminghunger.com", what: "People booking food trucks" },
  { label: "StreetFoodFinder", url: "https://streetfoodfinder.com", what: "Where other food trucks work" },
  { label: "Craigslist", url: "https://newjersey.craigslist.org", what: "Gigs asking for food vendors" },
  { label: "Nextdoor", url: "https://nextdoor.com", what: "Block parties and neighborhood events" },
] as const;

export const CHANNELS: readonly { id: string; label: string; job: string; example: string }[] = [
  { id: "google_events", label: "Google Events", job: "google-events", example: "Orlando food truck festival" },
  { id: "facebook", label: "Facebook", job: "fb-search", example: "food vendors wanted" },
  { id: "linkedin", label: "LinkedIn", job: "li-search", example: "employee appreciation food truck" },
  { id: "tiktok", label: "TikTok", job: "tt-search", example: "vendor applications open" },
  ...EVENT_SITES.map((s) => ({ id: s.id, label: s.label, job: `site-${s.id}`, example: s.example })),
];
export const CHANNEL_IDS: readonly string[] = CHANNELS.map((c) => c.id);
export const channelLabel = (id: string) => CHANNELS.find((c) => c.id === id)?.label ?? id;

export const IG_CATEGORIES = [
  { id: "promoter", label: "Rave, EDM or other promoter" },
  { id: "festival", label: "Festival" },
  { id: "venue", label: "Venue" },
  { id: "other", label: "Food truck or other" },
] as const;

/** The tabs at the top of Lead Finder, and the jobs each one holds. */
export const PLATFORMS: readonly { id: string; label: string; sub: string; jobs: readonly string[]; channel?: string }[] = [
  { id: "instagram", label: "Instagram", sub: "Flyers and posts from the accounts you watch", jobs: ["mac-instagram"] },
  { id: "tiktok", label: "TikTok", sub: "New accounts to watch, and videos from the ones you picked", jobs: ["tt-search", "mac-tiktok"], channel: "tiktok" },
  { id: "facebook", label: "Facebook", sub: "Public events, Pages and posts asking for food vendors", jobs: ["fb-search"], channel: "facebook" },
  { id: "linkedin", label: "LinkedIn", sub: "Posts asking for food trucks, and the people who book them", jobs: ["li-search", "li-refine"], channel: "linkedin" },
  { id: "google", label: "Google", sub: "Festivals, fairs and shows from Google's event listings", jobs: ["google-events"], channel: "google_events" },
  { id: "sites", label: "Event sites", sub: "DICE, Eventbrite, Resident Advisor, EDMTrain, FestivalNet and more", jobs: [
    ...EVENT_SITES.slice(0, 5).map((s) => `site-${s.id}`), "eventeny-sweep", ...EVENT_SITES.slice(5).map((s) => `site-${s.id}`), "web-sites",
  ] },
];
export const platformOf = (channel: string) => PLATFORMS.find((p) => p.channel === channel)?.id ?? "sites";
export const RESEARCH_JOBS = ["refine-new", "li-refine"] as const;

const REFINE_SCOPES: Record<string, string> = { "refine-new": "new", "li-refine": "linkedin" };
/** Which row of the scrape checklist a finished job ticks, and the import source its leads arrive under. */
const CHECKLIST_RANK: Record<string, number[]> = {
  "eventeny-sweep": [41], "google-events": [42], "web-sites": [45, 46], "fb-search": [1], "li-search": [2], "tt-search": [8], "mac-instagram": [44], "mac-tiktok": [8],
  ...Object.fromEntries(EVENT_SITES.filter((s) => s.rank !== null).map((s) => [`site-${s.id}`, [s.rank as number]])),
};
const JOB_SOURCES: Record<string, string> = {
  "eventeny-sweep": "eventeny-sweep", "web-sites": "web-sites", "google-events": "google-events", "facebook-search": "fb-search",
  "linkedin-search": "li-search", "tiktok-discovery": "tt-search", instagram: "mac-instagram", "mediadock-tiktok": "mac-tiktok", "tiktok-competitor": "mac-tiktok",
  ...Object.fromEntries(EVENT_SITES.map((s) => [`site-${s.id}`, `site-${s.id}`])),
};
/** Plain names for leads that came in some other way than a Lead Finder run. */
const IMPORT_LABELS: Record<string, string> = {
  "facebook-inbox": "Facebook message", "facebook-lead-ads": "Facebook lead form", "concession-scraper": "Leads sent from your Mac",
  "facebook-search": "Facebook Vendor Search", "linkedin-search": "LinkedIn Event Planner Search", "tiktok-discovery": "TikTok Vendor & Event Search",
  "mediadock-tiktok": "TikTok sync from your Mac", "tiktok-competitor": "TikTok sync from your Mac",
};
/** Monthly search allowances each job draws on. It may run while any one of them has searches left. */
const JOB_METERS: Record<string, string[]> = {
  "google-events": ["serpapi_searches"],
  "fb-search": ["brave_searches", "serpapi_searches"],
  "li-search": ["brave_searches", "serpapi_searches"],
  "tt-search": ["brave_searches", "serpapi_searches"],
  "li-refine": ["brave_searches", "serpapi_searches"],
  ...Object.fromEntries(EVENT_SITES.map((s) => [`site-${s.id}`, ["brave_searches", "serpapi_searches"]])),
};
export const METERS = [
  { id: "brave_searches", label: "Web searches", cap: 900 },
  { id: "serpapi_searches", label: "Google searches", cap: 240 },
] as const;

const FINAL = ["done", "paused", "restricted", "failed"];
const ACTIVE = "('requested', 'running')";

export type Pill = { label: string; tone: "" | "go" | "ok" | "soon" | "hot" };
export function statusPill(status: string | null | undefined): Pill {
  switch (status) {
    case "requested": return { label: "Starting…", tone: "go" };
    case "running": return { label: "Running…", tone: "go" };
    case "done": return { label: "Healthy", tone: "ok" };
    case "restricted": return { label: "Needs attention", tone: "soon" };
    case "failed": return { label: "Needs attention", tone: "hot" };
    case "paused": return { label: "Paused", tone: "soon" };
    default: return { label: "Ready", tone: "" };
  }
}

// ── Reading ──────────────────────────────────────────────────────────────────

export interface Job {
  id: string; label: string; description: string; group_name: string; runner: string; enabled: number; schedule_label: string | null;
  last_run_at: string | null; last_status: string; last_summary: string | null; last_error: string | null; state: string | null; sort_order: number;
}
export interface RunDetail { target_id: string | null; name: string; status: string; note: string | null }
export interface Run {
  id: string; job_id: string; trigger_kind: string; status: string; leads_created: number; leads_updated: number; items_checked: number;
  items_skipped: number; searches_used: number; message: string | null; details: string | null; requested_at: string; finished_at: string | null;
  label: string; requested_by_name: string | null;
}
export interface Target {
  id: string; kind: string; name: string; value: string; segment: string | null; area: string | null; active: number;
  last_checked_at: string | null; last_status: string; last_note: string | null; notes: string | null; created_at: string;
}
export interface Query {
  id: string; channel: string; query_text: string; label: string | null; area: string | null; options: string | null; active: number; last_run_at: string | null;
}

export const listJobs = () => all<Job>("SELECT * FROM finder_jobs ORDER BY sort_order");
export const getJob = (id: string) => first<Job>("SELECT * FROM finder_jobs WHERE id = ?", id);
export const listTargets = (kinds: readonly string[]) =>
  all<Target>(`SELECT * FROM finder_targets WHERE kind IN (${kinds.map(() => "?").join(", ")}) ORDER BY active DESC, name COLLATE NOCASE`, ...kinds);
export const getTarget = (id: string) => first<Target>("SELECT * FROM finder_targets WHERE id = ?", id);
export const listQueries = (channel: string) =>
  all<Query>("SELECT * FROM finder_queries WHERE channel = ? ORDER BY active DESC, label IS NOT NULL, id", channel);
export const getQuery = (id: string) => first<Query>("SELECT * FROM finder_queries WHERE id = ?", id);

/** A job that never reported back (a crashed or cancelled run) stops showing as running, so its button works again. */
export async function closeStaleRuns(): Promise<void> {
  const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
  const stale = await all<{ id: string; job_id: string; requested_at: string }>(
    `SELECT id, job_id, requested_at FROM finder_runs
      WHERE (status = 'requested' AND requested_at < ?) OR (status = 'running' AND COALESCE(started_at, requested_at) < ?)`,
    ago(1), ago(5),
  );
  if (!stale.length) return;
  const now = nowIso();
  const message = "It stopped without reporting back. Run it again; if it keeps happening, ask for help.";
  await batch(stale.flatMap((r) => [
    stmt(`UPDATE finder_runs SET status = 'failed', message = ?, finished_at = ? WHERE id = ? AND status IN ${ACTIVE}`, message, now, r.id),
    stmt(`UPDATE refine_runs SET status = 'failed', message = ?, finished_at = ? WHERE id = ? AND status IN ${ACTIVE}`, message, now, r.id),
    stmt(`UPDATE finder_jobs SET last_status = 'failed', last_error = ?, updated_at = ? WHERE id = ? AND last_status IN ${ACTIVE}`, message, now, r.job_id),
  ]));
}

export interface HistoryRow {
  id: string; label: string; status: string; when: string; how: string; message: string | null; created: number; updated: number; checked: number;
  searches: number; details: RunDetail[];
}

function parseDetails(raw: string | null): RunDetail[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? (list as RunDetail[]) : [];
  } catch {
    return [];
  }
}

/** The newest runs from every source: cloud jobs, the Mac, research from before Lead Finder, and spreadsheet imports. */
export async function history(limit = 30): Promise<HistoryRow[]> {
  const [runs, imports, refines] = await Promise.all([
    all<Run>(
      `SELECT r.*, j.label, u.name AS requested_by_name FROM finder_runs r JOIN finder_jobs j ON j.id = r.job_id
         LEFT JOIN users u ON u.id = r.requested_by ORDER BY r.requested_at DESC LIMIT ?`, limit),
    all<{ id: string; source: string; received: number; created: number; updated: number; failed: number; created_at: string }>(
      "SELECT id, source, received, created, updated, failed, created_at FROM import_runs ORDER BY created_at DESC LIMIT ?", limit * 3),
    all<{ id: string; scope: string; status: string; leads_refined: number; searches_used: number; message: string | null; requested_at: string; requested_by_name: string | null }>(
      `SELECT r.id, r.scope, r.status, r.leads_refined, r.searches_used, r.message, r.requested_at, u.name AS requested_by_name FROM refine_runs r
         LEFT JOIN users u ON u.id = r.requested_by WHERE r.id NOT IN (SELECT id FROM finder_runs) ORDER BY r.requested_at DESC LIMIT ?`, limit),
  ]);
  const rows: HistoryRow[] = runs.map((r) => ({
    id: r.id, label: r.label, status: r.status, when: r.requested_at,
    how: r.trigger_kind === "schedule" ? "Scheduled" : r.trigger_kind === "mac" ? "On your Mac" : `Started by ${r.requested_by_name ?? "an owner"}`,
    message: r.message, created: r.leads_created, updated: r.leads_updated, checked: r.items_checked, searches: r.searches_used, details: parseDetails(r.details),
  }));
  for (const i of imports) {
    // A job's own leads are already counted in its run.
    const job = JOB_SOURCES[i.source];
    const inside = job && runs.some((r) => r.job_id === job && r.requested_at <= i.created_at && (!r.finished_at || i.created_at <= r.finished_at
      || Date.parse(i.created_at) - Date.parse(r.finished_at) < 3_600_000 || r.trigger_kind === "mac")) ||
      (job?.startsWith("mac-") && runs.some((r) => r.job_id === job && Math.abs(Date.parse(r.requested_at) - Date.parse(i.created_at)) < 3_600_000));
    if (inside) continue;
    const known = job ? runs.find((r) => r.job_id === job)?.label : null;
    rows.push({
      id: i.id, label: known ?? IMPORT_LABELS[i.source] ?? `Import: ${i.source}`, status: i.failed && !i.created && !i.updated ? "failed" : "done", when: i.created_at, how: "Imported",
      message: i.failed ? `${i.failed} of ${i.received} rows couldn't be read` : null, created: i.created, updated: i.updated, checked: i.received, searches: 0, details: [],
    });
  }
  for (const r of refines) {
    rows.push({
      id: r.id, label: r.scope === "linkedin" ? "Find Decision-Makers (LinkedIn)" : "Research New Leads", status: r.status, when: r.requested_at,
      how: `Started by ${r.requested_by_name ?? "an owner"}`, message: r.message, created: 0, updated: 0, checked: r.leads_refined, searches: r.searches_used, details: [],
    });
  }
  return rows.sort((a, b) => b.when.localeCompare(a.when)).slice(0, limit);
}

export interface Usage { id: string; label: string; used: number | null; cap: number }
/** This month's searches. used is null until a run has reported one: not the same as zero. */
export async function searchUsage(): Promise<Usage[]> {
  const rows = await all<{ meter: string; used: number; monthly_cap: number }>("SELECT meter, used, monthly_cap FROM usage_monthly WHERE month_key = ?", today().slice(0, 7));
  return METERS.map((m) => {
    const row = rows.find((r) => r.meter === m.id);
    return { id: m.id, label: m.label, used: row?.used ?? null, cap: row?.monthly_cap ?? m.cap };
  });
}

export async function overview() {
  await closeStaleRuns();
  const week = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [settings, jobs, usage, fresh, research, fb, li, sites, queries, tiktok] = await Promise.all([
    getSettings(), listJobs(), searchUsage(),
    first<{ week: number; unseen: number }>(
      `SELECT SUM(created_at > ?) AS week, SUM(seen_at IS NULL AND stage NOT IN ('done', 'lost')) AS unseen FROM opportunities`, week),
    first<{ fresh: number; li: number }>(
      `SELECT SUM(o.refined_at IS NULL) AS fresh, SUM(o.company_id IS NOT NULL AND c.linkedin_checked_at IS NULL) AS li
         FROM opportunities o LEFT JOIN companies c ON c.id = o.company_id WHERE o.stage NOT IN ('done', 'lost')`),
    countFoundPosts(), countLiFoundPosts(),
    first<{ n: number }>("SELECT COUNT(*) AS n FROM finder_targets WHERE active = 1 AND kind IN ('festival_site', 'wp_events', 'calendar_feed')"),
    all<{ channel: string; n: number }>("SELECT channel, COUNT(*) AS n FROM finder_queries WHERE active = 1 GROUP BY channel"),
    listWatch(),
  ]);
  const ai = aiConfigured()
    ? (await Promise.all((["fb_paste", "li_paste", "li_note", "tt_paste"] as const).map((f) => aiUsage(f)))).reduce((a, b) => ({ used: a.used + b.used, cap: a.cap + b.cap }))
    : null;
  return {
    settings, jobs, usage, ai,
    newThisWeek: fresh?.week ?? 0, unseen: fresh?.unseen ?? 0, toResearch: research?.fresh ?? 0, toLookUp: research?.li ?? 0, posts: fb + li, postsOn: { facebook: fb, linkedin: li } as Record<string, number>,
    sites: sites?.n ?? 0, queries: Object.fromEntries(queries.map((q) => [q.channel, q.n])) as Record<string, number>,
    tiktokHandles: tiktok.filter((w) => w.kind === "account" && w.active).map((w) => w.value),
    tiktokWaiting: tiktok.filter((w) => w.kind === "account" && w.active && !w.in_mediadock).length,
  };
}

/** Found posts waiting, for the badge on the menu. */
export const waitingPosts = async () => (await first<{ n: number }>(
  "SELECT (SELECT COUNT(*) FROM fb_found_posts WHERE status = 'new') + (SELECT COUNT(*) FROM li_found_posts WHERE status = 'new') AS n"))?.n ?? 0;

// ── Owner actions ────────────────────────────────────────────────────────────

/** The one pause switch, used by Lead Finder and by Settings. */
export async function setPaused(paused: boolean, userId: string): Promise<void> {
  const settings = { ...(await getSettings()), paused };
  await batch([
    stmt("INSERT INTO settings (key, value) VALUES ('app', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", JSON.stringify(settings)),
    activity({ userId, kind: "edit", subject: paused ? "Everything paused: lead finding, research and sending" : "Lead finding, research and sending turned back on" }),
  ]);
}

export async function setJobEnabled(id: string, enabled: boolean, userId: string): Promise<void> {
  const job = await getJob(id);
  if (!job || job.runner !== "github") return;
  await batch([
    stmt("UPDATE finder_jobs SET enabled = ?, updated_at = ? WHERE id = ?", enabled ? 1 : 0, nowIso(), id),
    activity({ userId, kind: "edit", subject: `Lead Finder: weekly run of ${job.label} turned ${enabled ? "on" : "off"}` }),
  ]);
}

/** Why a job may not spend searches this month, or null. */
async function capReached(jobId: string): Promise<string | null> {
  const meters = JOB_METERS[jobId];
  if (!meters) return null;
  const usage = await searchUsage();
  const left = meters.some((m) => {
    const u = usage.find((x) => x.id === m);
    return !u || u.used === null || u.used < u.cap;
  });
  return left ? null : "This month's free searches are used up. They reset on the 1st.";
}

/** Adds a run unless the same job is already going. The check and the insert are one statement, so a double tap starts one run. */
async function openRun(jobId: string, trigger: string, status: string, userId: string | null): Promise<string | null> {
  const id = newId();
  const now = nowIso();
  const result = await stmt(
    `INSERT INTO finder_runs (id, job_id, trigger_kind, requested_by, status, requested_at, started_at)
     SELECT ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM finder_runs WHERE job_id = ? AND status IN ${ACTIVE})`,
    id, jobId, trigger, userId, status, now, status === "running" ? now : null, jobId,
  ).run();
  if (!result.meta.changes) return null;
  const scope = REFINE_SCOPES[jobId];
  await batch([
    stmt("UPDATE finder_jobs SET last_status = ?, last_run_at = ?, last_error = NULL, updated_at = ? WHERE id = ?", status, now, now, jobId),
    // The research jobs also report lead by lead to /api/refine/status, under the same id.
    ...(scope ? [stmt("INSERT INTO refine_runs (id, scope, status, requested_by, requested_at) VALUES (?, ?, 'requested', ?, ?)", id, scope, userId, now)] : []),
  ]);
  return id;
}

/** Starts a cloud job on GitHub. scope "all" makes the research job read every open lead again. */
export async function startJob(jobId: string, userId: string, scope?: string): Promise<{ ok: boolean; message: string }> {
  const job = await getJob(jobId);
  if (!job || job.runner !== "github") return { ok: false, message: "That one can't be started from here." };
  if ((await getSettings()).paused) return { ok: false, message: "Everything is paused. Turn it back on first." };
  const capped = await capReached(jobId);
  if (capped) return { ok: false, message: capped };
  const token = String((env as unknown as Record<string, unknown>).GITHUB_DISPATCH_TOKEN ?? "").trim();
  const repo = String(env.REFINE_REPO ?? "").trim();
  if (!token || !repo) return { ok: false, message: "Run now isn't connected yet: the GitHub key is missing (docs/LEAD_FINDER.md)." };
  await closeStaleRuns();
  const id = await openRun(jobId, "owner", "requested", userId);
  if (!id) return { ok: false, message: `${job.label} is already running.` };
  const all_ = jobId === "refine-new" && scope === "all";
  if (all_) await run("UPDATE refine_runs SET scope = 'all' WHERE id = ?", id);

  let problem: string | null = null;
  try {
    const response = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/run-job.yml/dispatches`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "concession-crm",
      },
      body: JSON.stringify({ ref: "main", inputs: { job_id: all_ ? "refine-all" : jobId, run_id: id } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok) {
      console.error("[finder] dispatch failed", response.status, (await response.text()).slice(0, 200));
      problem = response.status === 401 || response.status === 403
        ? "GitHub didn't accept the CRM's key, so nothing started. The key may have expired."
        : "GitHub couldn't start it. Nothing was spent; try again in a few minutes.";
    }
  } catch (error) {
    console.error("[finder] dispatch failed", error);
    problem = "GitHub couldn't be reached. Nothing was spent; try again in a few minutes.";
  }
  if (problem) {
    await reportRun({ run_id: id, status: "failed", message: problem });
    return { ok: false, message: problem };
  }
  await activity({ userId, kind: "edit", subject: `Lead Finder: started ${job.label}${all_ ? " on every open lead" : ""}` }).run();
  return { ok: true, message: "Started." };
}

// ── The lists ────────────────────────────────────────────────────────────────

export interface TargetInput { kind: unknown; name?: unknown; value: unknown; segment?: unknown; area?: unknown }

/** One list entry in standard form, or the reason it can't be used. */
export function targetValue(input: TargetInput): { kind: string; name: string; value: string } | { error: string } {
  const kind = String(input.kind);
  const raw = str(input.value, 600);
  const name = str(input.name, 160);
  if (!TARGET_KIND_IDS.includes(kind)) return { error: "Pick what kind of site it is." };
  if (!raw) return { error: kind === "competitor_truck" ? "Type the truck's name." : "Paste the link or type the account first." };
  if (kind === "competitor_truck") return { kind, name: raw, value: raw.replace(/[’']/g, "").toLowerCase() };
  if (kind === "instagram_account") {
    const handle = (raw.match(/instagram\.com\/([^/?#]+)/i)?.[1] ?? raw).replace(/^@/, "").toLowerCase();
    if (!/^[a-z0-9._]{1,30}$/.test(handle) || ["p", "reel", "explore", "stories"].includes(handle)) return { error: "That isn't an Instagram account. Type it like @nyc_raves." };
    return { kind, name: `@${handle}`, value: handle };
  }
  const url = normalizeUrl(raw);
  if (!url || !/^https?:/.test(url)) return { error: "That isn't a web address. Copy it from the top of your browser." };
  const host = new URL(url).hostname.replace(/^www\./, "");
  if (/(^|\.)(facebook|instagram|tiktok|linkedin|eventeny)\.com$/.test(host)) return { error: "That site has its own tab at the top. Add it there instead." };
  const site = EVENT_SITES.find((s) => host === new URL(s.url).hostname.replace(/^www\./, ""));
  if (site) return { error: `${site.label} doesn't allow automatic reading of its pages. Add a search for it on the Event sites tab instead.` };
  return { kind, name: name ?? host, value: url.replace(/\/$/, "") };
}

export async function addTarget(input: TargetInput, userId: string): Promise<{ ok: boolean; message: string }> {
  // A competitor truck is known by its name; a link is only kept for the owners' reference.
  const truckLink = input.kind === "competitor_truck" ? normalizeUrl(input.value) : null;
  const t = targetValue(input.kind === "competitor_truck" ? { ...input, value: input.name } : input);
  if ("error" in t) return { ok: false, message: t.error };
  const dup = await first<{ name: string }>(
    SITE_KIND_IDS.includes(t.kind) ? "SELECT name FROM finder_targets WHERE value = ? AND kind IN ('festival_site', 'wp_events', 'calendar_feed')" : "SELECT name FROM finder_targets WHERE value = ? AND kind = ?",
    ...(SITE_KIND_IDS.includes(t.kind) ? [t.value] : [t.value, t.kind]));
  if (dup) return { ok: false, message: `${dup.name} is already on the list.` };
  const now = nowIso();
  const segment = SEGMENT_IDS.includes(String(input.segment)) ? String(input.segment) : "other";
  await batch([
    stmt("INSERT INTO finder_targets (id, kind, name, value, segment, area, notes, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      newId(), t.kind, t.name, t.value, segment, AREA_IDS.includes(String(input.area)) ? String(input.area) : null, truckLink, now, now),
    activity({ userId, kind: "edit", subject: `Lead Finder: added ${t.name} to what we watch` }),
  ]);
  return { ok: true, message: `${t.name} added.` };
}

export async function setTargetActive(id: string, active: boolean, userId: string): Promise<void> {
  const t = await getTarget(id);
  if (!t) return;
  await batch([
    stmt("UPDATE finder_targets SET active = ?, updated_at = ? WHERE id = ?", active ? 1 : 0, nowIso(), id),
    activity({ userId, kind: "edit", subject: `Lead Finder: ${active ? "watching" : "paused"} ${t.name}` }),
  ]);
}

export async function removeTarget(id: string, userId: string): Promise<void> {
  const t = await getTarget(id);
  if (!t) return;
  await batch([
    stmt("DELETE FROM finder_targets WHERE id = ?", id),
    activity({ userId, kind: "edit", subject: `Lead Finder: removed ${t.name} from what we watch`, body: t.value }),
  ]);
}

export async function addQuery(channel: string, phraseRaw: unknown, area: unknown, userId: string): Promise<{ ok: boolean; message: string }> {
  const phrase = str(phraseRaw, 120);
  if (!CHANNEL_IDS.includes(channel) || !phrase || phrase.length < 3) return { ok: false, message: "Type a few words to search for." };
  const areaId = AREA_IDS.includes(String(area)) ? String(area) : null;
  // The same phrase for two areas is two searches, so the area is part of what must be unique.
  const same = await first<{ id: string }>("SELECT id FROM finder_queries WHERE channel = ? AND lower(query_text) = lower(?) AND area IS ?", channel, phrase, areaId);
  if (same) return { ok: false, message: "That phrase is already on the list for that area." };
  const now = nowIso();
  await batch([
    stmt("INSERT INTO finder_queries (id, channel, query_text, area, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)", newId(), channel, phrase, areaId, now, now),
    activity({ userId, kind: "edit", subject: `Lead Finder: added ${channelLabel(channel)} search "${phrase}"${areaId ? ` (${areaLabel(areaId)})` : ""}` }),
  ]);
  return { ok: true, message: `"${phrase}" added. It's searched first next time.` };
}

export async function setQueryActive(id: string, active: boolean, userId: string): Promise<void> {
  const q = await getQuery(id);
  if (!q) return;
  await batch([
    stmt("UPDATE finder_queries SET active = ?, updated_at = ? WHERE id = ?", active ? 1 : 0, nowIso(), id),
    activity({ userId, kind: "edit", subject: `Lead Finder: ${channelLabel(q.channel)} search "${q.label ?? q.query_text}" turned ${active ? "on" : "off"}` }),
  ]);
}

/** Only phrases an owner typed can be removed; built-in ones are switched off instead. */
export async function removeQuery(id: string, userId: string): Promise<void> {
  const q = await getQuery(id);
  if (!q || q.label) return;
  await batch([
    stmt("DELETE FROM finder_queries WHERE id = ?", id),
    activity({ userId, kind: "edit", subject: `Lead Finder: removed ${channelLabel(q.channel)} search "${q.query_text}"` }),
  ]);
}

/**
 * Every button on the Lead Finder pages. Returns where to land ("#id" of the card or row just changed), a message
 * to show, or an error.
 */
export async function finderAction(form: FormData, userId: string): Promise<{ hash?: string; started?: boolean; message?: string; error?: string }> {
  const action = String(form.get("_action"));
  const id = String(form.get("id") ?? "");
  const job = String(form.get("job") ?? "");
  const on = form.get("on") === "1";
  const told = (r: { ok: boolean; message: string }) => (r.ok ? { message: r.message } : { error: r.message });
  switch (action) {
    case "pause": await setPaused(form.get("paused") === "1", userId); return {};
    case "weekly": await setJobEnabled(job, on, userId); return { hash: job };
    case "run": {
      const result = await startJob(job, userId, form.get("scope") === "all" ? "all" : undefined);
      return result.ok ? { hash: job, started: true } : { error: result.message };
    }
    case "add-target": return told(await addTarget({ kind: form.get("kind"), name: form.get("name"), value: form.get("value"), area: form.get("area"), segment: form.get("segment") }, userId));
    case "add-query": return told(await addQuery(String(form.get("channel")), form.get("phrase"), form.get("area"), userId));
    case "target": await setTargetActive(id, on, userId); return { hash: `r-${id}` };
    case "query": await setQueryActive(id, on, userId); return { hash: `r-${id}` };
    case "remove-target": await removeTarget(id, userId); return { hash: "list" };
    case "remove-query": await removeQuery(id, userId); return { hash: "list" };
    case "dismiss": await dismissPost(String(form.get("channel")), id, userId); return { hash: "posts" };
    default: return {};
  }
}

// ── The scraper's side ───────────────────────────────────────────────────────

/** Everything a job needs before it starts: whether it may run, the owners' lists, and what's left of the month's searches. */
export async function jobConfig(jobId: string) {
  const job = await getJob(jobId);
  if (!job) return null;
  const channel = CHANNELS.find((c) => c.job === jobId)?.id;
  const kinds = jobId === "web-sites" ? SITE_KIND_IDS : jobId === "mac-instagram" ? ["instagram_account"] : [];
  const [settings, usage, targets, trucks, queries] = await Promise.all([
    getSettings(), searchUsage(),
    kinds.length ? listTargets(kinds) : Promise.resolve([] as Target[]),
    listTargets(["competitor_truck"]),
    channel ? all<Query>("SELECT * FROM finder_queries WHERE channel = ? AND active = 1 ORDER BY last_run_at IS NOT NULL, last_run_at, label IS NOT NULL, id", channel) : Promise.resolve([] as Query[]),
  ]);
  const json = (raw: string | null) => { try { return JSON.parse(raw ?? "{}") as Record<string, unknown>; } catch { return {}; } };
  return {
    paused: settings.paused,
    job: { id: job.id, enabled: job.enabled === 1, state: json(job.state) },
    home: settings.home,
    capped: await capReached(jobId),
    targets: targets.filter((t) => t.active).map((t) => ({ id: t.id, kind: t.kind, name: t.name, value: t.value, segment: t.segment, area: t.area })),
    trucks: trucks.filter((t) => t.active).map((t) => t.name),
    queries: queries.map((q) => ({ id: q.id, text: q.query_text, area: q.area, built_in: q.label !== null, ...json(q.options) })),
    usage: Object.fromEntries(usage.map((u) => [u.id, { used: u.used ?? 0, cap: u.cap }])),
  };
}

type Report = Record<string, unknown>;
const count = (v: unknown) => { const n = num(v); return n !== null && n >= 0 ? Math.round(n) : null; };

/**
 * What the scraper (or the Mac) says about a run. Without a run_id a "running" report opens a scheduled run and
 * returns its id, or busy when the same job is already going; a finished report from the Mac is filed whole.
 * A repeated final report changes nothing twice: searches are added to the month once per run.
 */
export async function reportRun(body: Report): Promise<{ status: number; body: Record<string, unknown> }> {
  const status = str(body.status, 20) ?? "";
  if (status !== "running" && !FINAL.includes(status)) return { status: 400, body: { error: "status must be running, done, paused, restricted or failed" } };
  let runId = str(body.run_id, 64);
  let jobId = str(body.job_id, 40);
  if (!runId) {
    const job = jobId ? await getJob(jobId) : null;
    if (!job) return { status: 400, body: { error: "unknown job_id" } };
    await closeStaleRuns();
    const opened = await openRun(job.id, job.runner === "mac" ? "mac" : "schedule", "running", null);
    if (!opened) return { status: 200, body: { run_id: null, busy: true } };
    runId = opened;
    if (status === "running") return { status: 200, body: { run_id: runId, busy: false } };
  }
  const found = await first<{ job_id: string; counted_at: string | null; status: string }>("SELECT job_id, counted_at, status FROM finder_runs WHERE id = ?", runId);
  if (!found) return { status: 404, body: { error: "unknown run_id" } };
  jobId = found.job_id;
  if (found.counted_at) return { status: 200, body: { run_id: runId, busy: false, already: true } };

  const now = nowIso();
  const final = FINAL.includes(status);
  const message = text(body.message, 600);
  const details = (Array.isArray(body.details) ? body.details : []).slice(0, 60).map((raw) => {
    const d = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    return { target_id: str(d.target_id, 64), name: str(d.name, 200) ?? "Unnamed", status: str(d.status, 20) ?? "", note: str(d.note, 300) };
  });
  const bad = status === "failed" || status === "restricted" || status === "paused";
  const statements: D1PreparedStatement[] = [
    stmt(
      `UPDATE finder_runs SET status = ?, started_at = COALESCE(started_at, ?), finished_at = CASE WHEN ? THEN ? ELSE finished_at END,
         leads_created = COALESCE(?, leads_created), leads_updated = COALESCE(?, leads_updated), items_checked = COALESCE(?, items_checked),
         items_skipped = COALESCE(?, items_skipped), searches_used = COALESCE(?, searches_used), ai_calls_used = COALESCE(?, ai_calls_used),
         message = COALESCE(?, message), details = COALESCE(?, details), counted_at = CASE WHEN ? THEN ? ELSE counted_at END WHERE id = ?`,
      status, now, final ? 1 : 0, now, count(body.leads_created), count(body.leads_updated), count(body.items_checked), count(body.items_skipped),
      count(body.searches_used), count(body.ai_calls_used), message, details.length ? JSON.stringify(details) : null, final ? 1 : 0, now, runId,
    ),
    stmt(
      `UPDATE finder_jobs SET last_status = ?, last_run_at = ?, last_summary = CASE WHEN ? THEN ? ELSE last_summary END, last_error = ?,
         state = COALESCE(?, state), updated_at = ? WHERE id = ?`,
      status, now, final ? 1 : 0, message, bad ? message : null,
      body.state && typeof body.state === "object" ? JSON.stringify(body.state).slice(0, 4000) : null, now, jobId,
    ),
  ];
  if (final) {
    if (REFINE_SCOPES[jobId]) {
      statements.push(stmt(`UPDATE refine_runs SET status = ?, finished_at = ?, message = COALESCE(message, ?) WHERE id = ? AND status IN ${ACTIVE}`, status === "done" ? "done" : "failed", now, message, runId));
    }
    const usage = (body.usage && typeof body.usage === "object" ? body.usage : {}) as Record<string, unknown>;
    for (const meter of METERS) {
      const u = usage[meter.id] as { add?: unknown; total?: unknown } | undefined;
      const [add, total] = [count(u?.add), count(u?.total)];
      if (add === null && total === null) continue;
      // A total is the provider's own figure for the month; otherwise this run's searches are added.
      statements.push(stmt(
        `INSERT INTO usage_monthly (month_key, meter, used, monthly_cap, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(month_key, meter) DO UPDATE SET used = MAX(used + ?, ?), updated_at = excluded.updated_at`,
        today().slice(0, 7), meter.id, total ?? add, meter.cap, now, total === null ? add : 0, total ?? 0,
      ));
    }
    for (const raw of (Array.isArray(body.target_updates) ? body.target_updates : []).slice(0, 300)) {
      const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
      const s = str(t.status, 20) ?? "";
      if (!str(t.id, 64) || !["ok", "restricted", "failed"].includes(s)) continue;
      statements.push(stmt("UPDATE finder_targets SET last_status = ?, last_note = ?, last_checked_at = ?, updated_at = ? WHERE id = ?", s, str(t.note, 300), today(), now, str(t.id, 64)));
    }
    for (const id of (Array.isArray(body.queries_run) ? body.queries_run : []).slice(0, 300)) {
      if (str(id, 64)) statements.push(stmt("UPDATE finder_queries SET last_run_at = ? WHERE id = ?", now, str(id, 64)));
    }
    if (status === "done" || status === "restricted") {
      for (const rank of CHECKLIST_RANK[jobId] ?? []) statements.push(stmt("UPDATE scrape_sources SET last_scraped_at = ?, updated_at = ? WHERE rank = ?", isoDate(today()), now, rank));
    }
  }
  await batch(statements, 400);
  return { status: 200, body: { run_id: runId, busy: false } };
}

/** Takes a found post off the list without adding it. */
export async function dismissPost(channel: string, id: string, userId: string): Promise<void> {
  const [table, board] = channel === "linkedin" ? ["li_found_posts", "LinkedIn"] : ["fb_found_posts", "Facebook"];
  const post = await first<{ title: string | null; url: string }>(`SELECT title, url FROM ${table} WHERE id = ?`, id);
  if (!post) return;
  await batch([
    stmt(`UPDATE ${table} SET status = 'dismissed', updated_at = ? WHERE id = ?`, nowIso(), id),
    activity({ userId, kind: "edit", subject: `${board} board: dismissed post "${post.title ?? post.url}"` }),
  ]);
}
