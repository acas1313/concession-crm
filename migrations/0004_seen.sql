-- When an owner first opened a lead's page. Empty = a new lead nobody has looked at yet:
-- it gets a NEW badge, a section on Today and a "Not opened yet" filter on the pipeline.
ALTER TABLE opportunities ADD COLUMN seen_at TEXT;
-- Leads that existed before this change count as already seen.
UPDATE opportunities SET seen_at = created_at;
