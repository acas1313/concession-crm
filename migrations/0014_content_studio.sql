-- Numbered 0014: 0011 to 0013 are the Lead Finder migrations.
-- Content Studio (docs/CONTENT_STUDIO.md): accounts we study for content ideas, the posts MediaDock
-- downloads from them, cached AI Studio outputs, brand pillars and the filming queue / posting roadmaps.
-- Nothing here is a lead. An account reaches the lead pipeline only when an owner ticks "Also track for leads".
CREATE TABLE content_accounts (
  id TEXT PRIMARY KEY,
  platform TEXT NOT NULL,                    -- tiktok | instagram | youtube
  handle TEXT NOT NULL,                      -- lowercase without @
  display_name TEXT,
  profile_url TEXT,
  category TEXT NOT NULL DEFAULT 'food_truck_general',
  -- competitor_new_american | competitor_pizza | competitor_drinks | food_truck_general | festival_rave | local_foodie | wedding_catering | viral_food_style | own_brand
  is_own_brand INTEGER NOT NULL DEFAULT 0,   -- 1 = your brand account (used for "Compare against my published content")
  track_for_content INTEGER NOT NULL DEFAULT 1,
  also_track_for_leads INTEGER NOT NULL DEFAULT 0, -- crossover bridge to Lead Finder
  in_mediadock INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  follower_count INTEGER,
  size_tier TEXT DEFAULT 'unknown',          -- nano (<10k) | micro (10k-50k) | mid (50k-250k) | major (250k+) | unknown
  median_views INTEGER,                      -- recomputed when >= 5 posts exist
  avg_engagement_rate REAL,
  post_count INTEGER NOT NULL DEFAULT 0,
  last_synced_at TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual',      -- manual | content-discover (suggested by the scraper's search; starts inactive)
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (platform, handle)
);
CREATE INDEX content_accounts_active ON content_accounts(active, platform);
CREATE INDEX content_accounts_tier ON content_accounts(size_tier, is_own_brand);

-- Category 11 (Growth): Account-level follower, median view & engagement history over time.
CREATE TABLE content_account_snapshots (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES content_accounts(id) ON DELETE CASCADE,
  snapshot_date TEXT NOT NULL,               -- YYYY-MM-DD
  follower_count INTEGER,
  median_views INTEGER,
  avg_engagement_rate REAL,
  post_count INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE (account_id, snapshot_date)
);
CREATE INDEX content_account_snapshots_acct ON content_account_snapshots(account_id, snapshot_date DESC);

-- Categories 1-10: Structured viral content library. Unknown fields stay NULL.
CREATE TABLE content_posts (
  id TEXT PRIMARY KEY,
  account_id TEXT REFERENCES content_accounts(id) ON DELETE SET NULL,
  platform TEXT NOT NULL,                    -- tiktok | instagram | youtube
  external_id TEXT NOT NULL,
  post_url TEXT NOT NULL UNIQUE,
  creator_handle TEXT NOT NULL,
  creator_followers_at_import INTEGER,       -- snapshot of follower count for accurate small-account outlier math

  -- 2. Content format
  media_kind TEXT,                           -- reel | tiktok_video | carousel | photo | story | short (NULL = unknown)

  -- 3. Timing
  posted_at TEXT,                            -- YYYY-MM-DD (or full ISO timestamp)
  posted_time TEXT,                          -- HH:MM (America/New_York when known; NULL if unknown)
  posted_dow TEXT,                           -- Mon | Tue | Wed | Thu | Fri | Sat | Sun

  -- Raw media references (no heavy video blobs in D1)
  thumbnail_url TEXT,
  local_file_hint TEXT,
  transcript TEXT,                           -- MediaDock .vtt captions (untrusted data)

  -- 1. Performance & Small-Account-First Outlier Scoring
  views INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saves INTEGER,
  metrics_at TEXT,
  views_to_followers REAL,                   -- views / follower_count (e.g., 200k / 3k = 66.7x)
  views_to_median REAL,                      -- views / creator median_views (NULL if < 5 posts)
  likes_to_median REAL,                      -- photos and carousels show no views: likes / creator's median likes (only when views are unknown)
  outlier_score REAL,                        -- blended 0-100 score, the default sort (src/lib/content-score.ts)
  score_parts TEXT,                          -- JSON: what each part added to the score
  is_small_breakout INTEGER NOT NULL DEFAULT 0, -- 1 when followers < 50k AND views_to_followers >= 5.0
  save_rate REAL,                            -- saves / views (%)
  saves_per_like REAL,                       -- saves / likes (%)
  share_rate REAL,                           -- shares / views (%)
  engagement_rate REAL,                      -- (likes+comments+shares+saves) / views (%)

  -- 4. Video structure
  duration_sec INTEGER,
  hook_text TEXT,
  hook_type TEXT,                            -- visual_pull_pour | numbers_transparency | rush_pov | festival_energy | local_callout | question_hot_take | before_after
  transitions TEXT,                          -- quick_cuts | match_cut | speed_ramp | single_take | text_reveal
  pacing TEXT,                               -- fast | medium | slow_asmr

  -- 5. Visual identity
  visual_colors TEXT,
  visual_typography TEXT,
  visual_lighting TEXT,                      -- daylight | golden_hour | night_neon | indoor_warm | mixed
  camera_angles TEXT,

  -- 6. Audio
  audio_type TEXT,                           -- trending_sound | voiceover | asmr_natural | music_only | voiceover_plus_music
  music_genre TEXT,
  sound_name TEXT,
  is_trending_audio INTEGER,                 -- 1 | 0 | NULL

  -- 7. Copywriting
  caption TEXT,
  keywords_json TEXT,                        -- JSON list; NULL = not read yet
  hashtags_json TEXT,                        -- JSON list; NULL = not read yet
  cta_type TEXT,                             -- comment | tag_friend | link_in_bio | dm_keyword | save | visit_location | none
  cta_text TEXT,

  -- 8. Subject matter
  subject_matter TEXT,                       -- food_prep | events_festivals | customer_reactions | storytelling | trailer_setup | catering_wedding | menu_showcase | local_promo
  content_style TEXT,                        -- asmr_sensory | fast_montage | talking_head | bts_vlog | text_hook | customer_reaction | carousel
  product_focus TEXT,                        -- new_american | pizza | slushy | combo | trailer_bts | crowd_event | catering_wedding

  -- 9. Promotions
  promo_type TEXT,                           -- NULL (not read yet) | none | discount | collaboration | giveaway | limited_drop | bundle
  promo_details TEXT,

  -- 10. Audience sentiment (strictly NULL when comments aren't collected)
  top_comments TEXT,                         -- pasted or collected comments (untrusted data); the source for the three fields below
  sentiment_positive TEXT,
  sentiment_complaints TEXT,
  audience_faqs TEXT,

  -- Synthesis & workflow
  why_it_worked TEXT,
  adaptation_idea TEXT,
  ai_analyzed_at TEXT,
  starred INTEGER NOT NULL DEFAULT 0,        -- Saved to inspiration library (Swipe File)
  owner_notes TEXT,
  source TEXT NOT NULL DEFAULT 'mediadock',  -- mediadock | quick-paste | search
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (platform, external_id)
);
CREATE INDEX content_posts_outlier ON content_posts(outlier_score DESC);
CREATE INDEX content_posts_vtf ON content_posts(views_to_followers DESC);
CREATE INDEX content_posts_small_breakout ON content_posts(is_small_breakout, outlier_score DESC);
CREATE INDEX content_posts_account ON content_posts(account_id, posted_at DESC);
CREATE INDEX content_posts_filters ON content_posts(platform, media_kind, subject_matter, product_focus, promo_type);
CREATE INDEX content_posts_timing ON content_posts(posted_dow, posted_time);
CREATE INDEX content_posts_starred ON content_posts(starred) WHERE starred = 1;

-- Cached per-post AI Studio outputs (keeps content_posts clean and prevents re-running AI for the same action).
CREATE TABLE content_post_outputs (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  action_kind TEXT NOT NULL,
  -- analyze_performance | extract_structure | successful_elements | adapt_brand | original_script | storyboard | shot_list | compare_own
  output_text TEXT NOT NULL,
  model TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (post_id, action_kind)
);
CREATE INDEX content_post_outputs_post ON content_post_outputs(post_id);

-- Category 11 (Growth): Post-level velocity snapshots (appended when MediaDock refreshes stats.csv).
CREATE TABLE content_post_snapshots (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES content_posts(id) ON DELETE CASCADE,
  snapshot_date TEXT NOT NULL,               -- YYYY-MM-DD
  views INTEGER,
  likes INTEGER,
  comments INTEGER,
  shares INTEGER,
  saves INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE (post_id, snapshot_date)
);
CREATE INDEX content_post_snapshots_post ON content_post_snapshots(post_id, snapshot_date DESC);

CREATE TABLE content_pillars (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  target_pct INTEGER NOT NULL DEFAULT 20,
  description TEXT NOT NULL,
  example_angles TEXT,
  sort_order INTEGER NOT NULL DEFAULT 50,
  updated_at TEXT NOT NULL
);

CREATE TABLE content_roadmaps (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  goal TEXT NOT NULL,                        -- steady_growth | festival_blitz | local_popup | catering_wedding | brand_launch | promo_collab
  posts_per_week INTEGER NOT NULL DEFAULT 4,
  weeks INTEGER NOT NULL DEFAULT 2,
  platforms TEXT NOT NULL DEFAULT 'both',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);

-- Holds both standalone Production Queue items (roadmap_id NULL) and Roadmap items.
CREATE TABLE content_roadmap_items (
  id TEXT PRIMARY KEY,
  roadmap_id TEXT REFERENCES content_roadmaps(id) ON DELETE CASCADE,
  target_date TEXT,
  target_time TEXT,
  platform TEXT NOT NULL DEFAULT 'both',
  media_kind TEXT DEFAULT 'reel',            -- reel | tiktok_video | carousel | photo | story
  pillar_id TEXT REFERENCES content_pillars(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  subject_matter TEXT,
  content_style TEXT,
  promo_type TEXT DEFAULT 'none',
  audio_cue TEXT,
  visual_cue TEXT,
  hook_draft TEXT,
  script_draft TEXT,                         -- auto-populated from content_post_outputs if generated!
  storyboard_draft TEXT,                     -- auto-populated from content_post_outputs if generated!
  shot_list TEXT,                            -- auto-populated from content_post_outputs if generated!
  caption_draft TEXT,
  cta_draft TEXT,
  hashtags TEXT,
  inspiration_post_ids TEXT DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'idea',       -- idea | to_film | filmed | ready | posted | skipped
  published_url TEXT,
  own_views INTEGER,
  own_likes INTEGER,
  own_saves INTEGER,
  owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  sort_order INTEGER NOT NULL DEFAULT 10,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX content_roadmap_items_plan ON content_roadmap_items(roadmap_id, sort_order);
CREATE INDEX content_roadmap_items_status ON content_roadmap_items(status, target_date);

-- Pre-seed the 5 brand content pillars for a New American food trailer (pizza is secondary).
INSERT INTO content_pillars (id, name, target_pct, description, example_angles, sort_order, updated_at) VALUES
  ('pillar-sensory', 'Sensory Food Craving', 30, 'Close-up, mouth-watering shots that stop scrolling in the first second.', 'Searing and plating New American dishes, sauce pours, first-bite crunch, cheese pulls, slushy swirls.', 10, datetime('now')),
  ('pillar-energy', 'Festival, Rave & Late-Night Vibes', 25, 'High-energy crowd atmosphere that makes your trailer look like the spot to be.', 'Glowing trailer at midnight, bass-drop edits, hungry crowd reactions, after-party rush.', 20, datetime('now')),
  ('pillar-bts', 'Behind-the-Scenes & Founder Story', 20, 'Real-life prep, operations, and transparent numbers that earn saves and follows.', 'Prepping for 500 covers, trailer setup timelapse, how we handle a 10 PM rush, equipment tours.', 30, datetime('now')),
  ('pillar-local', 'Local Event & Where-to-Find-Us', 15, 'Geo-targeted announcements driving real foot traffic in NJ, NYC, PA and FL.', 'Weekend schedule carousels, "Catch us at [Brewery/Festival] Saturday!", city callouts.', 40, datetime('now')),
  ('pillar-catering', 'Weddings, Breweries & Private Catering', 10, 'Social proof that turns viewers into high-margin private booking inquiries.', 'Late-night wedding food drops, corporate lunch lines, brewery Friday pop-up recaps.', 50, datetime('now'));
