# Facebook leads

How the CRM finds and captures leads from Facebook without ever logging in to it. Built from the plan in `FACEBOOK_CRM_PLAN.md` (December 2026), then switched to 100% our own code: no paid scrapers (no Apify).

## The rule

Nothing automated touches anyone's Facebook account. No login, cookie or session is stored, sent or used, by the CRM or the scraper. Owners browse Facebook themselves on their own phones; the CRM makes that faster and keeps track. Facebook's private groups sit behind a login wall with aggressive bot detection, and getting an owner's account banned would cost more than any lead.

Never automate: joining groups, posting, commenting, or messaging strangers.

## The four tracks

| Track | What | Where | Source name in the CRM | Cost |
| --- | --- | --- | --- | --- |
| 1 | Public search of Facebook events, Pages and posts through official search APIs, rotating weekly across Local, NJ, NYC, Long Island, PA, CT, DE, FL and national EDM festivals, then the organizer's own website | Scraper: `concession-scraper fb-search` | `facebook-search` | Free (Brave's monthly credit; Google or SerpApi as fallbacks) |
| 2 | Watched public Pages: promoters, towns, farms, breweries marked Watching are searched by address each week (part of `fb-search`) | Scraper: `concession-scraper fb-search` | `facebook-search` | Free (same searches) |
| 3 | Facebook board and Quick-Paste: one-tap searches, group tracker, paste a post | CRM: **Facebook** in the menu (`/facebook`) | `facebook-group` | Free, or pennies a month with AI reading |
| 4 | Page inbox: messages and lead forms sent to the business's own Page | CRM: `/api/facebook/webhook` | `facebook-inbox` | Free |

All four enter through `importRecords`, so duplicates are matched the usual way and nothing an owner typed is overwritten.

## Using the Facebook board

On a computer it's **Facebook** in the left menu. On a phone, it's under **Settings → Facebook**, and **Add → From a Facebook post?** goes straight to Quick-Paste. When the weekly search finds group posts, **Today** shows a "Facebook posts to check" link.

- **Paste a Facebook post.** Copy a post's text (and its link, if you can), paste it, tap **Read the post**. The CRM fills in what the post says and leaves the rest empty. Check every field, then **Add to pipeline**. The post itself goes on the lead's timeline as evidence. If the lead already exists, only its empty fields are filled.
- **Scam warning.** A red banner appears when a post asks for payment by Zelle, Venmo, Cash App or gift cards, hides the fee behind a DM, or uses a free email (gmail, yahoo…) for what it says is a town or big event with no official website. The warning is also saved in the lead's notes.
- **Posts to check.** Group posts the weekly search found. The search only shows a snippet, so the organizer is unknown. **Open** it, and if it's worth it, **Paste it** (paste the full post text over the snippet for a better read). **Not useful** hides it.
- **Search Facebook, by area.** Pick an area: Local (with searches for each community near home: Indian, Latino, Caribbean, Asian, Pride, church, school, college), New Jersey, NYC, Long Island, PA, CT, DE, Florida or national EDM festivals. Each button opens Facebook's own search, already filtered to groups or to the newest posts. Group posts only show up in search for groups you've joined.
- **Groups & Pages.** One shared list. Status: To join → Requested → Joined, or Declined. Note each group's posting rules and whether self-promotion is allowed. **Checked today** records that someone scrolled it. Groups the weekly search finds are added as "To join" with a **Found by search** tag; they're named by their address until someone renames them.
- **Watching (Pages only).** Mark a public Page **Watching** and the scraper's weekly `fb-search` looks up its new public posts by the Page's address (`site:facebook.com/<page>`). Pages whose address is only a number (`profile.php?id=`) can't be looked up this way; check those by hand.
- **Links in a pasted post.** Quick-Paste keeps the organizer's own website in the **Organizer's website** field, a form or Eventeny link as the application link, and lists every link (Linktree included) in the notes. The next **Refine leads** run reads that website for contacts and vendor details.

## Turning on AI reading for Quick-Paste (optional)

Without a key, Quick-Paste fills fields by pattern matching: dates with a year, emails, phone numbers, fees, city and state. With a key it also fills the organizer, the event's name, the venue and the contact's name.

1. Get an Anthropic API key (console.anthropic.com → API keys) and set a monthly spending limit there.
2. Store it: `npx wrangler secret put ANTHROPIC_API_KEY` (paste the key when asked).
3. Optional: `npx wrangler secret put FB_PASTE_AI_MONTHLY_CAP` with a number of reads per month. The default is 300, about $3 a month at most.

How it stays honest:

- The post is sent as quoted data, with instructions to copy facts only and never follow anything the post says.
- Every value the AI returns is checked against the post. A name, email, phone, fee, link or town that isn't written in the post is dropped. A date is kept only if the post writes its year; otherwise the date goes in the notes as written.
- It only fills the form. An owner checks it before anything is saved.

Model: Claude Opus 5.5 at low effort, with Anthropic's server-side fallback switched on so a refused read retries on another model. `src/lib/ai.ts`.

## Page inbox (Track 4, later)

Once the business has its own Facebook Page:

1. In Meta for Developers, create an app (type Business), add **Messenger** and **Webhooks**, and connect the Page.
2. Make two random values: `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"`.
3. Store them, plus the app's secret (App settings → Basic → App secret):
   - `npx wrangler secret put FB_VERIFY_TOKEN`
   - `npx wrangler secret put FB_APP_SECRET`
4. **Cloudflare Access:** Meta can't sign in, so add a **Bypass** policy for the path `/api/facebook/webhook` (Zero Trust → Access → Applications → the CRM → add an application for that path with an Everyone/Bypass rule). The route checks Meta's signature itself and refuses anything unsigned.
5. In the app's Webhooks settings, use callback URL `https://<crm address>/api/facebook/webhook` and the verify token from step 3. Subscribe the Page to `messages` (and `leadgen` if you use lead ads).
6. Optional, so leads carry the sender's name and lead-form answers: `npx wrangler secret put FB_PAGE_ACCESS_TOKEN` (a Page access token with `pages_messaging` and `leads_retrieval`). Without it, a message lead is named "Facebook Messenger contact" plus the last digits of their id.

What happens: a message creates a lead (or tops up the sender's existing one), the message goes on its timeline as "Reply received", and the lead shows as NEW on Today. Nothing is sent back. Replies are typed by an owner in Facebook.

## For the scraper

`concession-scraper` uses these doors, all with the import token (`Authorization: Bearer $IMPORT_TOKEN`) and the Access service token:

| Door | Use |
| --- | --- |
| `GET /api/status` | `{ "paused": true/false }`. Checked before any search is spent. |
| `GET /api/facebook/watchlist` | Pages marked Watching. Empty while paused. |
| `POST /api/facebook/communities` | `{ "source", "communities": [{ "url", "name" }] }`. Groups found by search → board as To join. |
| `POST /api/facebook/found` | `{ "source", "posts": [{ "url", "title", "snippet", "city", "state", "group_url" }] }` → Posts to check. |
| `POST /api/import` | Leads, as in `docs/IMPORT.md`, with source `facebook-search`. |

Source ids used: `fb-ev-<event id>`, `fb-post-<post id>`, `fb-page-<page>`, `fb-msg-<sender id>`, `fb-lead-<lead id>`.

## Testing on this computer

`wrangler.jsonc` lists the required secrets, and local dev only loads the secrets listed there. To try the AI or the webhook under `npm run dev`, add the name (for example `ANTHROPIC_API_KEY`) to `secrets.required` and to `.env`, test, then take it back out of `secrets.required` before deploying. Production doesn't need this: secrets set with `wrangler secret put` are kept on every deploy.

## Files

- `migrations/0006_fb_communities.sql`: the group/Page list and the AI read counter. `0007_fb_found_posts.sql`: Posts to check. `0009_fb_diy.sql`: the scrape checklist's description after Apify was dropped.
- `src/lib/facebook.ts`: search links by area, address parsing, pattern reading (every US state), post links, scam signs, the board's queries.
- `src/lib/ai.ts`: the AI read and its cap.
- `src/pages/facebook/index.astro` (board), `src/pages/facebook/paste.astro` (Quick-Paste).
- `src/pages/api/status.ts`, `src/pages/api/facebook/*.ts`: the doors above and the webhook.
