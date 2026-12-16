> Copy of `docs/FACEBOOK.md` in the private `concession-scraper` repository, taken 2026-12-16. Change it there first, then copy it here.

# Facebook lookups (scraper side)

The CRM's `docs/FACEBOOK.md` is the full picture. This covers `concession-scraper fb-search`.
It is 100% our own Python: no paid scrapers (no Apify). It never logs in to Facebook, sends a cookie,
or opens facebook.com. It reads only search engines' public index of Facebook (through official search
APIs) and organizers' own open websites.

```bash
concession-scraper fb-search --dry-run   # search, read sites, write the review sheet; send nothing
concession-scraper fb-search             # also send leads, groups and group posts to the CRM
```

## Search providers (pluggable)

Each search goes to the first provider with a key and searches left, then falls back to the next:

| Order | Provider | `.env` | Free allowance | Cap (keeps use inside the free part) |
| --- | --- | --- | --- | --- |
| 1 | Brave Search API | `BRAVE_SEARCH_API_KEY` | $5 of credit a month, about 1,000 searches (a card is needed to sign up) | `BRAVE_MONTHLY_CAP`, default 900 |
| 2 | Google Custom Search JSON API | `GOOGLE_CSE_KEY` + `GOOGLE_CSE_ID` | 100 a day. **Closed to new customers; Google ends it on 2027-01-01**, after which it is skipped | `GOOGLE_CSE_DAILY_CAP`, default 95 |
| 3 | SerpApi (fallback) | `SERPAPI_KEY` | 250 a month | `serpapi_monthly_search_cap` in the scraper database, default 240, shared with google_events and refine |

`SEARCH_PROVIDERS` sets the order of the first two (default `brave,google`). Brave and Google are counted in
`data/search/usage.json`, which the LinkedIn jobs share (`src/concession_scraper/search_provider.py`), so
every job draws from one allowance. A provider that runs out, refuses its key or answers 402/429 is dropped
for the rest of the run. Keys never appear in an address that gets printed (Brave's goes in a header).

How many searches a run spends: the week's share of what is left this month across the providers
(left ÷ weeks left in the month), at most `weekly_max` (60) in the query file, or `--max-searches`.

## What it searches (rotating weekly)

`config/facebook_search_queries.json` builds 56 X-Ray searches (`site:facebook.com/events …`,
`site:facebook.com/groups …`, and public "vendors wanted" / "looking for a food truck" posts):

- **Every place** (Local 50 mi of New Brunswick, New Jersey, NYC, Long Island, eastern PA, CT, DE, Florida)
  × public events, vendor-wanted posts, and groups.
- **Local communities**: Indian (Diwali, Holi, Navratri), Latino, Caribbean and Juneteenth, Asian (Lunar New Year,
  Korean, Filipino), Pride, Italian feasts and church festivals, school PTA/PTO, Rutgers and campus, car
  shows and 5Ks, breweries and farms.
- **National EDM festivals**: EDM/rave/camping/bass festivals asking for food vendors, plus major festival names.
- **Watched Pages first**: every public Page marked **Watching** on the CRM's Facebook board (or listed in
  `config/facebook_pages.txt`) is searched by its address (`site:facebook.com/<page> …`), up to `watch_max` (15).
  This replaced the Apify Pages job. Pages whose address is only a number (`profile.php?id=`) are skipped.

Each run takes the next slice of the 56 and remembers where it stopped (`rotation_next` in
`data/facebook/search.json`), so with enough searches the whole list is covered every week and with fewer it
rotates through over a few weeks. Edit the file freely.

## What happens to each result

- **Public event** → a lead (`fb-ev-<id>`) only when its own title shows a fair, market, festival, food truck
  or similar, or its own description asks for vendors. Search snippets also list neighbouring events, so
  those words don't count. Date only when a year is written; host when the snippet says "by …"; state from
  the text or from the event's address (`…-fort-myers-fl-united-states-…`). Past events are dropped.
- **Public Page, or a Page's post, asking for vendors** → a lead on that organizer (`fb-post-<id>`,
  `fb-page-<id>`). For watched Pages, a post announcing an upcoming dated event also counts. Food businesses'
  Pages (other trucks, caterers) are skipped: they're competitors.
- **Group** → the CRM's Facebook board, as "To join".
- **Post inside a group** → the board's "Posts to check" list (who's asking can't be known from a snippet).
- **Territory**: NJ, NY (NYC and Long Island area), eastern PA, CT, DE and FL. Others are held back, except
  results from the national festival searches.

## The official-site hop (depth without Apify)

For each lead, `src/concession_scraper/site_hop.py` follows the organizer's own open-web links:

- Links written in the result (organizer site, town calendar, Eventeny, a form); a Linktree is opened once to
  find the links on it. With no link, one search for the organizer's name outside Facebook and Instagram
  (`--hop-searches`, default 10 a run), accepted only when every distinctive word of the name is in the
  result's title or address and it isn't a ticket, news or listing site.
- Reads them with our polite fetcher: robots.txt respected, one request per site every 1.5 seconds, and it
  stops at once on 401/403/429, login walls and CAPTCHAs (noted in the lead, never retried another way).
  At most 10 pages per site and `--max-sites` (default 25) sites a run. `--no-hop` turns it off.
- Fills only empty fields: event dates (only from a line that names the event, and only future dates),
  application deadline and link, vendor fee, public business emails (on the organizer's own domain, or a
  free-mail address shown on their own site), phone, website. Anything not found stays empty. What was
  read and filled is written in the lead's notes.

## Other rules

- Stops before spending a search when the CRM is paused (`GET /api/status`) or the scraper's own pause is on.
- Writes `~/Downloads/Facebook search <date>.csv` listing every result and what happened to it (a second run
  on the same day replaces that day's sheet).
- `data/facebook/search.json` remembers what was sent, so each week only sends new finds (`--force` resends).
- No AI. Reading is fixed patterns, so it costs nothing beyond the searches.

## Running weekly

Same pattern as the Instagram job. For example, Mondays after the Instagram run:

```bash
cd ~/Downloads/concession-scraper && .venv/bin/concession-scraper fb-search
```

## Code

- `src/concession_scraper/facebook.py`: address parsing, pattern reading (every US state), scam signs, CRM calls.
- `src/concession_scraper/connectors/facebook_search.py`: the run, the rotation, watched Pages, SerpApi fallback.
- `src/concession_scraper/search_provider.py`: Brave and Google, shared with the LinkedIn jobs.
- `src/concession_scraper/site_hop.py`: the official-site hop (uses `refine.Researcher`'s site reader).
- `tests/test_facebook.py`: every search API, website and the CRM are faked; nothing real is called.
