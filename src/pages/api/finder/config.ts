/**
 * GET /api/finder/config?job=<id> — what a Lead Finder job asks before it starts: the pause switch, whether
 * its weekly run is on, the owners' lists, and how many searches are left this month.
 *   Authorization: Bearer <IMPORT_TOKEN>
 */
import type { APIRoute } from "astro";
import { jobConfig } from "../../../lib/finder";
import { hasImportToken } from "../../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const GET: APIRoute = async ({ request, url }) => {
  if (!(await hasImportToken(request))) return json({ error: "unauthorized" }, 401);
  const config = await jobConfig(url.searchParams.get("job") ?? "");
  return config ? json(config) : json({ error: "unknown job" }, 404);
};

export const ALL: APIRoute = () => json({ error: "GET only" }, 405);
