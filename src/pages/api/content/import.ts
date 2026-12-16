/**
 * POST /api/content/import — how the scraper's content-sync hands MediaDock posts to Content Studio.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "source": "mediadock-tiktok", "account_updates": [ { "platform", "handle", "follower_count", "display_name" } ],
 *     "posts": [ ... up to 200 ... ] }
 * The post format is in docs/CONTENT_STUDIO.md. Counts refresh; every other field only fills a blank;
 * starred, owner notes and owner edits are never touched. Refused while the pause switch is on.
 */
import type { APIRoute } from "astro";
import { importContent, MAX_CONTENT_IMPORT } from "../../../lib/content";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";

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
  let body: { source?: unknown; account_updates?: unknown; posts?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (typeof body.source !== "string" || !body.source.trim()) return json({ error: 'missing "source" (e.g. "mediadock-tiktok")' }, 400);
  const source = body.source.trim().toLowerCase().slice(0, 60);
  if (source === "manual" || source === "quick-paste") return json({ error: `"${source}" is reserved for the app` }, 400);
  const posts = body.posts ?? [];
  const updates = body.account_updates ?? [];
  if (!Array.isArray(posts) || !Array.isArray(updates)) return json({ error: '"posts" and "account_updates" must be lists' }, 400);
  if (posts.length > MAX_CONTENT_IMPORT || updates.length > MAX_CONTENT_IMPORT) return json({ error: `at most ${MAX_CONTENT_IMPORT} posts and ${MAX_CONTENT_IMPORT} account updates per request` }, 413);
  if ((await getSettings()).paused) return json({ paused: true, error: "the pause switch is on; nothing was saved" }, 409);
  const isObj = (x: unknown): x is Record<string, unknown> => Boolean(x) && typeof x === "object" && !Array.isArray(x);
  try {
    const r = await importContent(source, updates.filter(isObj), posts.filter(isObj), null);
    return json({ received: r.received, created: r.created, updated: r.updated, failed: r.failed + (posts.length - posts.filter(isObj).length), errors: r.errors });
  } catch (error) {
    console.error("[content import] failed", error);
    return json({ error: "import failed part-way; safe to send again (posts are matched by link and id)" }, 500);
  }
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
