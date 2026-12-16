-- Event sites tab of Lead Finder (docs/LEAD_FINDER.md): one job per ticket or festival site, read through web searches only.
-- Their phrases live in finder_queries with the site's id as the channel: dice | eventbrite | ra | edmtrain | festivalnet | partiful |
-- allevents | musicfestivalwizard | fairsandfestivals. All weekly runs start switched off, like the others.

INSERT OR IGNORE INTO finder_jobs (id, label, description, group_name, runner, enabled, schedule_label, sort_order, updated_at) VALUES
  ('site-dice', 'DICE', 'Raves, club nights and the venues that host them.', 'sites', 'github', 0, 'Sunday mornings', 31, datetime('now')),
  ('site-eventbrite', 'Eventbrite', 'Food truck festivals, street fairs, night markets and calls for vendors.', 'sites', 'github', 0, 'Sunday mornings', 32, datetime('now')),
  ('site-ra', 'Resident Advisor', 'Electronic music events, festivals and the venues behind them.', 'sites', 'github', 0, 'Sunday mornings', 33, datetime('now')),
  ('site-edmtrain', 'EDMTrain', 'EDM shows and festivals, with their venues.', 'sites', 'github', 0, 'Sunday mornings', 34, datetime('now')),
  ('site-festivalnet', 'FestivalNet', 'Fairs, food festivals and music festivals by state.', 'sites', 'github', 0, 'Sunday mornings', 35, datetime('now')),
  ('site-partiful', 'Partiful', 'Smaller parties, raves and markets.', 'sites', 'github', 0, 'Sunday mornings', 36, datetime('now')),
  ('site-allevents', 'AllEvents', 'Local food truck festivals, fairs and carnivals.', 'sites', 'github', 0, 'Sunday mornings', 37, datetime('now')),
  ('site-musicfestivalwizard', 'Music Festival Wizard', 'Music festivals, with dates and places.', 'sites', 'github', 0, 'Sunday mornings', 38, datetime('now')),
  ('site-fairsandfestivals', 'Fairs and Festivals', 'Craft fairs, street fairs and town festivals by state.', 'sites', 'github', 0, 'Sunday mornings', 39, datetime('now'));

INSERT OR IGNORE INTO finder_queries (id, channel, query_text, area, created_at, updated_at) VALUES
  ('seed-s-101', 'dice', 'Brooklyn rave', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-102', 'dice', 'Knockdown Center New York', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-103', 'dice', 'New York techno house', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-104', 'dice', 'New Jersey festival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-105', 'dice', 'Philadelphia DJ', 'pa', datetime('now'), datetime('now')),
  ('seed-s-201', 'eventbrite', 'New Jersey food truck festival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-202', 'eventbrite', 'New Jersey street fair', 'nj', datetime('now'), datetime('now')),
  ('seed-s-203', 'eventbrite', 'New Jersey vendors wanted', 'nj', datetime('now'), datetime('now')),
  ('seed-s-204', 'eventbrite', 'New York night market', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-205', 'eventbrite', 'Pennsylvania food truck festival', 'pa', datetime('now'), datetime('now')),
  ('seed-s-206', 'eventbrite', 'Connecticut food truck festival', 'ct', datetime('now'), datetime('now')),
  ('seed-s-301', 'ra', 'New York', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-302', 'ra', 'New Jersey', 'nj', datetime('now'), datetime('now')),
  ('seed-s-303', 'ra', 'Philadelphia', 'pa', datetime('now'), datetime('now')),
  ('seed-s-304', 'ra', 'Miami', 'fl', datetime('now'), datetime('now')),
  ('seed-s-305', 'ra', 'outdoor festival', 'edm', datetime('now'), datetime('now')),
  ('seed-s-401', 'edmtrain', 'New York', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-402', 'edmtrain', 'Atlantic City', 'nj', datetime('now'), datetime('now')),
  ('seed-s-403', 'edmtrain', 'Philadelphia', 'pa', datetime('now'), datetime('now')),
  ('seed-s-404', 'edmtrain', 'Miami', 'fl', datetime('now'), datetime('now')),
  ('seed-s-405', 'edmtrain', 'festival', 'edm', datetime('now'), datetime('now')),
  ('seed-s-501', 'festivalnet', 'New Jersey food festival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-502', 'festivalnet', 'New Jersey music festival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-503', 'festivalnet', 'New York street fair', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-504', 'festivalnet', 'Pennsylvania festival', 'pa', datetime('now'), datetime('now')),
  ('seed-s-505', 'festivalnet', 'Connecticut festival', 'ct', datetime('now'), datetime('now')),
  ('seed-s-601', 'partiful', 'Brooklyn rave', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-602', 'partiful', 'New York market', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-603', 'partiful', 'New York block party', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-604', 'partiful', 'Philadelphia festival', 'pa', datetime('now'), datetime('now')),
  ('seed-s-701', 'allevents', 'New Jersey food truck festival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-702', 'allevents', 'New Jersey carnival', 'nj', datetime('now'), datetime('now')),
  ('seed-s-703', 'allevents', 'New Jersey street fair', 'nj', datetime('now'), datetime('now')),
  ('seed-s-704', 'allevents', 'Pennsylvania food truck festival', 'pa', datetime('now'), datetime('now')),
  ('seed-s-801', 'musicfestivalwizard', 'New Jersey', 'nj', datetime('now'), datetime('now')),
  ('seed-s-802', 'musicfestivalwizard', 'New York', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-803', 'musicfestivalwizard', 'Pennsylvania', 'pa', datetime('now'), datetime('now')),
  ('seed-s-804', 'musicfestivalwizard', 'Florida', 'fl', datetime('now'), datetime('now')),
  ('seed-s-805', 'musicfestivalwizard', 'electronic music festival', 'edm', datetime('now'), datetime('now')),
  ('seed-s-901', 'fairsandfestivals', 'New Jersey', 'nj', datetime('now'), datetime('now')),
  ('seed-s-902', 'fairsandfestivals', 'New York', 'nyc', datetime('now'), datetime('now')),
  ('seed-s-903', 'fairsandfestivals', 'Pennsylvania', 'pa', datetime('now'), datetime('now')),
  ('seed-s-904', 'fairsandfestivals', 'Connecticut', 'ct', datetime('now'), datetime('now'));

-- The checklist says how these are covered now. A row an owner already moved on is left alone.
UPDATE scrape_sources SET method = 'Lead Finder, Event sites tab: read from web search results, the sites themselves are never opened', status = 'partial', updated_at = datetime('now')
  WHERE (rank = 4 AND status = 'manual') OR (rank IN (9, 18, 25, 32, 39) AND status = 'todo');
