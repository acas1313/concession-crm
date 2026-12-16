> Copy of `docs/SCRAPING_DESIGN.md` in the private `concession-scraper` repository, taken 2026-12-16. Change it there first, then copy it here.

# Scraping System Design — Open-Web & Portals (DIY Python)

**Project:** AI-Powered Business Development System (Pizza & Slushy Concession Trailer)  
**Scope:** Stage 1 (Intelligence Foundation) — Open-Web & Public Portal Collection (Agents 01–04)  
**Base Territory:** New Brunswick, NJ (Local ≤50 mi, Regional NJ/NYC/LI/PA/CT, Extended, Selective National e.g. Electric Forest)

---

## 1. Architectural Decisions

| Decision | Choice | Rationale (aligned with Specs) |
| :--- | :--- | :--- |
| **Collection Engine** | 100% DIY Python (`httpx`, `beautifulsoup4`, `lxml`, `pydantic`) | Full code ownership (Ref p.07), zero Apify/Firecrawl SaaS fees, exact control over checkpointing & compliance. |
| **Proxies** | **None** (no rotating/evasion proxies) | Spec forbids bypassing rate limits, login walls, or CAPTCHAs (Handoff p.04, Ref p.05). On denial, stop and mark `access_restricted`. |
| **Extraction Strategy** | **Deterministic-first** (JSON-LD `schema.org/Event`, `.ics`, RSS/Atom, HTML heuristics) + optional budgeted LLM adapter | $0 token cost for structured sites; isolates untrusted HTML from action execution; AI-only fields explicitly labeled `unverified`. |
| **Source of Truth** | Centralized relational DB (`schema/postgres.sql` for Supabase/Postgres + local SQLite runner for zero-setup dev/testing) | Stable IDs across organizations, contacts, events, opportunities, evidence, conflicts, and checkpointed tasks. |
| **Orchestration** | CLI + DB-backed task queue (easily triggered by `n8n`, cron, or Windows Task Scheduler) | Checkpointed per-task state (`327 of 500` resume), idempotent task keys, global pause switch. |

---

## 2. Source Inventory & Connector Tiers (Open-Web & Portals Focus)

| Connector | Target Sources | Collection Method | Authority Rank | Access Policy |
| :--- | :--- | :--- | :---: | :--- |
| `festival_site` | Official festival, farm, brewery, venue websites (e.g., Electric Forest, NJ fairs) | Static HTTP + JSON-LD + vendor/apply subpage discovery | **100** (Highest) | Respect `robots.txt`; polite per-domain rate limit; stop on 403/CAPTCHA. |
| `eventeny` | Public Eventeny event & vendor listing pages (`eventeny.com`) | Static HTTP + JSON-LD / public HTML parsing | **85** | Public pages only; no login bypass; stop & flag if restricted. |
| `vendor_portal` | Roaming Hunger (`vendor.roaminghunger.com`), StreetFoodFinder (`streetfoodfinder.com/catering/request`) | Public listing / intake page parser | **85** | Public pages only; never bypass portal authentication. |
| `calendar_feed` | Municipal, school, university, chamber of commerce public calendars | `.ics` (iCalendar), RSS/Atom XML, and HTML calendar pages | **80** | Standard feed polling with `If-Modified-Since` / rate limit. |
| `ticketing_public` | Public Eventbrite, EDMTrain, regional promoter event pages | Public JSON-LD `Event` / open feeds | **70** | Public pages only; stop on 403/429/CAPTCHA. |

> **Deferred / Out of Scope for DIY Scraping:** Login-gated social platforms (Instagram, Facebook, TikTok, LinkedIn) and paid/ToS-restricted directories (Google Maps scraping, The Knot). Those require official APIs or manual owner intake—never proxy-based evasion.

---

## 3. Pipeline Flow (Agents 01–04)

```text
Seed URLs / Feeds
       │
       ▼
[Global Pause & Budget Gate] ──(paused / cap hit)──► Halt & Alert
       │
       ▼
[Checkpointed Task Queue] (scrape_runs / scrape_tasks)
       │  (resumes pending/retryable tasks only)
       ▼
[Polite Fetcher]
  ├─ robots.txt check
  ├─ per-domain rate limiter
  ├─ bounded exponential backoff (5xx / transient network)
  └─ access-restriction detector (401/403/CAPTCHA/login wall → STOP & FLAG connector)
       │
       ▼
[Immutable Evidence Store] (raw URL, HTTP status, content hash, retrieved_at)
       │
       ▼
[Deterministic-First Extractors] (untrusted data boundary)
  ├─ JSON-LD (schema.org Event / Organization)
  ├─ iCalendar (.ics) & RSS/Atom feeds
  └─ HTML Vendor/Contact/Requirement heuristics (deadlines, fees, power/water, emails/phones)
       │
       ▼
[Verification, Deduplication & Conflict Engine]
  ├─ Normalize org domain & event slug + edition year
  ├─ Same event across platforms → merge into ONE Opportunity, preserve ALL Evidence
  ├─ Different annual editions → separate Events linked to same Organization
  ├─ Ambiguous matches → create `ambiguous_match` conflict flag (no auto-merge)
  └─ Conflicting deadlines/dates → prefer higher-authority current source + create `field_conflict` flag
```

---

## 4. Acceptance Criteria Mapping

- **Centralized DB & Stable IDs:** `organizations`, `events`, `opportunities`, `contacts`, `evidence`, `conflict_flags`, `scrape_runs`, `scrape_tasks`, `connector_health`, `audit_log`.
- **Traceability:** Every extracted field and entity links back to `evidence` (`source_url`, `retrieved_at`, `confidence`, `verification_status`).
- **Unknowns Stay Unknown:** Missing dates, attendance, or fees remain `NULL` / `unknown`—never guessed or backfilled from previous-year records.
- **Checkpointing:** Interrupting a batch mid-run preserves all completed tasks; re-running with `--resume <run_id>` processes only unfinished tasks.
- **Security:** Scraped text is sanitized and schema-validated via Pydantic; zero execution of external instructions; credentials never logged.
