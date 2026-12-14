/**
 * POST /api/linkedin/found — public LinkedIn posts the scraper's weekly search found. Listed under
 * "Posts to check" on the LinkedIn board. An address already listed is left alone.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "source": "linkedin-search", "posts": [ { "url", "title", "snippet", "author", "city", "state", "start_date", "query" } ] }
 */
import type { APIRoute } from "astro";
import { batch, stmt } from "../../../lib/db";
import { classifyLiUrl } from "../../../lib/linkedin";
import { getSettings } from "../../../lib/settings";
import { hasImportToken } from "../../../lib/token";
import { isoDate, newId, normalizeState, nowIso, str, text } from "../../../lib/util";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!(await hasImportToken(request))) {
    await request.arrayBuffer().catch(() => undefined);
    return json({ error: "unauthorized" }, 401);
  }
  let body: { source?: unknown; posts?: unknown };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  if ((await getSettings()).paused) return json({ error: "paused", paused: true }, 409);
  if (!Array.isArray(body.posts)) return json({ error: '"posts" must be a list' }, 400);
  if (body.posts.length > 200) return json({ error: "at most 200 per request" }, 413);
  const source = (str(body.source, 60) ?? "scraper").toLowerCase();
  const now = nowIso();
  const statements: D1PreparedStatement[] = [];
  let invalid = 0;
  for (const raw of body.posts) {
    const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const where = classifyLiUrl(p.url);
    if (where.kind !== "post" || !where.url) {
      invalid += 1;
      continue;
    }
    statements.push(
      stmt(
        `INSERT OR IGNORE INTO li_found_posts (id, url, title, snippet, author, city, state, start_date, query, source, found_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        newId(), where.url, str(p.title, 300), text(p.snippet, 2000), str(p.author, 160), str(p.city, 120), normalizeState(p.state),
        isoDate(p.start_date), str(p.query, 500), source, now, now,
      ),
    );
  }
  await batch(statements);
  const added = (await stmt("SELECT COUNT(*) AS n FROM li_found_posts WHERE found_at = ?", now).first<{ n: number }>())?.n ?? 0;
  return json({ added, known: statements.length - added, invalid });
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
