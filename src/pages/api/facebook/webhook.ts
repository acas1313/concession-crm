/**
 * /api/facebook/webhook — Track 4: inbound messages and lead-form submissions from the
 * business's own Facebook Page, through Meta's official webhooks. Off until the secrets
 * below are set (docs/FACEBOOK.md, "Page inbox").
 *
 *   GET  Meta's one-time check when the webhook is added. Answers only with FB_VERIFY_TOKEN.
 *   POST Events. Accepted only with a valid X-Hub-Signature-256 made with FB_APP_SECRET.
 *
 * Each message becomes (or tops up) a lead with source "facebook-inbox", and the message
 * itself is written to that lead's timeline. A new message on an existing lead puts it back
 * under Today -> New. Nothing is ever sent back to the person: replies are typed by an owner.
 *
 * Message text is data. It is stored and shown, never followed.
 */
import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";
import { batch, stmt } from "../../../lib/db";
import { importRecords } from "../../../lib/import";
import { activity } from "../../../lib/opps";
import { str, text, today } from "../../../lib/util";

const SOURCE = "facebook-inbox";
const INBOX_URL = "https://business.facebook.com/latest/inbox/all";
const plain = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
const secret = (name: string) => ((env as unknown as Record<string, string | undefined>)[name] ?? "").trim();
const graphVersion = () => secret("FB_GRAPH_VERSION") || "v23.0";

async function sameBytes(a: Uint8Array, b: Uint8Array): Promise<boolean> {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i]! ^ b[i]!;
  return diff === 0;
}

async function validSignature(body: ArrayBuffer, header: string | null): Promise<boolean> {
  const appSecret = secret("FB_APP_SECRET");
  const given = header?.match(/^sha256=([0-9a-f]{64})$/i)?.[1];
  if (appSecret.length < 16 || !given) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, body));
  const want = new Uint8Array(given.match(/../g)!.map((h) => parseInt(h, 16)));
  return sameBytes(mac, want);
}

/** A Graph API read with the Page token, or null without one. The token goes in a header, never the address. */
async function graph<T>(path: string, fields: string): Promise<T | null> {
  const token = secret("FB_PAGE_ACCESS_TOKEN");
  if (!token) return null;
  const res = await fetch(`https://graph.facebook.com/${graphVersion()}/${encodeURIComponent(path)}?fields=${fields}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    console.error("[fb-webhook] graph read failed", res.status);
    return null;
  }
  return (await res.json()) as T;
}

type Messaging = { sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number; message?: { text?: string; is_echo?: boolean; mid?: string } };
type Change = { field?: string; value?: { leadgen_id?: string; page_id?: string; form_id?: string } };

async function handleMessage(m: Messaging): Promise<void> {
  const psid = str(m.sender?.id, 64);
  const body = text(m.message?.text, 5000);
  if (!psid || !m.message || m.message.is_echo) return;
  const who = await graph<{ first_name?: string; last_name?: string }>(psid, "first_name,last_name");
  const name = str([who?.first_name, who?.last_name].filter(Boolean).join(" "), 160);
  const words = body ? body.replace(/\s+/g, " ").slice(0, 60) : "a photo or attachment";
  const record = {
    source_id: `fb-msg-${psid}`,
    source_url: INBOX_URL,
    retrieved_at: today(),
    verification: "unknown",
    // Without a name from Facebook the sender is filed under their Messenger id, a label, not a guess.
    company: { name: name ?? `Facebook Messenger contact ${psid.slice(-6)}`, segment: "private" },
    contacts: name ? [{ name }] : [],
    opportunity: { title: `Facebook message: ${words}`, notes: body ? `First Facebook message:\n${body}` : undefined },
  };
  const result = await importRecords(SOURCE, [record]);
  const oppId = result.opportunityIds[0];
  if (!oppId) return;
  await batch([
    activity({ opportunityId: oppId, kind: "email_in", subject: `Facebook message${name ? ` from ${name}` : ""}`, body: body ?? "(no text: a photo or attachment, see the Page inbox)" }),
    // A new message on a lead someone already opened puts it back under Today -> New.
    stmt("UPDATE opportunities SET seen_at = NULL, updated_at = ? WHERE id = ? AND stage NOT IN ('done', 'lost')", new Date().toISOString(), oppId),
  ]);
}

async function handleLead(c: Change): Promise<void> {
  const leadId = str(c.value?.leadgen_id, 64);
  if (c.field !== "leadgen" || !leadId) return;
  const lead = await graph<{ field_data?: { name?: string; values?: string[] }[] }>(leadId, "created_time,field_data,form_id");
  const fields = new Map((lead?.field_data ?? []).map((f) => [String(f.name ?? "").toLowerCase(), (f.values ?? []).join(", ")]));
  const pick = (...names: string[]) => names.map((n) => fields.get(n)).find((v) => v && v.trim());
  const name = str(pick("full_name", "name") ?? [pick("first_name"), pick("last_name")].filter(Boolean).join(" "), 160);
  const answers = [...fields].map(([k, v]) => `${k.replace(/_/g, " ")}: ${v}`).join("\n");
  const record = {
    source_id: `fb-lead-${leadId}`,
    source_url: INBOX_URL,
    retrieved_at: today(),
    verification: "unknown",
    company: { name: name ?? `Facebook lead form ${leadId.slice(-6)}`, segment: "private", city: pick("city"), state: pick("state") },
    contacts: [{ name, email: pick("email"), phone: pick("phone_number", "phone") }],
    opportunity: {
      title: `Facebook lead form${name ? `: ${name}` : ""}`,
      notes: lead ? `Lead form answers:\n${answers}` : "A Facebook lead form was submitted. Set FB_PAGE_ACCESS_TOKEN so the CRM can read the answers; until then, open the Page's leads center.",
    },
  };
  await importRecords(SOURCE, [record]);
}

export const GET: APIRoute = ({ url }) => {
  const want = secret("FB_VERIFY_TOKEN");
  const mode = url.searchParams.get("hub.mode");
  const token = url.searchParams.get("hub.verify_token") ?? "";
  const challenge = url.searchParams.get("hub.challenge") ?? "";
  if (want.length >= 16 && mode === "subscribe" && token === want && /^[\w-]{1,200}$/.test(challenge)) return plain(challenge, 200);
  return plain("forbidden", 403);
};

export const POST: APIRoute = async ({ request }) => {
  const raw = await request.arrayBuffer();
  if (!(await validSignature(raw, request.headers.get("x-hub-signature-256")))) return plain("bad signature", 401);
  let payload: { object?: string; entry?: { messaging?: Messaging[]; changes?: Change[] }[] };
  try {
    payload = JSON.parse(new TextDecoder().decode(raw));
  } catch {
    return plain("body must be JSON", 400);
  }
  if (payload.object !== "page") return plain("ignored", 200);
  try {
    for (const entry of (payload.entry ?? []).slice(0, 50)) {
      for (const m of (entry.messaging ?? []).slice(0, 50)) await handleMessage(m);
      for (const c of (entry.changes ?? []).slice(0, 50)) await handleLead(c);
    }
  } catch (error) {
    console.error("[fb-webhook] failed", error);
    // Meta retries on an error. Re-processing matches the same lead, so nothing is duplicated but a timeline note.
    return plain("error", 500);
  }
  return plain("ok", 200);
};

export const ALL: APIRoute = () => plain("GET or POST only", 405);
