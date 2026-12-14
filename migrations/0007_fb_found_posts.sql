-- Posts inside Facebook groups that the scraper's public search found. A snippet can't say who the
-- organizer is, so they wait on the Facebook board for an owner to open, paste (Quick-Paste) or dismiss.
-- status: new | added | dismissed
CREATE TABLE fb_found_posts (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  title TEXT,
  snippet TEXT,
  city TEXT,
  state TEXT,
  start_date TEXT,
  group_url TEXT,
  query TEXT,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  found_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX fb_found_posts_status ON fb_found_posts(status, found_at);
