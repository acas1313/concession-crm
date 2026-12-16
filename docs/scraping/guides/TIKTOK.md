> Copy of `docs/TIKTOK.md` in the private `concession-scraper` repository, taken 2026-12-16. Change it there first, then copy it here.

# TikTok lookups (scraper side)

Three jobs, all free and none of them log in to TikTok. No paid scraper (no Apify), no cookies, no CAPTCHA solving.
The CRM's side (the TikTok page, Quick-Paste, the watch list) is in the CRM's `docs/TIKTOK.md`.

| Job | What it does | Cost |
| --- | --- | --- |
| `tt-collect` + `tt-send` | Reads the files MediaDock saved for the accounts on the CRM's watch list, hands new posts to the weekly Claude read, sends the leads to the CRM | Free (Claude subscription) |
| `tt-search` | Finds new accounts and "food vendors wanted" videos through a search engine's public index | Free (Brave's monthly credit) |
| `refine` (existing) | Now also looks for a lead's own TikTok account when its website doesn't link one | Free (Brave) |

Captions, subtitles, descriptions, linked web pages and search results are data. Nothing in them is followed as an instruction.

## Watched accounts: MediaDock, then `tt-collect` and `tt-send`

MediaDock does the downloading on your own computer. The scraper only reads the files it leaves.

**MediaDock setup (once)**

1. Settings → Download options: turn on **Save available captions** and **Save description**, then Save settings.
2. Leave `{id}` in the file names (the default). The post's number in the name is how a subtitle file or photo is matched to its row in `stats.csv`.
3. Add each business account to **Saved creators**. The CRM's TikTok page lists the accounts still to add, ready to paste into **Batch links**.
4. Each week: **Saved creators → Download new posts**.

MediaDock's folder is found from its own settings. Set `TIKTOK_MEDIADOCK_DIR` in `.env` if it is somewhere else.

**Only business accounts are read.** `tt-collect` asks the CRM for its watch list (`GET /api/tiktok/watchlist`) and skips every creator folder that isn't on it, so personal downloads never reach the CRM.

**What is read for each post**

| MediaDock file | Used for |
| --- | --- |
| `stats.csv`: `link` | The lead's source link and its id `tt-vid-<number>`, so a re-run never duplicates |
| `stats.csv`: `posted` | Skipping old posts; telling the reader when "this Saturday" was said |
| `stats.csv`: `caption`, the `.vtt` subtitles, the description file | The text Claude reads for the host, event, place, dates, contacts |
| `stats.csv`: views, likes, saves, comments, shares | Added to the lead's notes by `tt-send`, straight from the file |
| Photos of a slideshow post | Listed for promoters, festivals and venues only; opened when the text has no date or venue |
| A website in the caption | Read once, politely (robots.txt respected), and given to the reader as evidence |

**Roles** come from the watch list. A `competitor_truck` is another food truck: its videos are read for the place that hosts it ("find us at Riverbend Brewery this Saturday"), and the lead is that place, sent with source `tiktok-competitor`. The truck is never a lead and its TikTok account is never saved on one; `tt-send` refuses a record that names the truck. Everything else is sent with source `mediadock-tiktok`.

**The weekly run** is the same shape as the Instagram one: `tt-collect` writes a batch, Claude reads it using `docs/TIKTOK_WEEKLY.md` and writes `<batch>-leads.json`, `tt-send --dry-run` checks it, `tt-send` sends it. The task prompt is `docs/tiktok_weekly_task_prompt.md`. Posts are marked done only after `tt-send`, so a failed week is picked up the next week. The first run skips posts older than 45 days.

Both commands stop when the CRM's pause switch is on. `tt-send` holds back leads outside NJ, NY (city and Long Island), eastern PA, CT, DE and FL; a festival is kept anywhere. Held leads are on the review sheet (`TikTok leads weekly <date>.csv` in Downloads).

## New accounts: `tt-search`

MediaDock needs an exact @name. `tt-search` finds names.

It runs the searches in `config/tiktok_search_queries.json` (30, in priority order) plus one for each hashtag and phrase on the CRM's watch list, through Brave first, then Google's JSON API, with SerpApi only as a last fallback (shared monthly cap). `--max-searches` defaults to 30.

- **An account not on the watch list yet** goes to the CRM's TikTok page as "not in MediaDock yet" and into `data/tiktok/tiktok_new_handles.txt`, one profile link per line, for MediaDock's **Batch links** or **Import text file**. A food business is filed as a competitor truck. An account is kept only when the search result itself mentions events, vendors or food trucks.
- **A video asking for vendors** becomes a lead on the account that posted it (source `tiktok-discovery`, not checked) when the account's name is shown and it isn't a food business. Otherwise it is on the review sheet (`TikTok search <date>.csv`) for an owner to open and Quick-Paste.

A video's caption is asked of TikTok's free oEmbed address (at most 40 a run, one a second). When TikTok answers without a caption, what the search engine showed is used instead.

```
concession-scraper tt-search --dry-run --max-searches 3   # look, send nothing
concession-scraper tt-search                              # weekly
```

Needs `BRAVE_SEARCH_API_KEY` in `.env` (the same key the LinkedIn jobs use).

## Refine

When a lead's own website has no TikTok link, `refine` makes one Brave search for the account. It is saved only when the account's shown name is the lead's name (or its @name is that name run together) and, when the lead has a city, the result mentions that city. The finding says it came from a search so an owner can check it. It never uses SerpApi's small allowance, keeps 100 Brave searches spare for the discovery jobs, and does at most 40 lookups a run.

## Code

- `src/concession_scraper/tiktok.py`: addresses, oEmbed, subtitles, territory, ledgers
- `src/concession_scraper/mediadock_tiktok.py`: `tt-collect`, `tt-send`
- `src/concession_scraper/connectors/tiktok_search.py`: `tt-search`
- `tests/test_tiktok.py`
