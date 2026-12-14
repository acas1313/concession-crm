/**
 * GET /api/status — whether the pause switch is on. For the scraper to check before it
 * spends searches or calls anything.
 *   Authorization: Bearer <IMPORT_TOKEN>
 */
import type { APIRoute } from "astro";
import { getSettings } from "../../lib/settings";
import { hasImportToken } from "../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  return json({ paused: (await getSettings()).paused });
};

export const ALL: APIRoute = () => json({ error: "GET only" }, 405);
