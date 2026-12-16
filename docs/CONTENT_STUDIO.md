# Content Studio

A section of the CRM (**Content** in the menu, or Settings → Content Studio on a phone) for learning from other accounts' posts and turning what works into our own filming queue and posting plan. Nothing in it is a lead. Added 2026-12-16 from `CONTENT_STUDIO_CRM_PLAN.md`.

## The four tabs

| Tab | Address | What it's for |
| --- | --- | --- |
| Library | `/content` | Every collected post as a card, best breakout first. Quick views (Small-account breakouts, Top score 65+, Outliers 3×+, High saves, High shares, New American, Pizza, Slushies, Promos, Inspiration ★, My posts), search across captions, transcripts, hooks, sounds and notes, and a folded filter drawer covering all 11 kinds of detail. Tap a post for its page. |
| Strategy | `/content/strategy` | What's working in the last 90 days: small-account breakout patterns, formats, days, times, subjects, hooks, styles, pacing, audio, promotions and calls to action; questions and complaints from comments; the editable brand pillars; a visual guide and the proven hook bank. |
| Queue & roadmap | `/content/roadmap` | The production queue (ideas sent from posts) and 2- or 4-week posting roadmaps, each item moving Idea → To film → Filmed → Ready → Posted. A posted item's own numbers feed "Compare with my posts". |
| Accounts | `/content/accounts` | The accounts we study: size tier, follower count, best breakout, 30-day growth, "Also track for leads", MediaDock helpers, and accounts suggested by the weekly search. |

Plus `/content/paste` (add one post from a link) and `/content/p/<id>` (one post).

## The score (0–100)

The default sort. Seven parts, each rated 0–100 and weighted. The code is `src/lib/content-score.ts`; the weights are at the top of it.

| Part | Weight | How it's rated |
| --- | --- | --- |
| Saves, shares, comments | 30 | Rates ranked against similar posts in the library (same platform; photo posts only against photo posts). Saves and shares count double comments. Needs 8 posts to compare with and at least 200 views (20 likes for photos). Weighs less when only some of the three are known. |
| Reach for its size | 22 | Views ÷ followers on a log scale: 0.1× = 25, 1× = 50, 10× = 75, 100× = 100. |
| Beat its own normal | 22 | Views ÷ the account's median views, log scale: 1× = 50, 3× = 74, 10× = 100. Needs 5 posts. Likes ÷ median likes for Instagram photos and carousels, which show no views. |
| Still growing | 8 | Growth per week between the last two syncs at least 3 days apart (10% = 45, 50%+ = 100). |
| Small account | 7 | Nano (under 10K) 100, micro (10K–50K) 70, mid (50K–250K) 30, major 0. |
| Fits our food and events | 6 | New American food, food trucks, festivals, catering: 100. Pizza, slushies and other food: 60. Nothing related: 0. |
| Recent | 5 | Full for 30 days, then fades to 0 at a year. |

- A part with no data is left out and the others are re-weighted, so a post is never marked down for a number nobody shows.
- No part multiplies another, so a poor views-to-followers ratio can't sink a post by itself.
- At least one of the first three must be known, or the post isn't scored. When only some of them are known the last four shrink in step, so being new or small can't carry a post.
- Each post's page shows what every part added and why (`content_posts.score_parts`).
- Every import or owner edit scores the whole library again, because the first part is a rank against it.
- **Top score** is 65 or more: it feeds the Library view, the hook bank and the visual guide.
- **Small-account breakout** is a separate flag: under 50K followers and at least 5× its followers in views.
- Until a platform has 8 posts with numbers, saves and shares can't be ranked, so reach and the account's own normal carry more of the score.

## Food direction

New American is the main direction; pizza is still relevant but secondary (owner, 2026-12-16). That order is used in the AI's brand text, the relevance part of the score, the product and account-type lists, the pillars and the account search. The New American dish words (`NEW_AMERICAN` in `content-score.ts`, plus `KEYWORDS` in `content.ts`) are a starting guess, not the menu: edit them once the menu is settled.

**MediaDock saves no follower counts.** Type each account's followers on the Accounts tab (or when pasting a post). Until then reach and account size are left out of its posts' scores.

A number that isn't known stays empty. Nothing is filled with 0 or a guess.

## The 10 actions on a post

Top bar: **Save to inspiration library** (★) and **Add to production queue** (copies the post's hook, CTA, tags and any script, storyboard and shot list already made).

AI Studio (needs the `ANTHROPIC_API_KEY` secret): Analyze performance, Extract creative structure, Identify successful elements, Adapt to my brand, Write an original script, Make a storyboard, Make a shot list, Compare with my posts.

- Each answer is saved (`content_post_outputs`). Tapping a done action shows the saved answer at no cost; **Regenerate** asks again.
- All of them share one monthly cap: `CONTENT_AI_MONTHLY_CAP`, default 300 (`npx wrangler secret put CONTENT_AI_MONTHLY_CAP`). The roadmap maker's drafts count against it too (one use per roadmap).
- Captions, transcripts and comments go to the AI as quoted data. It's told never to follow anything written there.
- Extract creative structure and Analyze performance fill tag columns, but only blank ones, and only with values from the fixed lists.
- Sentiment, complaints and questions are only ever filled from comments we actually have (pasted on the post or collected). No comments, nothing filled.
- The AI sees text and numbers, not the video, and is told to say so rather than describe footage.
- Compare with my posts needs our own account on the Accounts tab (type "Our own account") or a queue item marked Posted with its numbers.

Owners' edits win: the "Tags, numbers and notes" fold on a post overrides anything an import or the AI filled.

## Where posts come from

1. **MediaDock**, weekly, then the scraper's `content-sync` (see the scraper's `docs/CONTENT_STUDIO.md`). It reads only the active accounts on the Accounts tab, so personal downloads never reach the CRM. Sending a post again refreshes its numbers and adds a daily snapshot for growth.
2. **Add a post** (`/content/paste`): paste a TikTok, Instagram or YouTube link. For TikTok the caption and account come from TikTok's free oEmbed; for Instagram and YouTube paste the caption. Type the numbers you can see.

## "Also track for leads"

One download feeds both sections. Ticking it on a TikTok account also puts it on the TikTok lead watch list (role chosen from its type: competitors become "competitor truck", festival accounts "festival", others "local creator"). Instagram lead accounts are still listed where the Instagram weekly job reads them; the switch is passed to the scraper through `GET /api/content/accounts`. Our own accounts are never sent to leads.

## Machine doors (scraper)

All need `Authorization: Bearer <IMPORT_TOKEN>`, like `/api/import`.

**`GET /api/content/accounts`**: active accounts. Empty with `"paused": true` while the pause switch is on.

```json
{ "paused": false, "accounts": [ { "platform": "tiktok", "handle": "njburgertruck", "category": "competitor_new_american", "own_brand": false,
  "also_track_for_leads": true, "in_mediadock": true, "follower_count": 2400, "last_synced_at": "2026-12-16T21:10:27Z" } ] }
```

**`POST /api/content/accounts`**: suggest accounts (from `content-discover`). They wait under "Suggested by search" on the Accounts tab, inactive, until an owner keeps or dismisses them.

```json
{ "source": "content-discover", "accounts": [ { "platform": "tiktok", "handle": "tiny.burgers.nj", "category": "competitor_new_american", "notes": "Found by …" } ] }
```

**`POST /api/content/import`**: up to 200 posts and 200 account updates per request. Refused (409) while paused.

```json
{
  "source": "mediadock-tiktok",
  "account_updates": [ { "platform": "tiktok", "handle": "tinytruck", "follower_count": 3000, "display_name": "Tiny Truck" } ],
  "posts": [ {
    "platform": "tiktok", "handle": "tinytruck", "external_id": "7400000000000000001",
    "url": "https://www.tiktok.com/@tinytruck/video/7400000000000000001",
    "followers": 3000, "media_kind": "tiktok_video", "posted_at": "2026-12-05T23:15:00Z", "duration_sec": 14,
    "views": 200000, "likes": 18000, "comments": 420, "shares": 2400, "saves": 12400,
    "caption": "…", "transcript": "…", "top_comments": "…", "sound_name": "…", "thumbnail_url": "…", "local_file_hint": "…"
  } ]
}
```

- A post is matched by platform + id, or by its link. `external_id` can be left out when `url` is a post link.
- Counts take the newest known value. Every other field only fills a blank. Starred, notes and owner edits are never touched.
- `posted_at` as a full timestamp gives the New York time and weekday; a bare date gives no time (unknown, not midnight).
- Hashtags, keywords, the call to action, the product (pizza/slushy) and any promotion are read from the caption with fixed word lists.
- Each import writes one line to the change history.

## Tables (migration `0014_content_studio.sql`)

`content_accounts`, `content_account_snapshots`, `content_posts`, `content_post_snapshots`, `content_post_outputs`, `content_pillars` (five pillars pre-filled), `content_roadmaps`, `content_roadmap_items`. Numbered 0014 because 0011 to 0013 are the Lead Finder migrations.

Beyond the plan: `content_posts.top_comments` (the comments the sentiment fields are read from), `content_posts.likes_to_median` (the photo fallback), `content_posts.score_parts` (the score breakdown), `content_accounts.source` (manual or suggested by search). `media_kind`, `promo_type`, `keywords_json` and `hashtags_json` start empty rather than defaulting to "reel", "none" or "[]", so an unknown stays unknown.

## Not tested yet

- Any AI action against the real API (no key in the local `.env`). The prompts, caching, cap and blank-only fills are in place.
- A TikTok `content-sync` on real files (the TikTok MediaDock folder had no downloads yet). Instagram was synced from real MediaDock data into a local test copy: 92 posts, 71 scored.
- `content-discover` live (no `BRAVE_SEARCH_API_KEY` locally).
- The live deploy and a real phone.
