-- LinkedIn (docs/LINKEDIN.md): profile and company-page links, whether a contact approves vendors,
-- when a company was last looked up on LinkedIn, posts the weekly search found, and Florida as its own area.

ALTER TABLE companies ADD COLUMN linkedin TEXT;            -- https://www.linkedin.com/company/<slug>/
ALTER TABLE companies ADD COLUMN linkedin_checked_at TEXT; -- set by the scraper's li-refine; NULL = never looked up
ALTER TABLE contacts ADD COLUMN linkedin TEXT;             -- https://www.linkedin.com/in/<slug>/
-- Whether this person approves food vendors: approver | influencer | general | unknown.
-- Worked out from the job title by fixed rules (src/lib/linkedin.ts); an owner can change it.
ALTER TABLE contacts ADD COLUMN authority TEXT NOT NULL DEFAULT 'unknown';
CREATE UNIQUE INDEX contacts_linkedin ON contacts(linkedin) WHERE linkedin IS NOT NULL;

-- Public LinkedIn posts the scraper's li-search found (Google only shows a snippet, so who is asking
-- isn't known). They wait on the LinkedIn board for an owner to open, paste (Quick-Paste) or dismiss.
-- status: new | added | dismissed
CREATE TABLE li_found_posts (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  title TEXT,
  snippet TEXT,
  author TEXT,
  city TEXT,
  state TEXT,
  start_date TEXT,
  query TEXT,
  source TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'new',
  opportunity_id TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  found_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX li_found_posts_status ON li_found_posts(status, found_at);

-- Florida is a target market of its own (LINKEDIN_CRM_PLAN option B): its leads get the "florida" area
-- instead of "national". Where the trailer would go is the event's state, else the company's.
UPDATE opportunities SET territory = 'florida'
WHERE COALESCE((SELECT e.state FROM events e WHERE e.id = opportunities.event_id),
               (SELECT c.state FROM companies c WHERE c.id = opportunities.company_id)) = 'FL';

-- The scrape checklist's LinkedIn row.
UPDATE scrape_sources
SET method = 'LinkedIn board (Settings → LinkedIn): segment-aware one-tap searches, saved title × state searches, Quick-Paste of a profile or post. Automated public-only lookups: scraper li-refine (decision-makers for leads already in the CRM) and li-search (weekly posts and people through Google). Never logs in to LinkedIn',
    cost = 'Free (SerpApi free plan); optional Hunter / Apify',
    status = 'partial', updated_at = datetime('now')
WHERE rank = 2;
