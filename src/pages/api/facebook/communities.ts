/**
 * POST /api/facebook/communities — groups and Pages the scraper's public search found.
 * They land on the Facebook board as "To join" for an owner to look at. Already-listed
 * addresses are left alone.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "source": "facebook-search", "communities": [ { "url": "...", "name": "..." } ] }
 */
import type { APIRoute } from "astro";
import { addCommunities } from "../../../lib/facebook";
import { hasImportToken } from "../../../lib/token";
import { str } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    try {
      await request.arrayBuffer();
    } catch {
      // Nothing to do.
    }
    return json({ error: "unauthorized" }, 401);
  }
  let body: { source?: unknown; communities?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (!Array.isArray(body.communities)) return json({ error: '"communities" must be a list' }, 400);
  if (body.communities.length > 200) return json({ error: "at most 200 per request" }, 413);
  const source = (str(body.source, 60) ?? "scraper").toLowerCase();
  if (source === "manual") return json({ error: '"manual" is reserved for the app' }, 400);
  const items = body.communities.filter((c): c is Record<string, unknown> => Boolean(c) && typeof c === "object") as { url: unknown; name?: unknown }[];
  return json(await addCommunities(items, source, null));
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
