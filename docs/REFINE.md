# Refine leads

**Settings → Refine leads** researches leads in depth: the organizer's or venue's own website,
every public contact (with name and role when the site lists them), social accounts, the vendor
application, fees, power and water rules, and expected crowd size or venue capacity.

## How it works

1. **Refine new leads** records a run (`refine_runs`) and asks GitHub to start the `refine` job in
   the scraper repository (`REFINE_REPO`, set in `wrangler.jsonc`).
2. The job (`.github/workflows/refine.yml` in the scraper repo) asks the CRM which leads need
   research (`GET /api/refine/queue`), researches each one, and sends findings back in batches
   (`POST /api/refine/apply`), reporting progress to `POST /api/refine/status`. The page refreshes
   itself while a run is going.
3. All three endpoints use the import password, like `/api/import`, and pass Cloudflare Access with
   the scraper's service token.

## Rules

- Findings only fill empty fields. Nothing an owner typed is overwritten.
- Every lead's findings are added to its history with the pages they came from.
- Claude's estimated grades (score note starting "Estimated by Claude") are redone with the new
  facts. Once an owner rates a lead, its ratings are never touched again.
- A crowd size is recorded only when a page states it; the quote and the page go in the history.
- Pages listing an event's vendors or food trucks are reported as competitor lineups, never as
  contacts. Listing sites (Eventeny and the like) are read one page at a time, and their own staff
  and marketing numbers are ignored.
- Sites that refuse automated visitors in robots.txt (including sites that block AI crawlers)
  are skipped and named in the history. Eventbrite, DICE, Resident Advisor, Facebook and Instagram
  are never fetched.
- Nothing runs while the pause switch is on.
- Google lookups go through SerpApi (`SERPAPI_KEY`). The job checks the plan's remaining searches
  first, keeps 10 spare, and researches the best-graded leads first.

## Decision-makers on LinkedIn

**Settings → Refine leads → Find decision-makers** starts the same job with `scope=linkedin`. For each
lead whose company hasn't been checked yet (leads with no named person first), it searches public
search engines (Brave, or Google's JSON API, with SerpApi as a fallback) for the company's LinkedIn
page and for people there with the titles that fit the lead's kind (`src/lib/linkedin-titles.json`),
then looks for emails on the company's own site (contact, team, staff, events, catering, vendors,
press pages) and in public search results (press releases, permits, directories). Emails are only
ever ones printed on a public page: never built from a name pattern. No paid data services. The company is marked checked (`linkedin_checked_at`) so
the next run moves on; the lead's own "refined" date is left alone. It never signs in to LinkedIn.
See `docs/LINKEDIN.md`.

## Connecting the button to GitHub (one time)

The button needs a GitHub token that can start that one job and nothing else:

1. GitHub → Settings → Developer settings → Fine-grained personal access tokens → Generate new token.
2. Name `concession-crm refine button`, expiry one year, resource owner `acas1313`,
   **Only select repositories** → `concession-scraper`.
3. Permissions → Repository permissions → **Actions: Read and write** (Metadata: Read-only is added
   automatically). Nothing else.
4. Generate, then store it on the Worker without showing it:
   `npx wrangler secret put GITHUB_DISPATCH_TOKEN` and paste it when asked.

The job's own secrets (`CRM_IMPORT_URL`, `CRM_IMPORT_TOKEN`, `CF_ACCESS_CLIENT_ID`,
`CF_ACCESS_CLIENT_SECRET`, `SERPAPI_KEY`) live in the scraper repository's Actions secrets.

## Running it by hand

From the scraper folder: `.venv/bin/concession-scraper refine --scope new` (or `--scope all`,
`--limit N`, `--max-searches N`, `--dry-run` to print findings without sending them). LinkedIn:
`.venv/bin/concession-scraper li-refine` (same `--limit`, `--max-searches`, `--dry-run`).
