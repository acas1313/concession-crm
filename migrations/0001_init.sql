-- Concession CRM, first schema.
-- Ids are UUID text so imports can create linked rows in one batch.
-- Dates are ISO text (YYYY-MM-DD); timestamps are ISO UTC.
-- Every scraped table carries its evidence: source_url, retrieved_at and
-- verification ('verified' | 'estimated' | 'unknown'). Unknown stays NULL.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,            -- lowercase letters and digits only, for duplicate matching
  website TEXT,
  domain TEXT,                       -- normalized website domain; NULL for shared hosts (facebook.com etc.)
  segment TEXT NOT NULL DEFAULT 'other',
  phone TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  lat REAL,
  lng REAL,
  instagram TEXT,
  facebook TEXT,
  notes TEXT,
  source TEXT,
  source_id TEXT,
  source_url TEXT,
  retrieved_at TEXT,
  verification TEXT NOT NULL DEFAULT 'unknown',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX companies_domain ON companies(domain) WHERE domain IS NOT NULL;
CREATE UNIQUE INDEX companies_source ON companies(source, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX companies_name_key ON companies(name_key);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT,
  role TEXT,
  email TEXT,                        -- lowercase
  phone TEXT,
  opted_out INTEGER NOT NULL DEFAULT 0,
  source_url TEXT,
  retrieved_at TEXT,
  verification TEXT NOT NULL DEFAULT 'unknown',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX contacts_email ON contacts(email) WHERE email IS NOT NULL;
CREATE INDEX contacts_company ON contacts(company_id);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  recurrence TEXT,                   -- free text: "annual", "every Saturday"
  hours TEXT,
  venue TEXT,
  city TEXT,
  state TEXT,
  lat REAL,
  lng REAL,
  attendance INTEGER,
  website TEXT,
  source TEXT,
  source_id TEXT,
  source_url TEXT,
  retrieved_at TEXT,
  verification TEXT NOT NULL DEFAULT 'unknown',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX events_source ON events(source, source_id) WHERE source_id IS NOT NULL;
CREATE INDEX events_company ON events(company_id);
CREATE INDEX events_start ON events(start_date);

CREATE TABLE opportunities (
  id TEXT PRIMARY KEY,
  company_id TEXT REFERENCES companies(id) ON DELETE SET NULL,
  event_id TEXT REFERENCES events(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  segment TEXT NOT NULL DEFAULT 'other',
  territory TEXT,                    -- local | regional | extended | national
  distance_miles REAL,
  stage TEXT NOT NULL DEFAULT 'new',
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  next_action TEXT,
  next_action_date TEXT,
  ratings TEXT NOT NULL DEFAULT '{}',-- JSON: criterion key -> 0..10; missing = not rated
  score REAL,                        -- 0..100 from rated criteria; NULL until something is rated
  tier TEXT,                         -- A | B | C | D
  confidence TEXT,                   -- low | medium | high
  score_note TEXT,
  application_url TEXT,
  application_opens TEXT,
  application_deadline TEXT,
  application_status TEXT,           -- not_started | drafting | submitted | accepted | declined
  vendor_fee REAL,
  est_revenue REAL,
  est_cost REAL,
  notes TEXT,
  source_url TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX opportunities_stage ON opportunities(stage);
CREATE INDEX opportunities_company ON opportunities(company_id);
CREATE INDEX opportunities_event ON opportunities(event_id);
CREATE INDEX opportunities_next ON opportunities(next_action_date);
CREATE INDEX opportunities_deadline ON opportunities(application_deadline);

-- One timeline for everything that happens: notes, calls, emails out and in,
-- stage changes, edits and imports. Also the audit history.
CREATE TABLE activities (
  id TEXT PRIMARY KEY,
  opportunity_id TEXT REFERENCES opportunities(id) ON DELETE CASCADE,
  company_id TEXT REFERENCES companies(id) ON DELETE CASCADE,
  contact_id TEXT REFERENCES contacts(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,                -- note | call | email_out | email_in | stage | edit | import
  status TEXT,                       -- email_out only: draft | approved | sent | discarded
  subject TEXT,
  body TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX activities_opportunity ON activities(opportunity_id, created_at);
CREATE INDEX activities_company ON activities(company_id, created_at);
CREATE INDEX activities_created ON activities(created_at);
CREATE INDEX activities_drafts ON activities(status) WHERE status = 'draft';

-- Every import, so skipped and failed records are visible instead of silently dropped.
CREATE TABLE import_runs (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  received INTEGER NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  failed INTEGER NOT NULL,
  errors TEXT NOT NULL DEFAULT '[]', -- JSON: [{ index, error }]
  created_at TEXT NOT NULL
);
