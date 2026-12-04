-- Lead refinement: when each lead was last researched in depth, and each refinement run.

ALTER TABLE opportunities ADD COLUMN refined_at TEXT;   -- NULL = never refined ("new" for the Refine button)
CREATE INDEX opportunities_refined ON opportunities(refined_at);

CREATE TABLE refine_runs (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,               -- new | all
  status TEXT NOT NULL,              -- requested | running | done | failed
  requested_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  requested_at TEXT NOT NULL,
  started_at TEXT,
  finished_at TEXT,
  leads_total INTEGER,
  leads_refined INTEGER NOT NULL DEFAULT 0,
  searches_used INTEGER NOT NULL DEFAULT 0,
  message TEXT
);
CREATE INDEX refine_runs_requested ON refine_runs(requested_at);
