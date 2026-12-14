/**
 * POST /api/facebook/found — group posts the scraper's public search found. Listed under
 * "Posts to check" on the Facebook board. An address already listed is left alone.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "source": "facebook-search", "posts": [ { "url", "title", "snippet", "city", "state", "group_url", "query" } ] }
 */
import type { APIRoute } from "astro";
import { batch, stmt } from "../../../lib/db";
import { classifyFbUrl } from "../../../lib/facebook";
import { hasImportToken } from "../../../lib/token";
import { isoDate, newId, normalizeState, nowIso, str, text } from "../../../lib/util";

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
  let body: { source?: unknown; posts?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if (!Array.isArray(body.posts)) return json({ error: '"posts" must be a list' }, 400);
  if (body.posts.length > 200) return json({ error: "at most 200 per request" }, 413);
  const source = (str(body.source, 60) ?? "scraper").toLowerCase();
  const now = nowIso();
  const statements: D1PreparedStatement[] = [];
  let invalid = 0;
  for (const raw of body.posts) {
    const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const url = str(p.url, 500);
    if (!url || classifyFbUrl(url).kind === "other") {
      invalid += 1;
      continue;
    }
    const group = str(p.group_url, 500);
    statements.push(
      stmt(
        `INSERT OR IGNORE INTO fb_found_posts (id, url, title, snippet, city, state, start_date, group_url, query, source, found_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(), url, str(p.title, 300), text(p.snippet, 2000), str(p.city, 120), normalizeState(p.state), isoDate(p.start_date),
        group && classifyFbUrl(group).kind === "group" ? group : null, str(p.query, 500), source, now, now,
      ),
    );
  }
  await batch(statements);
  const added = (await stmt("SELECT COUNT(*) AS n FROM fb_found_posts WHERE found_at = ?", now).first<{ n: number }>())?.n ?? 0;
  return json({ added, known: statements.length - added, invalid });
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
