-- Facebook groups to join and public Pages to watch, shared by all owners (the Facebook board, /facebook).
-- kind: group | page. membership_status: to_find | requested | joined | declined | watching.
-- Pages marked 'watching' are what the scraper's fb-pages job reads (GET /api/facebook/watchlist).
CREATE TABLE fb_communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'group',
  category TEXT NOT NULL DEFAULT 'vendor_calls',  -- vendor_calls | food_trucks | local_community | edm_rave | weddings | breweries_farms
  territory TEXT,                                 -- local | regional | extended | national
  membership_status TEXT NOT NULL DEFAULT 'to_find',
  allow_self_promo TEXT DEFAULT 'unknown',        -- yes | no | limited | unknown
  posting_rules TEXT,
  admin_contact TEXT,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  last_checked_at TEXT,
  notes TEXT,
  source TEXT,                                    -- manual | facebook-search (found by the scraper)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX fb_communities_status ON fb_communities(membership_status);
CREATE INDEX fb_communities_category ON fb_communities(category);

-- Monthly count of AI reads on the Quick-Paste screen, for its spending cap.
CREATE TABLE ai_usage (
  month TEXT NOT NULL,   -- YYYY-MM
  feature TEXT NOT NULL, -- fb_paste
  calls INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (month, feature)
);

-- The scrape checklist's Facebook row now points at the board and the two automated lookups.
UPDATE scrape_sources
SET method = 'Facebook board (Settings → Facebook): saved searches, group tracker, Quick-Paste. Automated public-only lookups: scraper fb-search (Google index) and fb-pages (watched public Pages)',
    status = 'partial', updated_at = datetime('now')
WHERE rank = 1;
