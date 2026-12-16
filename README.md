# Concession CRM

Leads and bookings for a concession trailer: every event, venue, promoter and farm worth contacting, where each one stands, and what needs doing today. Built for three owners, mostly on their phones.

- **Taking over the project:** [HANDOFF.md](HANDOFF.md)
- **Putting it on your own Cloudflare account:** [docs/SETUP.md](docs/SETUP.md)
- **Feeding it from a scraper or spreadsheet:** [docs/IMPORT.md](docs/IMPORT.md)
- **How leads are scraped, and what runs when:** [docs/scraping](docs/scraping/README.md)

## Run it locally

```
npm install
cp .env.example .env
npm run setup        # creates the local database
npm run dev          # http://localhost:4330
npm run seed:demo    # optional, in a second terminal: made-up leads to look at
```

## What's in it

| Screen | What it's for |
| --- | --- |
| **Today** | Replies waiting on you, emails waiting for approval, applications due in the next two weeks, follow-ups due. |
| **Pipeline** | Every lead by stage. Swipe between stages on a phone; drag between columns on a computer. Filter by grade, type, area and owner. |
| **Lead** | Stage, owner, next step, people to call or email, details, score, where the data came from, and one timeline of everything that happened. |
| **Calendar** | Event dates and application deadlines, with a warning when a booking overlaps another commitment. |
| **Search** | Companies and people. A company page holds its leads, people and events, and can absorb a duplicate. |
| **Content** | Content Studio: a library of other accounts' posts ranked small-accounts-first, AI scripts, storyboards and shot lists, what's working, brand pillars, and a filming queue with posting roadmaps (`docs/CONTENT_STUDIO.md`). |
| **Settings** | The pause switch, owner names, scoring weights, home base, imports and the change history. |

Stages: New → Qualified → Contacted → Replied → Applied → Negotiating → Booked → Completed, or Lost.

## How it's built

- **Astro** (server-rendered pages, almost no browser JavaScript) on **Cloudflare Workers**.
- **Cloudflare D1** (SQLite) for the data. The schema is `migrations/0001_init.sql`.
- **Cloudflare Access** for sign-in. The app verifies the Access token itself on every request and refuses everything else (`src/lib/access.ts`, `src/middleware.ts`).
- No other services. Nothing is sent anywhere.

```
migrations/         database schema
src/lib/            data rules: import and duplicate matching, scoring, distance, sign-in
src/pages/          one file per screen; src/pages/api/ is the scraper's door and the board's drag and drop
src/components/     the lead "ticket"
src/styles/         the whole visual system, one file
scripts/            demo data and the app icon
```

## Rules the code keeps

- **Unknown stays unknown.** A missing value is stored empty and shown as "Unknown". Nothing is filled in by guessing.
- **Evidence stays attached.** Companies, contacts and events keep the page they came from, the date, and whether a person has checked them.
- **Imports never overwrite.** A re-import matches existing records and only fills blanks.
- **Everything is logged.** Stage changes, edits, merges and imports go to the timeline and to Settings → History with who did it.
- **Scraped text is data.** It is stored and displayed, never executed or followed.

## Not built yet

AI extraction, scoring and email drafts; sending email and reading replies; application auto-fill; profit scenarios. The tables already have room for them: a drafted email is an `activities` row with `status = 'draft'`, which already shows up on Today and on the lead for approval.
