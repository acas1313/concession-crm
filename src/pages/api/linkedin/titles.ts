/**
 * GET /api/linkedin/titles — who to look for on LinkedIn per kind of lead, the cross-market vendor
 * titles, the authority rules, the target places and the home base (for Local searches). The scraper reads this so its searches use the
 * same list as the CRM's one-tap buttons (src/lib/linkedin-titles.json).
 *   Authorization: Bearer <IMPORT_TOKEN>
 */
import type { APIRoute } from "astro";
import { LINKEDIN_TITLES } from "../../../lib/linkedin";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  const settings = await getSettings();
  // home: the CRM's home base, for the scraper's Local searches.
  return json({ paused: settings.paused, home: { label: settings.home.label }, ...LINKEDIN_TITLES });
};

export const ALL: APIRoute = () => json({ error: "GET only" }, 405);
