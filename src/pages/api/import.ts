/**
 * POST /api/import — how the scraper hands records to the CRM.
 *   Authorization: Bearer <IMPORT_TOKEN>
 *   { "source": "google-maps", "records": [ ... up to 200 ... ] }
 * The record format and matching rules are in docs/IMPORT.md.
 */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { importRecords, MAX_IMPORT_RECORDS } from "../../lib/import";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** Compares without leaking where the strings differ. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const [x, y] = [new Uint8Array(ha), new Uint8Array(hb)];
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

export const POST: APIRoute = async ({ request }) => {
  const expected = (env.IMPORT_TOKEN ?? "").trim();
  const given = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  // No token configured = the door is shut, not open.
  if (expected.length < 16 || !given || !(await sameSecret(expected, given))) {
    try {
      await request.arrayBuffer();
    } catch {
      // Nothing to do.
    }
    return json({ error: "unauthorized" }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  const payload = body as { source?: unknown; records?: unknown };
  if (typeof payload?.source !== "string" || !payload.source.trim()) return json({ error: 'missing "source" (a short name for where the records came from)' }, 400);
  if (payload.source.trim().toLowerCase() === "manual") return json({ error: '"manual" is reserved for records typed into the app' }, 400);
  if (!Array.isArray(payload.records)) return json({ error: '"records" must be a list' }, 400);
  if (payload.records.length > MAX_IMPORT_RECORDS) return json({ error: `at most ${MAX_IMPORT_RECORDS} records per request; send the rest in further requests` }, 413);

  try {
    const result = await importRecords(payload.source, payload.records);
    return json({ received: result.received, created: result.created, updated: result.updated, failed: result.failed, errors: result.errors });
  } catch (error) {
    console.error("[import] failed", error);
    return json({ error: "import failed; nothing from this request was saved past the point of failure. Safe to send again." }, 500);
  }
};

export const ALL: APIRoute = () => json({ error: "POST only" }, 405);
