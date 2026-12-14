-- Facebook lookups are now 100% our own code: no Apify. The scrape checklist's Facebook row says how it works now.
-- Watched Pages (membership_status 'watching') are read by searching their address through the same web-search APIs.
UPDATE scrape_sources
SET method = 'Facebook board (Settings → Facebook): one-tap searches by area (Local, NJ, NYC, Long Island, PA, CT, DE, FL, national EDM), group tracker, Quick-Paste. Automated public-only lookups: scraper fb-search (Brave / Google / SerpApi search APIs, rotating weekly, watched Pages, then the organizer''s own website)',
    status = 'partial', updated_at = datetime('now')
WHERE rank = 1;
