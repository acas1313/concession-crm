/**
 * /api/tiktok/watchlist — the TikTok watch list, for the scraper.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *
 * GET: the active accounts, hashtags and search phrases. tt-collect reads only these accounts'
 * MediaDock folders; tt-search skips accounts already listed. Empty while the pause switch is on.
 *
 * POST: accounts the scraper's tt-search found. They land on the TikTok board as "not in MediaDock
 * yet" for an owner to look at. Already-listed accounts are left alone.
 *   { "source": "tiktok-search", "accounts": [ { "handle": "njrave", "role": "promoter", "segment": "promoter", "state": "NJ", "notes": "…" } ] }
 */
import type { APIRoute } from "astro";
import { all } from "../../../lib/db";
import { getSettings } from "../../../lib/settings";
import { addWatch } from "../../../lib/tiktok";
import { hasImportToken } from "../../../lib/token";
import { str } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  if ((await getSettings()).paused) return json({ paused: true, accounts: [], hashtags: [], keywords: [] });
  const rows = await all<{ kind: string; value: string; url: string | null; role: string; segment: string | null; territory: string | null; state: string | null; in_mediadock: number }>(
    "SELECT kind, value, url, role, segment, territory, state, in_mediadock FROM tiktok_watchlist WHERE active = 1 ORDER BY value",
  );
  const lean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== "" && v !== "other"));
  return json({
    paused: false,
    accounts: rows.filter((r) => r.kind === "account").map((r) => lean({ handle: r.value, url: r.url, role: r.role, segment: r.segment, territory: r.territory, state: r.state, in_mediadock: r.in_mediadock === 1 })),
    hashtags: rows.filter((r) => r.kind === "hashtag").map((r) => lean({ tag: r.value, role: r.role, segment: r.segment, state: r.state })),
    keywords: rows.filter((r) => r.kind === "keyword").map((r) => lean({ phrase: r.value, role: r.role, segment: r.segment, state: r.state })),
  });
};

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    try {
      await request.arrayBuffer();
    } catch {
      // Nothing to do.
    }
    return json({ error: "unauthorized" }, 401);
  }
  let body: { source?: unknown; accounts?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (!Array.isArray(body.accounts)) return json({ error: '"accounts" must be a list' }, 400);
  if (body.accounts.length > 200) return json({ error: "at most 200 per request" }, 413);
  const source = (str(body.source, 60) ?? "scraper").toLowerCase();
  if (source === "manual") return json({ error: '"manual" is reserved for the app' }, 400);
  if ((await getSettings()).paused) return json({ paused: true, added: 0, known: 0, invalid: 0 });
  const items = body.accounts
    .filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === "object")
    .map((a) => ({ kind: "account", value: a.handle ?? a.url, role: a.role, segment: a.segment, state: a.state, notes: a.notes }));
  return json(await addWatch(items, source, null));
};

export const ALL: APIRoute = () => json({ error: "GET or POST only" }, 405);
