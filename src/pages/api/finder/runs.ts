/**
 * POST /api/finder/runs — a Lead Finder job, or the Mac, says how a run is going (docs/LEAD_FINDER.md).
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "job_id": "web-sites", "run_id": "...", "status": "running|done|paused|restricted|failed", "leads_created": N, "leads_updated": N,
 *     "items_checked": N, "items_skipped": N, "searches_used": N, "message": "...", "usage": { "brave_searches": { "add": N } },
 *     "target_updates": [ { "id", "status", "note" } ], "queries_run": [ "id" ], "details": [ { "target_id", "name", "status", "note" } ], "state": {} }
 */
import type { APIRoute } from "astro";
import { reportRun } from "../../../lib/finder";
import { hasImportToken } from "../../../lib/token";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    await request.arrayBuffer().catch(() => undefined);
    return json({ error: "unauthorized" }, 401);
  }
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "body must be an object" }, 400);
  try {
    const answer = await reportRun(body as Record<string, unknown>);
    return json(answer.body, answer.status);
  } catch (error) {
    console.error("[finder] report failed", error);
    return json({ error: "could not save; safe to send again" }, 500);
  }
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
