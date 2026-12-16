-- Lead Finder (/finder): one place to see, run, schedule and edit everything that finds leads (docs/LEAD_FINDER.md).
-- Job cards, run history, the owner-editable website and search lists, and monthly search counters.

CREATE TABLE finder_jobs (
  id TEXT PRIMARY KEY,                      -- eventeny-sweep | web-sites | google-events | fb-search | li-search | tt-search | refine-new | li-refine | mac-instagram | mac-tiktok
  label TEXT NOT NULL,                      -- plain-English name shown to owners
  description TEXT NOT NULL,
  group_name TEXT NOT NULL,                 -- portals | social | research | mac
  runner TEXT NOT NULL DEFAULT 'github',    -- github | mac
  enabled INTEGER NOT NULL DEFAULT 1,       -- weekly automatic run ON (1) / OFF (0)
  schedule_label TEXT,
  last_run_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'ready', -- ready | requested | running | done | paused | restricted | failed
  last_summary TEXT,                        -- plain-English outcome
  last_error TEXT,                          -- plain-English problem, if any
  state TEXT,                               -- where the scraper left off (JSON), e.g. the newest Eventeny listing checked. GitHub's machines keep nothing between runs.
  sort_order INTEGER NOT NULL DEFAULT 50,
  updated_at TEXT NOT NULL
);

CREATE TABLE finder_runs (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES finder_jobs(id) ON DELETE CASCADE,
  trigger_kind TEXT NOT NULL DEFAULT 'owner', -- owner | schedule | mac
  requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'requested',   -- requested | running | done | paused | restricted | failed
  leads_created INTEGER NOT NULL DEFAULT 0,
  leads_updated INTEGER NOT NULL DEFAULT 0,
  items_checked INTEGER NOT NULL DEFAULT 0,
  items_skipped INTEGER NOT NULL DEFAULT 0,
  searches_used INTEGER NOT NULL DEFAULT 0,
  ai_calls_used INTEGER NOT NULL DEFAULT 0,
  message TEXT,                             -- plain-English summary or problem
  details TEXT,                             -- JSON: [{ target_id, name, status, note }], the sites that need a look
  requested_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  counted_at TEXT                           -- set once the final report's searches were added to usage_monthly
);
CREATE INDEX finder_runs_job ON finder_runs(job_id, requested_at DESC);
CREATE INDEX finder_runs_recent ON finder_runs(requested_at DESC);

-- Websites, calendars, competitor food trucks and Instagram accounts the owners watch.
CREATE TABLE finder_targets (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                       -- festival_site | wp_events | calendar_feed | competitor_truck | instagram_account
  name TEXT NOT NULL,
  value TEXT NOT NULL,                      -- web address, Instagram handle without the @, or the truck's name in lowercase
  segment TEXT DEFAULT 'other',
  area TEXT,                                -- local | nj | nyc | li | pa | ct | de | fl | edm (the Facebook board's areas)
  active INTEGER NOT NULL DEFAULT 1,
  last_checked_at TEXT,
  last_status TEXT NOT NULL DEFAULT 'ready', -- ready | ok | restricted | failed
  last_note TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (kind, value)
);
CREATE INDEX finder_targets_active ON finder_targets(kind, active);

-- Search phrases for Google Events, Facebook, LinkedIn and TikTok.
CREATE TABLE finder_queries (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL,                    -- google_events | facebook | linkedin | tiktok
  query_text TEXT NOT NULL,                 -- what is searched; an owner's phrase is stored as typed
  label TEXT,                               -- plain-English name of a built-in search; NULL = show query_text
  area TEXT,
  options TEXT,                             -- JSON the scraper needs for a built-in search: group, kind, role, segment
  active INTEGER NOT NULL DEFAULT 1,
  last_run_at TEXT,                         -- the longest-unsearched phrases go first
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (channel, query_text, area)
);
CREATE INDEX finder_queries_active ON finder_queries(channel, active);

-- Searches used each month. No row for a month = nothing reported yet.
CREATE TABLE usage_monthly (
  month_key TEXT NOT NULL,                  -- YYYY-MM
  meter TEXT NOT NULL,                      -- brave_searches | serpapi_searches | ai_calls
  used INTEGER NOT NULL DEFAULT 0,
  monthly_cap INTEGER NOT NULL DEFAULT 900,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (month_key, meter)
);

INSERT INTO finder_jobs (id, label, description, group_name, runner, enabled, schedule_label, state, sort_order, updated_at) VALUES
  ('eventeny-sweep', 'Vendor Applications (Eventeny)', 'Finds fairs and festivals actively looking for food vendors in NJ, NY, PA, CT, DE and FL.', 'portals', 'github', 0, 'Sunday mornings', '{"last_id":60603}', 10, datetime('now')),
  ('web-sites', 'Saved Websites & Town Calendars', 'Checks your saved festival, brewery, farm, venue and town calendar links.', 'portals', 'github', 0, 'Sunday mornings', NULL, 20, datetime('now')),
  ('google-events', 'Google Local Events', 'Searches Google''s event listings for festivals, fairs and shows in your areas.', 'portals', 'github', 0, 'Sunday mornings', NULL, 30, datetime('now')),
  ('fb-search', 'Facebook Public Search', 'Finds public Facebook events and "vendors wanted" posts without signing in.', 'social', 'github', 0, 'Monday mornings', NULL, 40, datetime('now')),
  ('li-search', 'LinkedIn Post Search', 'Finds public LinkedIn posts asking for food trucks, and the people who book them.', 'social', 'github', 0, 'Monday mornings', NULL, 50, datetime('now')),
  ('tt-search', 'TikTok New Account Finder', 'Finds new local event and food-truck TikTok accounts to watch.', 'social', 'github', 0, 'Monday mornings', NULL, 60, datetime('now')),
  ('refine-new', 'Research New Leads', 'Reads each new lead''s own website for contacts, vendor fees and crowd size.', 'research', 'github', 0, 'Monday middays', NULL, 70, datetime('now')),
  ('li-refine', 'Find Decision-Makers (LinkedIn)', 'Finds who approves food vendors for leads missing a named contact.', 'research', 'github', 0, 'Monday afternoons', NULL, 80, datetime('now')),
  ('mac-instagram', 'Instagram Watched Accounts', 'Your Mac downloads the accounts you watch; Claude reads the flyers and sends the leads.', 'mac', 'mac', 1, 'Saturday 10 AM and Monday 9:10 AM', NULL, 90, datetime('now')),
  ('mac-tiktok', 'TikTok Watched Accounts', 'Your Mac downloads the accounts you watch; Claude reads the captions and sends the leads.', 'mac', 'mac', 1, 'Saturday 10 AM and Monday 9:40 AM', NULL, 100, datetime('now'));
