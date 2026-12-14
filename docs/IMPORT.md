# Sending records to the CRM

This is the contract for any scraper or script that feeds the CRM. Hand this file to whoever (or whatever) is building the scraper.

## The request

```
POST https://<your-crm-address>/api/import
Authorization: Bearer <IMPORT_TOKEN>
Content-Type: application/json

{
  "source": "google-maps",
  "records": [ { ... }, { ... } ]
}
```

- `source`: a short, stable name for where the records came from (`google-maps`, `eventeny`, `edmtrain`, `festival-sites`, `facebook-search`, `facebook-pages`, `linkedin-search`, `linkedin-pages`, `mediadock-tiktok`, `tiktok-competitor`, `tiktok-discovery`; Facebook is covered in `docs/FACEBOOK.md`, LinkedIn in `docs/LINKEDIN.md`, TikTok in `docs/TIKTOK.md`). It is shown to the owners and is part of how duplicates are matched, so use the same name every run. `manual`, `linkedin-manual` and `tiktok-manual` (Quick-Paste on the LinkedIn and TikTok pages) are reserved for the app's own screens.
- `records`: up to **200** per request. Send more in further requests.
- Local testing: `http://localhost:4330/api/import` with the `IMPORT_TOKEN` from `.env`.

## One record

A record is one lead: a business, optionally an event it runs, and whoever to contact. Every field is optional except that a record needs `company.name` or `event.name`.

```json
{
  "source_id": "eventeny-48213",
  "source_url": "https://www.eventeny.com/events/example-48213/",
  "retrieved_at": "2026-12-01",
  "verification": "unknown",

  "company": {
    "name": "Pine Hollow Farm",
    "website": "https://pinehollowfarm.com",
    "segment": "farm",
    "phone": "(732) 555-0142",
    "address": "12 Orchard Lane",
    "city": "Hillsborough",
    "state": "NJ",
    "lat": 40.4776,
    "lng": -74.6268,
    "instagram": "https://instagram.com/pinehollowfarm",
    "facebook": "https://facebook.com/pinehollowfarm",
    "tiktok": "https://www.tiktok.com/@pinehollowfarm",
    "linkedin": "https://www.linkedin.com/company/pine-hollow-farm/",
    "source_id": "ChIJ-google-place-id"
  },

  "contacts": [
    { "name": "Dana Whitlock", "role": "Events manager", "email": "dana@pinehollowfarm.com", "phone": "(732) 555-0143",
      "linkedin": "https://www.linkedin.com/in/dana-whitlock/", "authority": "approver" }
  ],

  "event": {
    "name": "Harvest Lights Weekend",
    "start_date": "2027-10-16",
    "end_date": "2027-10-18",
    "venue": "Pine Hollow Farm",
    "city": "Hillsborough",
    "state": "NJ",
    "lat": 40.4776,
    "lng": -74.6268,
    "attendance": 4000,
    "recurrence": "annual",
    "hours": "12pm to 10pm",
    "website": "https://pinehollowfarm.com/harvest-lights"
  },

  "opportunity": {
    "title": "Harvest Lights Weekend",
    "application_url": "https://pinehollowfarm.com/vendors",
    "application_opens": "2027-06-01",
    "application_deadline": "2027-08-15",
    "vendor_fee": 350,
    "notes": "Vendor page says power is provided."
  }
}
```

### Field rules

| Field | Rule |
| --- | --- |
| `source_id` | The source's own id for this listing. With an `event`, it identifies the event; without one, the company. Strongly recommended: it is the most reliable way to avoid duplicates on the next run. |
| `source_url` | The exact page the data came from. Shown to owners as evidence. |
| `retrieved_at` | The date you fetched it, `YYYY-MM-DD`. Defaults to today. |
| `verification` | `verified`, `estimated` or `unknown`. Scrapers should send `unknown` (the default) unless a person checked it, and `estimated` for anything inferred, like a crowd size from photos. |
| `company.segment` | One of: `festival`, `venue`, `promoter`, `farm`, `brewery`, `restaurant`, `school`, `wedding`, `corporate`, `municipal`, `sports`, `private`, `other`. Anything else becomes `other`. |
| `state` | Two-letter code. |
| Dates | `YYYY-MM-DD` (an ISO timestamp is fine; `M/D/YYYY` is accepted). An unreadable date is stored as unknown. |
| `lat`, `lng` | Decimal degrees. Send them when you have them: distance from home base and the area (Local, Regional, Extended, National) are worked out from them. |
| `contacts[].email` | Only publicly listed business addresses. Invalid addresses are dropped. |
| `company.linkedin` | A public LinkedIn company page (`linkedin.com/company/…`, `/school/…` or `/showcase/…`). Cleaned to its plain address; anything else is dropped. |
| `company.tiktok` | The company's own TikTok account (`tiktok.com/@name`). Cleaned to its plain address; a video link is cut down to its account, and anything else is dropped. Never a competitor's or a creator's account. |
| `contacts[].linkedin` | A public LinkedIn profile (`linkedin.com/in/…`). Cleaned to its plain address. A person is matched by email, then by this profile, then by name at the same company. A contact needs at least a name, email, phone or profile. |
| `contacts[].authority` | `approver` (approves vendors), `influencer`, `general` or `unknown`. Leave it out and the CRM works it out from `role` with the same title list the LinkedIn page uses (`src/lib/linkedin-titles.json`). Fills `unknown` only; an owner's choice is kept. |
| `attendance`, `vendor_fee` | Numbers. |

### The one rule that matters most

**If you don't know a value, leave the field out.** Never send a guess, a placeholder (`"N/A"`, `"TBD"`, `0`) or a value made up to fill the shape. The CRM shows missing values as "Unknown", and owners rely on that.

## What the CRM does with a record

**Matching, so re-running a scrape never creates duplicates**

- Company: by its own website domain (`www.` and paths ignored), then by `source` + company `source_id`, then by name + state (punctuation, case and `LLC`/`Inc` ignored). Links to shared sites (Facebook, Instagram, TikTok, Eventbrite, Linktree and the like) are not treated as a company's domain.
- Contact: by email, then by name within the same company.
- Event: by `source` + `source_id`, then by name + start date.
- Lead: one per event, or one per company when there is no event.

**A match only fills blanks.** It never overwrites a value that is already there, including anything an owner typed. To correct stored data, an owner edits it in the app.

**New leads** start in the **New** stage with no score, for an owner to review.

## The response

```json
{ "received": 8, "created": 6, "updated": 1, "failed": 1, "errors": [ { "index": 7, "error": "needs company.name or event.name" } ] }
```

- `created`: new leads. `updated`: records that matched an existing lead.
- `errors[].index` is the position in the `records` you sent (starting at 0). The other records in the request are still saved.
- Every run is listed for the owners under Settings → Import, with its skipped count.

| Status | Meaning |
| --- | --- |
| 200 | Processed. Check `failed`. |
| 400 | The body isn't the shape above. |
| 401 | Missing or wrong `IMPORT_TOKEN`. |
| 413 | More than 200 records. |
| 500 | Something broke on the CRM's side. Sending the same request again is safe. |

## Good behaviour for a scraper

- Check the pause switch first: `GET /api/status` (same token) answers `{ "paused": true }` when owners have paused everything.
- Use a site's official API or feed when it has one. Don't bypass logins, CAPTCHAs or rate limits.
- Send each record once per run; re-sending is harmless but pointless.
- Keep the `IMPORT_TOKEN` in an environment variable, never in code or a repository.
- Text in a record is stored and displayed as plain text. Nothing in it is run or followed as an instruction.

## Spreadsheets

Owners can also upload a CSV at Settings → Import. The columns are in `public/import-template.csv`; one row is one lead and follows the same rules.
