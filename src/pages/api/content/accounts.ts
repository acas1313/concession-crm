/**
 * GET /api/content/accounts — the accounts Content Studio studies, for the scraper's content-sync.
 *   Authorization: Bearer <IMPORT_TOKEN>
 * Active accounts only. also_track_for_leads says the account also feeds the lead pipeline.
 * Empty while the pause switch is on.
 *
 * POST: accounts the scraper's content-discover found. They wait under "Suggested" on the Accounts tab.
 *   { "source": "content-discover", "accounts": [ { "platform": "tiktok", "handle": "njburgertruck", "category": "competitor_new_american", "notes": "…" } ] }
 */
import type { APIRoute } from "astro";
import { suggestAccounts } from "../../../lib/content";
import { all } from "../../../lib/db";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";
import { str } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  if ((await getSettings()).paused) return json({ paused: true, accounts: [] });
  const rows = await all<{ platform: string; handle: string; category: string; is_own_brand: number; also_track_for_leads: number; in_mediadock: number; follower_count: number | null; last_synced_at: string | null }>(
    `SELECT platform, handle, category, is_own_brand, also_track_for_leads, in_mediadock, follower_count, last_synced_at
     FROM content_accounts WHERE active = 1 AND track_for_content = 1 ORDER BY platform, handle`,
  );
  return json({
    paused: false,
    accounts: rows.map((r) => ({
      platform: r.platform,
      handle: r.handle,
      category: r.category,
      own_brand: r.is_own_brand === 1,
      also_track_for_leads: r.also_track_for_leads === 1,
      in_mediadock: r.in_mediadock === 1,
      follower_count: r.follower_count,
      last_synced_at: r.last_synced_at,
    })),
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
  const source = (str(body.source, 60) ?? "content-discover").toLowerCase();
  if (source === "manual") return json({ error: '"manual" is reserved for the app' }, 400);
  if ((await getSettings()).paused) return json({ paused: true, added: 0, known: 0, invalid: 0 });
  return json(await suggestAccounts(body.accounts.filter((a): a is Record<string, unknown> => Boolean(a) && typeof a === "object"), source));
};

export const ALL: APIRoute = () => json({ error: "GET or POST only" }, 405);
