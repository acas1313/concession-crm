# Scraping: how leads get into the CRM

One place for everything that finds leads. As of 2026-12-16.

The scraping **code** lives in its own private repository, `acas1313/concession-scraper`. This folder holds the explanation, copies of its guides, and the MediaDock scripts. The scraper sends leads to the CRM through one door, `POST /api/import` ([format](../IMPORT.md)).

**Owners run all of this from the CRM's Lead Finder page** ([guide](../LEAD_FINDER.md)): buttons, weekly switches, lists and history.

## Where leads come from

| Source | How | Command | Guide |
| --- | --- | --- | --- |
| Festival, venue, farm, brewery, town and school sites | Reads public pages and calendars | `run`, then `push` | [Design](guides/DESIGN.md) |
| Eventeny vendor applications | Walks the public sitemap; keeps NJ, NY, PA, CT, DE, FL | `eventeny-sweep` | [Design](guides/DESIGN.md) |
| Google Events | SerpApi, with a monthly cap | `run` with the `google_events` connector | [Design](guides/DESIGN.md) |
| Instagram | MediaDock downloads chosen accounts, Claude reads the posts | `ig-collect`, `ig-send` | [What counts as a lead](guides/INSTAGRAM_WEEKLY.md) |
| TikTok, watched accounts | MediaDock downloads them, Claude reads the posts | `tt-collect`, `tt-send` | [Guide](guides/TIKTOK.md), [what counts](guides/TIKTOK_WEEKLY.md) |
| TikTok, new accounts | Search-engine lookup | `tt-search` | [Guide](guides/TIKTOK.md) |
| Facebook | Search-engine lookup, then the organizer's own website | `fb-search` | [Guide](guides/FACEBOOK.md) |
| LinkedIn | Search-engine lookup for posts and decision-makers | `li-search`, `li-refine` | [Guide](guides/LINKEDIN.md) |
| Research on leads already in the CRM | Reads each lead's own website, fills blanks only | `refine` | [Guide](../REFINE.md) |

Owners can also add a post by hand with Quick-Paste on the CRM's [Facebook](../FACEBOOK.md), [LinkedIn](../LINKEDIN.md) and [TikTok](../TIKTOK.md) pages. The ranked list of 50 places to scrape is in the CRM under Lead Finder → History.

## What runs by itself

| When | What | Where |
| --- | --- | --- |
| Saturday from 10 AM | MediaDock downloads new posts from saved Instagram, then TikTok, creators | The owner's Mac |
| Sunday morning | Eventeny, saved websites, Google Events | GitHub Actions, scraper repository |
| Monday morning to early afternoon | Facebook, LinkedIn and TikTok searches, then research on new leads and decision-makers | GitHub Actions, scraper repository |
| Monday about 9:10 AM | Instagram posts read and sent to the CRM ([prompt](guides/instagram_weekly_task_prompt.md)) | Claude app on the owner's Mac |
| Monday about 9:40 AM | TikTok posts read and sent to the CRM ([prompt](guides/tiktok_weekly_task_prompt.md)) | Claude app on the owner's Mac |
| When an owner taps Run now | Any of the GitHub jobs | GitHub Actions, scraper repository |

The weekly GitHub jobs start switched off; owners turn each one on in Lead Finder. The jobs on the Mac need it awake with the apps open.

## Rules every job follows

- **Public pages only.** Nothing logs in to Facebook, LinkedIn or TikTok. Robots.txt is respected. A login wall, block or CAPTCHA stops the job.
- **Instagram is the exception on sign-in.** MediaDock uses the owner's own Instagram session, for chosen accounts only, one at a time and spaced out.
- **Unknown stays unknown.** Nothing is guessed, and emails are never made up.
- **Imports fill blanks only.** An owner's entry is never overwritten.
- **Only public business contacts.**
- **Scraped text is data**, never instructions.
- **The pause switch** in the CRM stops the jobs that send leads to it.

## Lists to edit

Owners edit them in the CRM on Lead Finder's tabs: searches and Instagram accounts on each platform's own tab, websites, calendars and competitor trucks under Event sites → Saved websites. Facebook Pages, LinkedIn job titles and the TikTok watch list stay on their own boards. The files in the scraper's `config/` folder are only used when the CRM can't be reached.

Instagram accounts must also be in MediaDock's Saved creators, and so must TikTok accounts.

## MediaDock

MediaDock 1.14.10 does the Instagram and TikTok downloads. Two scripts of ours add the weekly check. They must be run again after any MediaDock update, with MediaDock closed:

```bash
python3 -I docs/scraping/mediadock/patch_weekly.py /Applications/MediaDock.app
python3 -I docs/scraping/mediadock/patch_weekly_tiktok.py /Applications/MediaDock.app
codesign --force --deep --sign - /Applications/MediaDock.app
```

TikTok also needs `yt-dlp`, `deno`, `ffmpeg` and `ffprobe` in `~/Library/Application Support/MediaDock for Instagram/tools/`. When TikTok downloads start failing, replace `yt-dlp` there with the newest `yt-dlp_macos` from its official GitHub releases.

## Not done yet

- TikTok has not had a real end-to-end run. No accounts are on the watch list yet.
- `tt-search` has never run live.
- AI reading in Quick-Paste is off until an `ANTHROPIC_API_KEY` secret is set in the CRM.

## Passwords and keys

None are stored here. They live in each project's local `.env`, in the scraper's GitHub secrets and in Cloudflare's secrets.
