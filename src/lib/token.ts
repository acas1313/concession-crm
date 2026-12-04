/** The import password check, shared by every endpoint the scraper calls. */
import { env } from "cloudflare:workers";

/** Compares without leaking where the strings differ. */
async function sameSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(a)), crypto.subtle.digest("SHA-256", enc.encode(b))]);
  const [x, y] = [new Uint8Array(ha), new Uint8Array(hb)];
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

/** True when the request carries the import password. No password configured = the door is shut, not open. */
export async function hasImportToken(request: Request): Promise<boolean> {
  const expected = (env.IMPORT_TOKEN ?? "").trim();
  const given = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  return expected.length >= 16 && given.length > 0 && (await sameSecret(expected, given));
}
