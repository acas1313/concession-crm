import { defineMiddleware } from "astro:middleware";
import { env } from "cloudflare:workers";
import { accessConfigFrom, devEmail, emailFromAccess } from "./lib/access";
import { ensureUser } from "./lib/users";

const HEADERS: Record<string, string> = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "same-origin",
};

function withHeaders(response: Response): Response {
  try {
    for (const [name, value] of Object.entries(HEADERS)) response.headers.set(name, value);
    return response;
  } catch {
    const copy = new Response(response.body, response);
    for (const [name, value] of Object.entries(HEADERS)) copy.headers.set(name, value);
    return copy;
  }
}

/** The local dev proxy breaks its next request if a POST is answered unread. */
async function discardBody(request: Request): Promise<void> {
  if (!request.body) return;
  try {
    const length = Number(request.headers.get("content-length") ?? "0");
    if (length > 0 && length <= 1_000_000) await request.arrayBuffer();
    else await request.body.cancel();
  } catch {
    // The response goes out either way.
  }
}

export const onRequest = defineMiddleware(async (context, next) => {
  // The scraper's door: no browser sign-in, its own token, checked in the route.
  if (context.url.pathname === "/api/import") return withHeaders(await next());

  const email =
    (import.meta.env.DEV ? devEmail(context.url, __DEV_USER_EMAIL__) : null) ??
    (await emailFromAccess(context.request, accessConfigFrom(env)));
  if (!email) {
    await discardBody(context.request);
    return withHeaders(
      new Response("Sign-in required. Open this app through its Cloudflare Access address.", {
        status: 403,
        headers: { "Content-Type": "text/plain; charset=utf-8" },
      }),
    );
  }
  context.locals.user = await ensureUser(email);
  return withHeaders(await next());
});
