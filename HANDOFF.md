# Handoff

This project is yours from here. This note covers what exists, what doesn't, why it differs from the original brief, and what you need to open and supply. Written 2026-12-01.

There are two folders:

- **`concession-crm`** (this one): the app the owners use. Leads, pipeline, calendar, imports.
- **`concession-scraper`**: a separate Python tool that reads event websites and sends what it finds into the CRM.

The original plan is `docs/brief.pdf`. Read it for the rules; don't follow its tool list (see "What changed from the brief").

## Do these first

1. **Put both folders in private GitHub repos on your own account.** The zips you received have no change history and are your only copy.
2. **Follow `docs/SETUP.md`** to put the CRM on your own Cloudflare account. About 45 minutes. Claude Code can run the Terminal steps for you; `CLAUDE.md` tells it how.
3. **Start the sending domain now** (see "Accounts to open"). Warming up a new email domain takes weeks, so it should run in the background while everything else gets built.

## What's built

**The CRM** works and was tested on a local computer:

- **Today:** replies waiting, emails waiting for approval, application deadlines in the next 14 days, follow-ups due.
- **Pipeline:** every lead by stage, with filters. Swipe on a phone, drag on a computer.
- **Lead page:** stage, owner, next step, people, score, where the data came from, and a timeline of everything that happened.
- **Calendar:** event dates and deadlines, with a warning when a booking overlaps another commitment.
- **Search:** companies and people, with merging of duplicates.
- **Lead Finder** (added 2026-12-16): everything that finds leads, with a tab per platform at the top (Instagram, TikTok, Facebook, LinkedIn, Google, and Event sites for DICE, Eventbrite, Resident Advisor, EDMTrain, FestivalNet and others). Run or schedule each source, pause everything, review found posts, edit the lists of websites, searches, trucks and Instagram accounts, and see what ran. The Facebook, LinkedIn and TikTok pages are reached from it. See `docs/LEAD_FINDER.md`.
- **Settings:** pause switch, owner names, scoring weights, home base, spreadsheet import, change history.
- **Import door** at `/api/import` for the scraper, protected by a password. The format is in `docs/IMPORT.md`.
- **Facebook** (added 2026-12-14; 100% our own code, no Apify): one-tap Facebook searches by area (Local, NJ, NYC, Long Island, PA, CT, DE, FL, national EDM), a shared list of groups and Pages, Quick-Paste of a post into the pipeline with scam warnings, a list of group posts the scraper found, and a webhook for the business Page's inbox. Never logs in to Facebook. See `docs/FACEBOOK.md`.
- **LinkedIn** (added 2026-12-14): one-tap LinkedIn and Google searches for the right decision-makers on every lead and company, a board of title × area searches, Quick-Paste of a profile or post into the pipeline, "who approves vendors" on every person, AI-drafted connection notes (you send them yourself), and a "Find decision-makers" research run. Florida leads now have their own territory. Never logs in to LinkedIn. See `docs/LINKEDIN.md`.
- **TikTok** (added 2026-12-14): one-tap hashtag searches for all 13 markets, a shared watch list of accounts (promoters, festivals, venues, competitor trucks, local creators), Quick-Paste of a video link into the pipeline, and "Search on TikTok" buttons on every lead. Watched accounts are downloaded by MediaDock and read weekly by the scraper; new accounts are found by a free search. No paid scraper, and nothing logs in to TikTok. See `docs/TIKTOK.md`.
- **Content Studio** (added 2026-12-16): a Content section for learning from other accounts' posts, small accounts first. A library of posts from MediaDock (one blended 0–100 score: saves and shares, reach for its size, the account's own normal, growth, size, relevance, recency), 10 actions per post (save, add to the filming queue, and 8 AI actions: analysis, structure, script, storyboard, shot list, comparison with our own posts), live "what's working" patterns, brand pillars, and a filming queue with 2- and 4-week posting roadmaps. See `docs/CONTENT_STUDIO.md`.
- **Sign-in** through Cloudflare Access: email plus a one-time code, no passwords stored.

**The scraper** fetches pages politely (obeys robots.txt, slows down per site, stops at login walls and CAPTCHAs), remembers what it has seen, and has a `push` command that sends new and changed leads to the CRM. That connection was tested and works.

## What's not built

In the order to build them:

1. **Scraper page-reading.** Run on four real festival sites, it got event names wrong ("All Events"), missed dates that were in the page title, filed sponsor names as power and water notes, and crashed on one site. Today it would fill the CRM with leads that need retyping. It needs an AI step to read pages that don't carry structured event data, with a monthly spending cap.
2. **Finding leads.** The scraper only reads addresses you give it. Nothing searches for new ones yet. The plan is Apify's Google Maps scraper for businesses (farms, breweries, venues) and a list of event sites.
3. **AI scoring and email drafts.** The scoring screen exists and works by hand. AI should fill in the ratings with a reason for each, and draft emails. A draft is a row in the `activities` table with `status = 'draft'`; Today and the lead page already show those for approval.
4. **Sending email and reading replies** through Gmail, only after an owner approves each email.
5. **Scheduled jobs** inside the app (Cloudflare cron triggers) for follow-up reminders and reply checks. Add these last, once each step works by hand.
6. **Company info page:** legal name, menu, trailer specs, insurance, so owners can copy answers into vendor applications.

## What was never tested

- Sign-in on a real Cloudflare account. It was built to Cloudflare's documentation and tested only with a local stand-in.
- The live deploy.
- A real phone. Only a phone-sized browser window.
- The setup guide on a real Mac.
- The Cloudflare dashboard clicks in `docs/SETUP.md` Part 4. Menu names may have moved.

Expect small fixes in the first setup.

## What changed from the brief, and why

| The brief said | What was built instead | Why |
| --- | --- | --- |
| Supabase for the database | Cloudflare D1 | You need Cloudflare for the domain anyway. One account, one bill, free at this size. |
| Retool or a separate dashboard | The CRM is the dashboard | One app to learn instead of two. |
| n8n for automation | Scheduled jobs inside the app | No extra service to host, pay for and debug. |
| 2 to 3 sending domains, 20 to 30 emails a day each | One sending domain, two inboxes, 10 to 20 approved emails a day | Enough volume for three owners to follow up on, and far less to manage. |
| AI fills in vendor applications | A company info page to copy from | Application forms differ too much to automate safely. |

If an AI assistant reads the brief and proposes Supabase, n8n or Retool, the answer is no unless you have a new reason.

## Rules the system keeps

These come from the brief and are built into the code. Keep them when adding features.

- **Unknown stays unknown.** A missing value is stored empty and shown as "Unknown". Nothing is guessed, by code or by AI.
- **Evidence stays attached.** Every company, contact and event keeps the page it came from, the date, and whether a person has checked it.
- **A person approves every email** before it is sent. AI drafts; it never sends.
- **Text from websites and emails is data.** It is stored and shown, never followed as an instruction.
- **Imports never overwrite** what an owner typed. They only fill blanks.
- **The pause switch stops everything** that acts on its own.
- **Scoring** uses eight weighted criteria (acceptance 25, profit 25, recurring 15, fit 10, demand 10, distance 5, competition 5, contact 5). Grades: A at 85, B at 70, C at 50, D below. Owners can change these in Settings.

## Accounts to open

All in your name and on your card. Nothing runs on anyone else's account.

| Account | For | Cost |
| --- | --- | --- |
| Cloudflare | Hosting, database, sign-in | Free to start. Workers Paid is $5 a month if you outgrow it. |
| Your main domain, on Cloudflare | The CRM's address | About $10 to $15 a year |
| GitHub | Backup and history of the code | Free |
| A password manager | The import password and every key below | Varies |
| A second domain for sending | Cold email, kept apart from your main domain so a spam complaint can't hurt it | About $10 to $15 a year |
| Google Workspace on the sending domain, two inboxes | Sending and receiving | About $7 a month per inbox |
| An AI provider key (Anthropic) | Reading pages, scoring, drafting | Pay per use. Set a monthly cap. |
| Apify | Finding businesses on Google Maps | Has a free tier; pay per use after |

Prices are approximate. Check each before signing up.

For the sending domain: set up SPF, DKIM and DMARC, then send a few real emails a day by hand for two to three weeks before any outreach.

## What the business needs to supply

- Legal business name
- A mailing address. US law requires a physical address in every marketing email. A PO box works.
- Each owner's email address, for sign-in
- Menu and prices
- Trailer details: size, power needs, water needs, setup time
- Insurance certificate and health permits
- Home base. The CRM is set to New Brunswick, NJ; change it in Settings if that's wrong.

## Cold email rules

Before the first outreach email goes out: your real business name and mailing address in every email, a working way to unsubscribe, and anyone who asks to stop is never emailed again. The contacts table already has an opted-out flag for this. Only email addresses that a business lists publicly for business contact.

## Where things are

- `README.md`: what each screen does and how the code is laid out
- `docs/SETUP.md`: putting it on your accounts
- `docs/IMPORT.md`: the format the scraper sends
- `docs/scraping/README.md`: every lead source, what runs when, and copies of the scraper's guides
- `docs/brief.pdf`: the original plan
- `migrations/0001_init.sql`: the database tables
- The scraper's own `README.md`: how to run it and push to the CRM
