# Lead Finder

The CRM page that runs everything that finds leads: `/finder`. Added 2026-12-16.

## For the owners

Tabs sit at the very top of every Lead Finder page: **All, Instagram, TikTok, Facebook, LinkedIn, Google, Event sites**.

- **All:** the pause switch, what came in this week, free searches left, one line per platform, and research on leads already here. Links to Review and History are at the bottom.
- **A platform's tab:** its cards, what it found, the ways to add something by hand, and the searches or accounts it uses. "Run now" starts a card's job within a minute or two, even when its weekly run is off; the switch turns the weekly run on or off. List changes count from the next run.
- **Event sites:** DICE, Eventbrite, Resident Advisor, EDMTrain, FestivalNet, Eventeny, Partiful, AllEvents, Music Festival Wizard and Fairs and Festivals, each with its own card and searches; more sites to check by hand; and, under "Saved websites", the festival, venue, brewery and town sites we read and the competitor trucks.
- **Review:** Facebook group posts and LinkedIn posts the searches found (also on those two tabs). They never become leads until an owner adds them.
- **History:** the last 30 runs. A site that blocked us is listed with a "Stop checking it" button.

### How the event sites are read

Except for Eventeny, these sites forbid automatic reading in their terms or turn away AI readers (checked 2026-12-16 where the terms could be opened). So no page of theirs is ever opened: the job searches the web for `site:dice.fm/event ...` and reads the titles and snippets in the results. That means fewer details, and some events are missed. A festival, fair, market or event of three days or more becomes its own lead; other shows become one lead per venue. A date is used only when the text makes it certain. EDMTrain also has an official API that needs an owner's account; its terms limit how long events may be kept, so it isn't used.

The weekly jobs send leads straight to the pipeline as New. Leads that are outside NJ, NY, PA, CT, DE and FL, upstate New York, central or western Pennsylvania, or have no room for food vendors are held back; the count is in the run's summary, and the full list is attached to the run on GitHub for 30 days. Nationwide EDM sites skip the area check.

The pause switch is the same one as in Settings: it stops searches, research and email. A job that is already running stops before it sends anything.

## Jobs

Every weekly run starts switched off (the owners' choice, 2026-12-16); turn each one on from its card.

| Job | Weekly (New York, winter; an hour later in summer) | Uses free searches |
| --- | --- | --- |
| `eventeny-sweep` | Sunday 6 AM | No |
| `web-sites` | Sunday 7 AM | No |
| `google-events` | Sunday 8 AM | SerpApi |
| `site-dice`, `site-eventbrite`, `site-ra`, `site-edmtrain`, `site-festivalnet`, `site-partiful`, `site-allevents`, `site-musicfestivalwizard`, `site-fairsandfestivals` | Sunday 10 AM, one after another | Brave, then SerpApi |
| `fb-search` | Monday 6:30 AM | Brave, then SerpApi |
| `li-search` | Monday 7:30 AM | Brave; post searches need SerpApi |
| `tt-search` | Monday 8:30 AM | Brave, then SerpApi |
| `refine-new` (`refine-all` from the fold-out) | Monday 11 AM | SerpApi |
| `li-refine` | Monday 1 PM | Brave, then SerpApi |
| `mac-instagram`, `mac-tiktok` | Monday, on the owner's Mac | No |

All but the last run in GitHub Actions: `.github/workflows/run-job.yml` in `acas1313/concession-scraper`. GitHub can start a scheduled run late.

## How it fits together

1. "Run now" adds a row to `finder_runs` and starts `run-job.yml` with the job and the run id, using the `GITHUB_DISPATCH_TOKEN` secret ([REFINE.md](REFINE.md)).
2. The job asks `GET /api/finder/config?job=<id>` for the pause switch, the lists and the month's searches. A weekly run stops there when it is paused or off.
3. It sends leads to `POST /api/import`, found posts to the Facebook and LinkedIn doors, and research to `/api/refine/*`.
4. It reports to `POST /api/finder/runs`. Each final report is counted once, however often it is sent.

Both doors need `Authorization: Bearer <IMPORT_TOKEN>`. A run that never reports back is closed as "Didn't finish" after 1 hour (never started) or 5 hours (never ended).

What a job has to remember is kept here, not on GitHub: the last Eventeny page in `finder_jobs.state`, and when each phrase was searched in `finder_queries.last_run_at`. The phrases that have waited longest go first.

Tables: `finder_jobs`, `finder_runs`, `finder_targets`, `finder_queries`, `usage_monthly` (`migrations/0011`), with the starting lists in `0012` and the event sites in `0013`. Code: `src/lib/finder.ts` (`PLATFORMS` and `EVENT_SITES` set the tabs), `src/pages/finder/`; in the scraper, `src/concession_scraper/finder.py` and `connectors/event_sites.py`.

## Trying a job without sending anything

In the scraper folder:

```bash
.venv/bin/concession-scraper run-job web-sites --dry-run
```
