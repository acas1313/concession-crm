-- Numbered 0010: 0009 is the Facebook all-DIY migration (0009_fb_diy.sql on the facebook-lookups branch).
-- TikTok (docs/TIKTOK.md): the business accounts, hashtags and search phrases the owners watch.
-- Accounts on this list are the only MediaDock TikTok folders the scraper's tt-collect reads, which
-- keeps business downloads apart from personal ones (GET /api/tiktok/watchlist).
-- kind: account | hashtag | keyword. value: handle without the @ (lowercase), hashtag without the #, or a search phrase.
-- role: promoter | festival | competitor_truck | venue | local_creator. A competitor truck's videos are read
-- for the places that host it; the truck itself never becomes a lead.
-- source: manual | tiktok-search (found by the scraper's tt-search).
CREATE TABLE tiktok_watchlist (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'account',
  value TEXT NOT NULL,
  url TEXT,
  role TEXT NOT NULL DEFAULT 'promoter',
  segment TEXT DEFAULT 'other',
  territory TEXT,                            -- local | regional | extended | florida | national
  state TEXT,
  in_mediadock INTEGER NOT NULL DEFAULT 0,   -- 1 once an owner added it to MediaDock's Saved creators
  active INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (kind, value)
);
CREATE INDEX tiktok_watchlist_active ON tiktok_watchlist(active, role);

-- The scrape checklist's TikTok row: MediaDock for watched accounts, our own search for new ones. No paid scraper.
UPDATE scrape_sources
SET what = 'Promoters, venues, festivals and competitor trucks we watch, plus new accounts and "food vendors wanted" videos',
    method = 'TikTok board (Settings → TikTok): hashtag searches, watch list, Quick-Paste of a video link. Watched accounts: MediaDock downloads + scraper tt-collect / tt-send (weekly Claude read). New accounts: scraper tt-search (Brave / Google search + TikTok''s free oEmbed). Never logs in to TikTok',
    cost = 'Free (MediaDock + Brave free credit)',
    status = 'partial', updated_at = datetime('now')
WHERE rank = 8;
