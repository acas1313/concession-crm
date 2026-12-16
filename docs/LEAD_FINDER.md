# Lead Finder

The CRM page that runs everything that finds leads: `/finder`. Added 2026-12-16.

## For the owners

- **Overview:** the pause switch, what came in this week, free searches left, and one card per source. "Run now" starts it within a minute or two; the switch turns its weekly run on or off. "Run now" works even when the weekly run is off.
- **Review:** Facebook group posts and LinkedIn posts the searches found, and the four ways to add a lead by hand. These posts never become leads until an owner adds them.
- **Lists:** the websites, searches, competitor trucks and Instagram accounts the jobs use. Changes count from the next run.
- **History:** the last 30 runs. A site that blocked us is listed with a "Stop checking it" button.

The weekly jobs send leads straight to the pipeline as New. Leads that are outside NJ, NY, PA, CT, DE and FL, upstate New York, central or western Pennsylvania, or have no room for food vendors are held back; the count is in the run's summary, and the full list is attached to the run on GitHub for 30 days. Nationwide EDM sites skip the area check.

The pause switch is the same one as in Settings: it stops searches, research and email. A job that is already running stops before it sends anything.

## Jobs

Every weekly run starts switched off (the owners' choice, 2026-12-16); turn each one on from its card.

| Job | Weekly (New York, winter; an hour later in summer) | Uses free searches |
| --- | --- | --- |
| `eventeny-sweep` | Sunday 6 AM | No |
| `web-sites` | Sunday 7 AM | No |
| `google-events` | Sunday 8 AM | SerpApi |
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

Tables: `finder_jobs`, `finder_runs`, `finder_targets`, `finder_queries`, `usage_monthly` (`migrations/0011`), with the starting lists in `0012`. Code: `src/lib/finder.ts`, `src/pages/finder/`; in the scraper, `src/concession_scraper/finder.py`.

## Trying a job without sending anything

In the scraper folder:

```bash
.venv/bin/concession-scraper run-job web-sites --dry-run
```
