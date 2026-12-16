> Copy of `docs/LINKEDIN.md` in the private `concession-scraper` repository, taken 2026-12-16. Change it there first, then copy it here.

# LinkedIn lookups

Two jobs, all our own code: no paid scraping or email-finding services, and nothing that signs in to
LinkedIn or uses a LinkedIn cookie. The job titles and which of
them approve vendors come from the CRM (`/api/linkedin/titles`), falling back to
`config/linkedin_titles.json` (keep it a copy of the CRM's `src/lib/linkedin-titles.json`).

## `li-refine`: decision-makers for leads already in the CRM

Started by **Find decision-makers** in the CRM (the `refine` workflow with scope `linkedin`) or by hand:

```bash
concession-scraper li-refine --limit 10 --dry-run
```

For each lead whose company hasn't been checked (at most `--max-searches` searches a run, default 60):

1. Search: the company's LinkedIn page (`site:linkedin.com/company`).
2. Search: people at the company with its kind of lead's titles (all 13 markets are in the title list);
   if none of them approves vendors, one more search with the vendor and cross-market food-and-beverage
   titles. Only people whose result names the company are kept; past roles are skipped.
3. Emails, never guessed:
   - the company's own site, read politely: contact, about, team, staff, events, catering,
     private-events, vendors and press pages (emails next to a person's name, shared inboxes, phone);
   - `"<name>" "@<domain>"` for the two most senior people still without one;
   - if nobody has one yet, `"@<domain>" ("events" OR "vendors" OR "catering")`, which turns up press
     releases, town permits and chamber directories.
   An address must appear in full on the page or result; it's a person's only when the same result
   names them. With nothing found, the person is saved with name, title, who-approves and profile.
4. Claude's estimated grade is redone with what was found.

## `li-search`: weekly discovery

Runs every Monday (`.github/workflows/run-job.yml`, switched on or off in the CRM's Lead Finder) or by hand:

```bash
concession-scraper li-search --dry-run
```

The searches are in `config/linkedin_search_queries.json`:

- `posts`: public posts asking for food vendors. These go to **Posts to check** on the CRM's LinkedIn
  page for a person to read, not straight into the pipeline (a search result's two lines are rarely a lead).
- `people`: decision-maker titles in NJ, NY, PA, CT, DE and FL. Each person found becomes a lead with
  their company, title, who-approves rating and profile, no email. People outside those states, or
  whose place isn't shown, are held back and listed in the review sheet.
- `people_nationwide_edm`: big EDM festival producers anywhere.
- Local (built from the CRM's home base, or `LINKEDIN_LOCAL_AREA`): one search per kind of lead, all 13,
  each with its own titles, plus one for local posts.

A person becomes a lead only when the result shows their title and company, the title is one that books or
approves vendors, and the place is in the target states (Canada's New Brunswick and other countries are
dropped). On GitHub the review sheet is attached to the run as `review-sheet`.

Every run writes `~/Downloads/LinkedIn search <date>.csv` with everything found and why anything was held.
About 21 searches a week (7 regional, 14 Local).

## Search providers

`src/concession_scraper/search_provider.py` tries, in `SEARCH_PROVIDERS` order:

| Provider | Keys | Free use | Cap here |
| --- | --- | --- | --- |
| Brave Search API | `BRAVE_SEARCH_API_KEY` | $5 credit a month (about 1,000 searches); a card is needed to sign up | `BRAVE_MONTHLY_CAP`, default 900 |
| Google Custom Search JSON API | `GOOGLE_CSE_KEY`, `GOOGLE_CSE_ID` | 100 a day, existing projects only; Google ends it on 2027-01-01 | `GOOGLE_CSE_DAILY_CAP`, default 95; skipped from 2027-01-01 |
| SerpApi (fallback) | `SERPAPI_KEY` | 250 a month on the free plan | shared `serpapi_monthly_search_cap`, 10 kept spare |

When one is missing, capped or refuses, the next is tried. One exception: the weekly post searches
(3 a week) always use SerpApi, because Brave's index has no recent LinkedIn posts (checked 2026-12-14);
if SerpApi has nothing to spare they are skipped and the people searches still run. `concession-scraper
search-try "<search>"` (or the `search-try` job on GitHub) shows what the providers answer for any search. Counts are kept in `data/search/usage.json`
on this computer; GitHub runs start fresh, so there the fixed weekly searches, `--max-searches` and
Brave's own monthly figure (its `X-RateLimit-Remaining` header) are what keep use inside the free credit.
Brave bills past the $5 credit, so check its dashboard for a usage or spending limit and set one if offered.

## What's remembered

`data/linkedin/` and `data/search/` (not committed): what each job already sent, and searches used.
