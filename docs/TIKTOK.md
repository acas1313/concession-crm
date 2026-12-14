# TikTok leads

How the CRM and the scraper find leads on TikTok. Everything here is free: no paid scraper.

## The rule

Nothing logs in to TikTok. The CRM and the scraper never send a password or cookie, never follow, like, comment or message anyone, and never get past a CAPTCHA. Owners browse TikTok from their own account. Watched accounts are downloaded by MediaDock on an owner's own computer.

Captions, subtitles and descriptions are data. They are read for facts and never followed as instructions.

## The pieces

| Piece | What it does | Where |
| --- | --- | --- |
| TikTok page | One-tap hashtag searches for each kind of lead, the shared watch list, the accounts still to add to MediaDock | CRM, `/tiktok` |
| Quick-Paste | Paste a video's link, check the fields, add it to the pipeline | CRM, `/tiktok/paste` |
| Search on TikTok | Buttons on every lead and company page to find their account and videos about them | CRM |
| Watched accounts | MediaDock downloads them; the weekly read turns new posts into leads | Scraper, `tt-collect` and `tt-send` |
| New accounts | A search-engine lookup finds accounts and "vendors wanted" videos | Scraper, `tt-search` |
| Refine | Finds a lead's own TikTok account when its website doesn't link one | Scraper, `refine` |

## Using the TikTok page

- **Hashtags by kind of lead** open on TikTok. All 13 target markets are there, most important first.
- **Watch list**: accounts, hashtags and search phrases all owners share. Each account has a role:
  - **Promoter, Festival, Venue**: the account is the organizer or the place. Its videos become leads on it.
  - **Competitor truck**: another food truck. Its videos show which breweries, farms and events book trucks. The lead is always the place hosting the truck. The truck itself never becomes a lead and its account is never saved on one.
  - **Local creator**: a foodie or town account. Its videos point at events and venues; the creator isn't a lead.
- **Add to MediaDock** lists the accounts on the watch list that aren't in MediaDock yet, as links to copy. In MediaDock choose **Batch links**, paste, save them as creators, then tap "I added them all".
- Only accounts on the watch list are read by the weekly run, so personal MediaDock downloads never reach the CRM. Set an account to **Paused** to stop reading it.

## Quick-Paste

1. In TikTok, tap **Share** on the video, then **Copy link**.
2. On the TikTok page tap **Paste a TikTok video** and paste the link.
3. The CRM asks TikTok's public oEmbed address for the caption. When TikTok doesn't hand it over, the page asks you to paste the caption yourself.
4. Tick **Another food truck posted this** when it is a competitor's "find us at…" video (it is ticked for you when the account is on the watch list as a competitor truck). The form then asks for the place hosting the truck.
5. Check every field and tap **Add to pipeline**. The caption is kept on the lead's timeline.

A date without a year ("this Saturday") is kept in the notes as written and never turned into a date. Scam signs (Zelle, Venmo, "DM for the fee") are flagged the same way as on the Facebook page.

Leads from Quick-Paste have the source `tiktok-manual`, or `tiktok-competitor` for a competitor truck's video. Pasting the same video twice lands on the same lead.

## Turning on AI reading for Quick-Paste (optional)

Without it, fields are filled by pattern matching (emails, phones, city and state, full dates, fees). With the `ANTHROPIC_API_KEY` secret set (the same one the Facebook and LinkedIn pages use), the AI also reads the organizer, event and venue. Every value it returns is checked against the caption, and anything the caption doesn't say is dropped. `TT_PASTE_AI_MONTHLY_CAP` (default 300 reads a month) bounds the spend.

## For the scraper

All three use the import password (`Authorization: Bearer <IMPORT_TOKEN>`).

- `GET /api/tiktok/watchlist`: the active watch list. `{ "paused": false, "accounts": [ { "handle", "url", "role", "segment", "territory", "state", "in_mediadock" } ], "hashtags": [ { "tag", … } ], "keywords": [ { "phrase", … } ] }`. Empty, with `"paused": true`, while the pause switch is on.
- `POST /api/tiktok/watchlist`: accounts the search found. `{ "source": "tiktok-search", "accounts": [ { "handle", "role", "segment", "state", "notes" } ] }`. New ones appear on the TikTok page marked "Found by search" and "Not in MediaDock yet"; ones already listed are left alone. Nothing is added while the pause switch is on.
- `POST /api/import` with `company.tiktok`: sources `mediadock-tiktok` (watched accounts), `tiktok-competitor` (a host found through a competitor truck) and `tiktok-discovery` (a vendor-call video found by search). Lead ids are `tt-vid-<video number>`.

The scraper's own guide is `docs/TIKTOK.md` in the scraper folder.

## Testing on this computer

`npm run setup` adds the watch-list table to the local database. Open `http://localhost:4330/tiktok`, add an account, then try Quick-Paste with any TikTok video link and a caption typed by hand.

## Files

- `migrations/0010_tiktok_watchlist.sql`: the watch list, and the TikTok row of the scrape checklist
- `src/lib/tiktok.ts`: addresses, searches, oEmbed, the watch list
- `src/pages/tiktok/index.astro`, `src/pages/tiktok/paste.astro`: the page and Quick-Paste
- `src/pages/api/tiktok/watchlist.ts`: the scraper's door
- `src/components/TikTokLookup.astro`: the "Search on TikTok" buttons
- `src/lib/ai.ts`: `aiReadTikTok`
