/**
 * Sign-in. Every page requires a valid Cloudflare Access token issued for THIS
 * application. It fails closed: missing or malformed config, no token, a bad
 * signature, the wrong audience or issuer, an expired token or a token without
 * an email all mean "denied". The only other way in is the local dev stand-in
 * below, which builds do not contain.
 */
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

export interface AccessConfig {
  /** "<team>.cloudflareaccess.com" */
  teamDomain: string;
  audiences: string[];
}

export function accessConfigFrom(env: { CF_ACCESS_TEAM_DOMAIN?: string; CF_ACCESS_AUD?: string }): AccessConfig | null {
  const teamDomain = (env.CF_ACCESS_TEAM_DOMAIN ?? "")
    .trim()
    .toLowerCase()
    .replace(/^https:\/\//, "")
    .replace(/\/+$/, "");
  // Only a real Access team domain may supply signing keys.
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.cloudflareaccess\.com$/.test(teamDomain)) return null;
  const audiences = (env.CF_ACCESS_AUD ?? "")
    .split(",")
    .map((aud) => aud.trim())
    .filter(Boolean);
  if (audiences.length === 0) return null;
  return { teamDomain, audiences };
}

function accessTokenFrom(request: Request): string | null {
  const header = request.headers.get("cf-access-jwt-assertion")?.trim();
  if (header) return header;
  const cookie = request.headers.get("cookie")?.match(/(?:^|;\s*)CF_Authorization=([^;]+)/)?.[1];
  if (!cookie) return null;
  try {
    return decodeURIComponent(cookie);
  } catch {
    return null;
  }
}

const keySets = new Map<string, JWTVerifyGetKey>();

function accessKeys(teamDomain: string): JWTVerifyGetKey {
  let keys = keySets.get(teamDomain);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    keySets.set(teamDomain, keys);
  }
  return keys;
}

/** The verified email of whoever made this request, or null. */
export async function emailFromAccess(request: Request, config: AccessConfig | null): Promise<string | null> {
  if (!config) return null;
  const token = accessTokenFrom(request);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, accessKeys(config.teamDomain), {
      issuer: `https://${config.teamDomain}`,
      audience: config.audiences,
      algorithms: ["RS256"],
      clockTolerance: 5,
    });
    if (typeof payload.email !== "string" || !payload.email.includes("@")) return null;
    return payload.email.toLowerCase();
  } catch {
    return null;
  }
}

let announced = false;

/** Local dev stand-in: localhost only, and only when DEV_USER_EMAIL is set in .env. */
export function devEmail(url: URL, configured: string): string | null {
  const email = configured.trim().toLowerCase();
  if (!email.includes("@")) return null;
  if (!["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return null;
  if (!announced) {
    announced = true;
    console.warn(`[sign-in] local dev stand-in active for ${email} (DEV_USER_EMAIL in .env)`);
  }
  return email;
}
