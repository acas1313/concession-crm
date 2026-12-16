/**
 * GET /content/accounts/targets.txt — the active Instagram accounts Content Studio studies, one profile
 * link per line, for MediaDock's Batch links or the scraper's data/instagram/content_targets.txt.
 * Signed-in owners only (not a machine door).
 */
import type { APIRoute } from "astro";
import { all } from "../../../lib/db";

export const GET: APIRoute = async () => {
  const rows = await all<{ handle: string }>("SELECT handle FROM content_accounts WHERE platform = 'instagram' AND active = 1 ORDER BY handle");
  const body = `# Content Studio Instagram accounts (${rows.length}). One per line.\n${rows.map((r) => `https://www.instagram.com/${r.handle}/`).join("\n")}\n`;
  return new Response(body, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": 'attachment; filename="content_targets.txt"' },
  });
};
