/**
 * POST /api/refine/apply — the scraper reports what it found about leads.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "run_id": "...", "results": [ { "opportunity_id": "...", "company": {...}, "event": {...},
 *     "opportunity": {...}, "contacts": [...], "findings": "...", "sources": [...], "ratings": {...}, "score_note": "..." } ] }
 * Fills blanks only; see src/lib/refine.ts.
 */
import type { APIRoute } from "astro";
import { applyRefinements, REFINE_BATCH } from "../../../lib/refine";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";
import { str } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    await request.arrayBuffer().catch(() => undefined);
    return json({ error: "unauthorized" }, 401);
  }
  let body: { run_id?: unknown; results?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if ((await getSettings()).paused) return json({ error: "paused", paused: true }, 409);
  if (!Array.isArray(body.results)) return json({ error: '"results" must be a list' }, 400);
  if (body.results.length > REFINE_BATCH) return json({ error: `at most ${REFINE_BATCH} results per request` }, 413);
  try {
    return json(await applyRefinements(str(body.run_id, 64), body.results));
  } catch (error) {
    console.error("[refine] apply failed", error);
    return json({ error: "could not save; safe to send again" }, 500);
  }
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
