/**
 * POST /api/refine/status — the scraper reports a run's progress.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "run_id": "...", "status": "running|done|failed", "leads_total": N, "searches_used": N, "message": "..." }
 */
import type { APIRoute } from "astro";
import { updateRun } from "../../../lib/refine";
import { hasImportToken } from "../../../lib/token";
import { num, str } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    await request.arrayBuffer().catch(() => undefined);
    return json({ error: "unauthorized" }, 401);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  const id = str(body.run_id, 64);
  if (!id) return json({ error: "needs run_id" }, 400);
  await updateRun(id, { status: str(body.status, 20), leads_total: num(body.leads_total), searches_used: num(body.searches_used), message: str(body.message, 500) });
  return json({ ok: true });
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
