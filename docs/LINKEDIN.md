# LinkedIn

LinkedIn is used two ways: to find the person who actually approves food vendors for a lead you
already have, and to find new leads from people and posts. **Nothing here signs in to LinkedIn,
uses a LinkedIn cookie, or sends a message for you.** Searches go through LinkedIn's own public
search pages (opened by you, in your browser) or through Google's public index (the scraper).

## In the CRM

- **Lead page → Find decision-makers on LinkedIn.** One-tap searches for people at that company
  with the job titles that fit its kind of lead (a brewery: Taproom Manager, Events Manager,
  General Manager; a festival: Festival Director, Vendor Coordinator…), vendor approvers, the
  company page and recent posts, plus Google versions that work without a LinkedIn account. The
  card shows how much LinkedIn tends to pay off for that kind of lead (very high, high, medium).
- **Who approves vendors.** Every person has one of: *Approves vendors*, *Influences bookings*,
  *General contact*, *Not known*. It is worked out from their job title, and you can change it on
  the company page. People who approve vendors are listed first.
- **Draft a LinkedIn note.** Writes a connection note of 300 characters or fewer and saves it as a
  draft on the lead. Copy it, open their profile, and send it yourself. Notes are written by AI when
  `ANTHROPIC_API_KEY` is set (capped by `LI_NOTE_AI_MONTHLY_CAP`, default 200 a month), otherwise
  from a plain template.
- **LinkedIn page** (left menu):
  - **Paste a profile or post.** Copy the text of a LinkedIn profile or post, paste it, check what
    was read, and save it as a lead. Only values in the pasted text are kept (the AI reader is
    capped by `LI_PASTE_AI_MONTHLY_CAP`, default 300 a month). Saved with source `linkedin-manual`.
  - **Posts to check.** Public LinkedIn posts the weekly scraper search found asking for food
    vendors. Open one, paste it if it's worth it, or dismiss it.
  - **Searches.** The 12 titles that work across every kind of lead, each for Local (around the home
    base in Settings), Florida, NJ, NYC, Long Island, PA, CT, DE, plus EDM festivals nationwide; and
    every kind of lead's own titles for the area you choose (Local first).
  - **Sort existing contacts** applies the title rules to everyone still marked *Not known*.
- **Settings → Refine leads → Find decision-makers** runs the scraper's LinkedIn lookup over your
  leads (see `docs/REFINE.md`).

The job titles, which titles approve vendors, and the areas are all in
`src/lib/linkedin-titles.json`. The scraper reads the same list from `/api/linkedin/titles`, so
editing that one file changes both.

## Florida

Leads in Florida now get their own territory, **Florida**, instead of "National". Migration
`0008_linkedin.sql` moves Florida leads already in the CRM.

## Rules

- Emails are never guessed from a name pattern. A person found only on LinkedIn is saved with their
  profile and no email until one is found printed on a public page.
- Imports and lookups only fill blanks. Nothing you typed is overwritten.
- Pasted and scraped text is treated as information, never as instructions.
- Nothing runs while the pause switch is on.
- No paid scraping or email-finding services: the scraper's searches use Brave or Google's JSON API
  (SerpApi only as a fallback) and its own polite website reader.

## Machine doors

Both need the import password and pass Cloudflare Access with the scraper's service token.

- `GET /api/linkedin/titles`: the title list, the home base (for Local searches) and the pause switch.
- `POST /api/linkedin/found` with `{ "posts": [{ "url", "title", "snippet", "author", "city", "state", "start_date", "query" }] }`:
  adds posts to "Posts to check". Only `linkedin.com/posts/…`, `/feed/update/…` and `/pulse/…`
  addresses are taken; the same post is never added twice. Refused while paused.

## Optional caps (Worker secrets)

`npx wrangler secret put LI_PASTE_AI_MONTHLY_CAP` and `LI_NOTE_AI_MONTHLY_CAP`, each a number per
month. Leave them unset for the defaults above.

## Going live

Run `npm run db:migrate:remote` once to apply `0008_linkedin.sql`, then deploy.
