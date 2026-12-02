/** POST /api/opportunities/:id { "stage": "contacted" } — the pipeline board's drag and drop. Signed-in owners only (middleware). */
import type { APIRoute } from "astro";
import { STAGE_IDS } from "../../../lib/constants";
import { setStage } from "../../../lib/opps";

const json = (body: unknown, status = 200) => Response.json(body, { status });

export const POST: APIRoute = async ({ request, params, locals, url }) => {
  // Same-site requests only: a JSON POST from another site must not move leads.
  const origin = request.headers.get("origin");
  if (!origin || new URL(origin).host !== url.host) return json({ error: "forbidden" }, 403);
  let body: { stage?: unknown };
  try {
    body = (await request.json()) as { stage?: unknown };
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (typeof body.stage !== "string" || !STAGE_IDS.includes(body.stage)) return json({ error: "unknown stage" }, 400);
  await setStage(params.id ?? "", body.stage, locals.user);
  return json({ ok: true });
};
