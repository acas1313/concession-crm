/**
 * GET /api/facebook/watchlist — the public Facebook Pages owners marked "Watching" on the
 * Facebook board, for the scraper's fb-search job (it searches each Page's address through web-search
 * APIs; nothing opens Facebook). Empty while the pause switch is on.
 *   Authorization: Bearer <IMPORT_TOKEN>
 */
import type { APIRoute } from "astro";
import { all } from "../../../lib/db";
import { segmentForCategory } from "../../../lib/facebook";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  if ((await getSettings()).paused) return json({ paused: true, pages: [] });
  const rows = await all<{ name: string; url: string; category: string }>(
    "SELECT name, url, category FROM fb_communities WHERE kind = 'page' AND membership_status = 'watching' ORDER BY name",
  );
  return json({
    paused: false,
    pages: rows.map((r) => {
      const segment = segmentForCategory(r.category);
      return segment ? { name: r.name, url: r.url, segment } : { name: r.name, url: r.url };
    }),
  });
};

export const ALL: APIRoute = () => json({ error: "GET only" }, 405);
