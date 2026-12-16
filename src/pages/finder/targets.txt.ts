/** GET /finder/targets.txt — the watched Instagram accounts, as the file the Mac's weekly job reads. Signed-in owners only. */
import type { APIRoute } from "astro";
import { listTargets } from "../../lib/finder";

export const GET: APIRoute = async () => {
  const accounts = (await listTargets(["instagram_account"])).filter((t) => t.active);
  const body = ["# Instagram accounts for the weekly scrape. One per line. Also save each one as a creator in MediaDock.", ...accounts.map((t) => t.value)].join("\n");
  return new Response(`${body}\n`, { headers: { "Content-Type": "text/plain; charset=utf-8", "Content-Disposition": 'attachment; filename="targets.txt"' } });
};
