/**
 * GET /api/refine/queue?scope=new|all|linkedin&limit=N — leads for the scraper to research.
 * "linkedin": leads whose company hasn't been looked up on LinkedIn yet (li-refine).
 *   Authorization: Bearer <IMPORT_TOKEN>
 * Returns nothing while the pause switch is on.
 */
import type { APIRoute } from "astro";
import { refineQueue } from "../../../lib/refine";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request, url }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  if ((await getSettings()).paused) return json({ paused: true, leads: [] });
  const asked = url.searchParams.get("scope");
  const scope = asked === "all" || asked === "linkedin" ? asked : "new";
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 500, 1), 1000);
  return json({ paused: false, scope, leads: await refineQueue(scope, limit) });
};

export const ALL: APIRoute = () => json({ error: "GET only" }, 405);
