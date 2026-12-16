/**
 * The one way records enter the CRM: the scraper's POST /api/import, a CSV
 * upload, and the Add form all call importRecords().
 *
 * Rules:
 *  - Duplicates are matched, not re-created: a company by its own website
 *    domain, then its source id, then its name + state; a contact by email,
 *    then LinkedIn profile, then name within the company; an event by its
 *    source id, then name + date.
 *  - A match only fills blanks. It never overwrites what is already there.
 *  - Unknown stays unknown: a missing or unreadable value is stored as NULL.
 *  - Nothing is dropped silently: every record that can't be used is reported
 *    with its position and the reason, and the run is saved to import_runs.
 *
 * Scraped text is stored as data only. Nothing in a record is ever executed
 * or treated as an instruction.
 */
import { SEGMENT_IDS, VERIFICATION_IDS } from "./constants";
import { all, batch, stmt } from "./db";
import { authorityOf, companyPageUrl, profileUrl } from "./linkedin";
import { milesBetween, territoryFor } from "./geo";
import { getSettings } from "./settings";
import { tiktokProfileUrl } from "./tiktok";
import { isoDate, nameKey, newId, normalizeDomain, normalizeEmail, normalizeState, normalizeUrl, nowIso, num, str, text, today } from "./util";

export const MAX_IMPORT_RECORDS = 200;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

export interface ImportOptions {
  userId?: string | null;
  /** Used when a record doesn't say. Scraped data defaults to "unknown" (not checked). */
  verification?: string;
  /**
   * An owner entered this record on a screen (Add form, Facebook Quick-Paste): the lead is
   * theirs, already seen, and not listed as an import run. Always true for source "manual".
   */
  handTyped?: boolean;
}

export interface ImportResult {
  received: number;
  created: number;
  updated: number;
  failed: number;
  errors: { index: number; error: string }[];
  /** The lead each usable record ended up on (new or existing), in input order. */
  opportunityIds: string[];
}

const SEGMENT_ALIASES: Record<string, string> = {
  festivals: "festival", "music festival": "festival", nightclub: "venue", club: "venue", venues: "venue", bar: "venue",
  promoters: "promoter", orchard: "farm", farms: "farm", winery: "brewery", breweries: "brewery", distillery: "brewery",
  restaurants: "restaurant", college: "school", university: "school", schools: "school", weddings: "wedding",
  "wedding venue": "wedding", company: "corporate", town: "municipal", city: "municipal", sport: "sports", party: "private",
};

function segmentOf(value: unknown): string | null {
  const s = str(value)?.toLowerCase() ?? null;
  if (!s) return null;
  if (SEGMENT_IDS.includes(s)) return s;
  return SEGMENT_ALIASES[s] ?? null;
}

function coord(value: unknown, limit: number): number | null {
  const n = num(value);
  return n !== null && Math.abs(n) <= limit ? n : null;
}

export async function importRecords(sourceRaw: string, records: unknown[], options: ImportOptions = {}): Promise<ImportResult> {
  const source = (str(sourceRaw, 60) ?? "manual").toLowerCase();
  const now = nowIso();
  const result: ImportResult = { received: records.length, created: 0, updated: 0, failed: 0, errors: [], opportunityIds: [] };
  const defaultVerification = VERIFICATION_IDS.includes(options.verification ?? "") ? (options.verification as string) : "unknown";
  const handTyped = source === "manual" || options.handTyped === true;

  // Everything needed for matching, in four reads. Fine up to tens of thousands of rows.
  const [settings, companies, contacts, events, opportunities] = await Promise.all([
    getSettings(),
    all<{ id: string; name_key: string; domain: string | null; state: string | null; source: string | null; source_id: string | null; lat: number | null; lng: number | null; segment: string }>(
      "SELECT id, name_key, domain, state, source, source_id, lat, lng, segment FROM companies",
    ),
    all<{ id: string; company_id: string | null; name: string | null; email: string | null; linkedin: string | null }>(
      "SELECT id, company_id, name, email, linkedin FROM contacts",
    ),
    all<{ id: string; company_id: string | null; name_key: string; start_date: string | null; recurrence: string | null; source: string | null; source_id: string | null }>(
      "SELECT id, company_id, name_key, start_date, recurrence, source, source_id FROM events",
    ),
    all<{ id: string; company_id: string | null; event_id: string | null }>("SELECT id, company_id, event_id FROM opportunities"),
  ]);

  const companyByDomain = new Map<string, string>();
  const companyBySource = new Map<string, string>();
  const companyByName = new Map<string, string>();
  const companyInfo = new Map<string, { state: string | null; lat: number | null; lng: number | null; segment: string }>();
  for (const c of companies) {
    if (c.domain) companyByDomain.set(c.domain, c.id);
    if (c.source && c.source_id) companyBySource.set(`${c.source}|${c.source_id}`, c.id);
    if (c.name_key) companyByName.set(`${c.name_key}|${c.state ?? ""}`, c.id);
    companyInfo.set(c.id, { state: c.state, lat: c.lat, lng: c.lng, segment: c.segment });
  }
  const contactByEmail = new Map<string, string>();
  const contactByName = new Map<string, string>();
  const contactByLinkedin = new Map<string, string>();
  for (const c of contacts) {
    if (c.email) contactByEmail.set(c.email, c.id);
    if (c.linkedin) contactByLinkedin.set(c.linkedin, c.id);
    if (c.company_id && c.name) contactByName.set(`${c.company_id}|${nameKey(c.name)}`, c.id);
  }
  const eventBySource = new Map<string, string>();
  const eventByName = new Map<string, string>();
  // The same organizer's event of the same name, announced before it had a date (or re-read without one).
  const undatedByCompany = new Map<string, string>();
  const upcomingByCompany = new Map<string, string>();
  // A weekly market is one lead, whatever its next date is.
  const repeatingByCompany = new Map<string, string>();
  const REPEATS = /^(repeats|weekly|monthly|every)\b/i;
  for (const e of events) {
    if (e.source && e.source_id) eventBySource.set(`${e.source}|${e.source_id}`, e.id);
    eventByName.set(`${e.name_key}|${e.start_date ?? ""}`, e.id);
    if (e.company_id && REPEATS.test(e.recurrence ?? "")) repeatingByCompany.set(`${e.company_id}|${e.name_key}`, e.id);
    if (e.company_id && !e.start_date) undatedByCompany.set(`${e.company_id}|${e.name_key}`, e.id);
    if (e.company_id && e.start_date && e.start_date >= today()) upcomingByCompany.set(`${e.company_id}|${e.name_key}`, e.id);
  }
  const oppByEvent = new Map<string, string>();
  const oppByCompany = new Map<string, string>();
  for (const o of opportunities) {
    if (o.event_id) oppByEvent.set(o.event_id, o.id);
    else if (o.company_id) oppByCompany.set(o.company_id, o.id);
  }

  const statements: D1PreparedStatement[] = [];

  records.forEach((raw, index) => {
    const fail = (error: string) => {
      result.failed += 1;
      result.errors.push({ index, error });
    };
    const rec = obj(raw);
    if (!rec) return fail("not an object");
    const company = obj(rec.company);
    const event = obj(rec.event);
    const opp = obj(rec.opportunity) ?? {};
    const companyName = str(company?.name, 200);
    const eventName = str(event?.name, 200);
    if (!companyName && !eventName) return fail("needs company.name or event.name");

    const sourceUrl = normalizeUrl(rec.source_url);
    const retrievedAt = isoDate(rec.retrieved_at) ?? today();
    const recVerification = str(rec.verification)?.toLowerCase() ?? "";
    const verification = VERIFICATION_IDS.includes(recVerification) ? recVerification : defaultVerification;
    const recordSourceId = str(rec.source_id, 200);
    const pending: D1PreparedStatement[] = [];

    // ── Company ──────────────────────────────────────────────────────────────
    let companyId: string | null = null;
    let segment = segmentOf(company?.segment) ?? segmentOf(opp.segment);
    let state = normalizeState(company?.state);
    let lat = coord(company?.lat, 90);
    let lng = coord(company?.lng, 180);
    if (company && companyName) {
      const website = normalizeUrl(company.website);
      const domain = normalizeDomain(company.website);
      const key = nameKey(companyName);
      // The record's source id names the event when there is one, otherwise the company.
      const companySourceId = str(company.source_id, 200) ?? (event ? null : recordSourceId);
      const nameMatch = key ? companyByName.get(`${key}|${state ?? ""}`) : undefined;
      companyId = (domain ? companyByDomain.get(domain) : undefined) ?? (companySourceId ? companyBySource.get(`${source}|${companySourceId}`) : undefined) ?? nameMatch ?? null;
      const fields = [website, str(company.phone, 40), str(company.address, 300), str(company.city, 120), state, lat, lng, normalizeUrl(company.instagram), normalizeUrl(company.facebook), companyPageUrl(company.linkedin), tiktokProfileUrl(company.tiktok)] as const;
      if (companyId) {
        const known = companyInfo.get(companyId);
        // A domain is only filled in if no other company already has it.
        const fillDomain = domain && !companyByDomain.has(domain) ? domain : null;
        pending.push(
          stmt(
            `UPDATE companies SET website = COALESCE(website, ?), domain = COALESCE(domain, ?), phone = COALESCE(phone, ?),
               address = COALESCE(address, ?), city = COALESCE(city, ?), state = COALESCE(state, ?), lat = COALESCE(lat, ?),
               lng = COALESCE(lng, ?), instagram = COALESCE(instagram, ?), facebook = COALESCE(facebook, ?), linkedin = COALESCE(linkedin, ?),
               tiktok = COALESCE(tiktok, ?), segment = CASE WHEN segment = 'other' AND ? IS NOT NULL THEN ? ELSE segment END,
               source_url = COALESCE(source_url, ?), updated_at = ? WHERE id = ?`,
            website, fillDomain, fields[1], fields[2], fields[3], state, lat, lng, fields[7], fields[8], fields[9], fields[10], segment, segment, sourceUrl, now, companyId,
          ),
        );
        if (fillDomain) companyByDomain.set(fillDomain, companyId);
        state = known?.state ?? state;
        lat = known?.lat ?? lat;
        lng = known?.lng ?? lng;
        if (known && known.segment !== "other") segment = segment ?? known.segment;
        companyInfo.set(companyId, { state, lat, lng, segment: known && known.segment !== "other" ? known.segment : (segment ?? "other") });
      } else {
        companyId = newId();
        pending.push(
          stmt(
            `INSERT INTO companies (id, name, name_key, website, domain, segment, phone, address, city, state, lat, lng, instagram, facebook, linkedin, tiktok,
               source, source_id, source_url, retrieved_at, verification, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            companyId, companyName, key, website, domain, segment ?? "other", fields[1], fields[2], fields[3], state, lat, lng, fields[7], fields[8], fields[9], fields[10],
            source, companySourceId, sourceUrl, retrievedAt, verification, now, now,
          ),
        );
        if (domain) companyByDomain.set(domain, companyId);
        if (companySourceId) companyBySource.set(`${source}|${companySourceId}`, companyId);
        if (key) companyByName.set(`${key}|${state ?? ""}`, companyId);
        companyInfo.set(companyId, { state, lat, lng, segment: segment ?? "other" });
      }
    }

    // ── Contacts ─────────────────────────────────────────────────────────────
    const contactList = Array.isArray(rec.contacts) ? rec.contacts : rec.contact ? [rec.contact] : [];
    for (const rawContact of contactList.slice(0, 20)) {
      const c = obj(rawContact);
      if (!c) continue;
      const name = str(c.name, 160);
      const email = normalizeEmail(c.email);
      const phone = str(c.phone, 40);
      const linkedin = profileUrl(c.linkedin);
      if (!name && !email && !phone && !linkedin) continue;
      const role = str(c.role, 120);
      // Approver / influencer / general from the record, else from the job title by fixed rules.
      const authority = authorityOf(c.authority, role, name, email);
      const nameMatchKey = companyId && name ? `${companyId}|${nameKey(name)}` : null;
      const existing =
        (email ? contactByEmail.get(email) : undefined) ??
        (linkedin ? contactByLinkedin.get(linkedin) : undefined) ??
        (nameMatchKey ? contactByName.get(nameMatchKey) : undefined);
      if (existing) {
        // An email or LinkedIn profile is only filled in if no other contact already has it.
        const fillEmail = email && !contactByEmail.has(email) ? email : null;
        const fillLinkedin = linkedin && !contactByLinkedin.has(linkedin) ? linkedin : null;
        pending.push(
          stmt(
            `UPDATE contacts SET name = COALESCE(name, ?), role = COALESCE(role, ?), email = COALESCE(email, ?), phone = COALESCE(phone, ?),
               linkedin = COALESCE(linkedin, ?), authority = CASE WHEN authority = 'unknown' THEN ? ELSE authority END,
               company_id = COALESCE(company_id, ?), source_url = COALESCE(source_url, ?), updated_at = ? WHERE id = ?`,
            name, role, fillEmail, phone, fillLinkedin, authority, companyId, sourceUrl, now, existing,
          ),
        );
        if (fillEmail) contactByEmail.set(fillEmail, existing);
        if (fillLinkedin) contactByLinkedin.set(fillLinkedin, existing);
      } else {
        const id = newId();
        pending.push(
          stmt(
            `INSERT INTO contacts (id, company_id, name, role, email, phone, linkedin, authority, source_url, retrieved_at, verification, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            id, companyId, name, role, email, phone, linkedin, authority, sourceUrl, retrievedAt, verification, now, now,
          ),
        );
        if (email) contactByEmail.set(email, id);
        if (linkedin) contactByLinkedin.set(linkedin, id);
        if (nameMatchKey) contactByName.set(nameMatchKey, id);
      }
    }

    // ── Event ────────────────────────────────────────────────────────────────
    let eventId: string | null = null;
    if (event && eventName) {
      const key = nameKey(eventName);
      const start = isoDate(event.start_date);
      let end = isoDate(event.end_date);
      if (start && end && end < start) end = null;
      const eventSourceId = str(event.source_id, 200) ?? recordSourceId;
      const eState = normalizeState(event.state);
      const eLat = coord(event.lat, 90);
      const eLng = coord(event.lng, 180);
      const attendance = num(event.attendance);
      const fields = [end, str(event.recurrence, 120), str(event.hours, 120), str(event.venue, 200), str(event.city, 120), eState, eLat, eLng,
        attendance !== null && attendance >= 0 ? Math.round(attendance) : null, normalizeUrl(event.website)] as const;
      eventId = (eventSourceId ? eventBySource.get(`${source}|${eventSourceId}`) : undefined) ?? eventByName.get(`${key}|${start ?? ""}`)
        ?? (companyId ? (start ? undatedByCompany : upcomingByCompany).get(`${companyId}|${key}`) : undefined)
        ?? (companyId ? repeatingByCompany.get(`${companyId}|${key}`) : undefined) ?? null;
      if (eventId) {
        // Its date is filled in now, so a second date in the same batch is a second event.
        if (start && companyId && undatedByCompany.get(`${companyId}|${key}`) === eventId) undatedByCompany.delete(`${companyId}|${key}`);
        pending.push(
          stmt(
            `UPDATE events SET company_id = COALESCE(company_id, ?), start_date = COALESCE(start_date, ?), end_date = COALESCE(end_date, ?),
               recurrence = COALESCE(recurrence, ?), hours = COALESCE(hours, ?), venue = COALESCE(venue, ?), city = COALESCE(city, ?),
               state = COALESCE(state, ?), lat = COALESCE(lat, ?), lng = COALESCE(lng, ?), attendance = COALESCE(attendance, ?),
               website = COALESCE(website, ?), source_url = COALESCE(source_url, ?), updated_at = ? WHERE id = ?`,
            companyId, start, ...fields, sourceUrl, now, eventId,
          ),
        );
      } else {
        eventId = newId();
        pending.push(
          stmt(
            `INSERT INTO events (id, company_id, name, name_key, start_date, end_date, recurrence, hours, venue, city, state, lat, lng, attendance,
               website, source, source_id, source_url, retrieved_at, verification, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            eventId, companyId, eventName, key, start, ...fields, source, eventSourceId, sourceUrl, retrievedAt, verification, now, now,
          ),
        );
        if (eventSourceId) eventBySource.set(`${source}|${eventSourceId}`, eventId);
        eventByName.set(`${key}|${start ?? ""}`, eventId);
      }
      // Where the trailer would go is where the event is.
      state = eState ?? state;
      if (eLat !== null && eLng !== null) [lat, lng] = [eLat, eLng];
    }

    // ── Lead (opportunity) ───────────────────────────────────────────────────
    const appFields = [normalizeUrl(opp.application_url), isoDate(opp.application_opens), isoDate(opp.application_deadline), num(opp.vendor_fee)] as const;
    const notes = text(opp.notes, 4000);
    const existingOpp = eventId ? oppByEvent.get(eventId) : companyId ? oppByCompany.get(companyId) : undefined;
    if (existingOpp) {
      pending.push(
        stmt(
          `UPDATE opportunities SET company_id = COALESCE(company_id, ?), application_url = COALESCE(application_url, ?),
             application_opens = COALESCE(application_opens, ?), application_deadline = COALESCE(application_deadline, ?),
             vendor_fee = COALESCE(vendor_fee, ?), notes = COALESCE(notes, ?), source_url = COALESCE(source_url, ?), updated_at = ? WHERE id = ?`,
          companyId, ...appFields, notes, sourceUrl, now, existingOpp,
        ),
      );
      result.updated += 1;
      result.opportunityIds.push(existingOpp);
    } else {
      const id = newId();
      const miles = lat !== null && lng !== null ? Math.round(milesBetween(settings.home, { lat, lng })) : null;
      const title = str(opp.title, 200) ?? eventName ?? companyName ?? "Untitled lead";
      pending.push(
        stmt(
          `INSERT INTO opportunities (id, company_id, event_id, title, segment, territory, distance_miles, stage, owner_id, application_url,
             application_opens, application_deadline, vendor_fee, notes, source_url, created_at, updated_at, seen_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'new', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          id, companyId, eventId, title, segment ?? "other", territoryFor(miles, state), miles, handTyped ? (options.userId ?? null) : null,
          ...appFields, notes, sourceUrl, now, now, handTyped ? now : null,
        ),
        stmt(
          "INSERT INTO activities (id, opportunity_id, company_id, user_id, kind, subject, created_at) VALUES (?, ?, ?, ?, 'import', ?, ?)",
          newId(), id, companyId, options.userId ?? null, source === "manual" ? "Added by hand" : handTyped ? `Added by hand from ${source}` : `Imported from ${source}`, now,
        ),
      );
      if (eventId) oppByEvent.set(eventId, id);
      else if (companyId) oppByCompany.set(companyId, id);
      result.created += 1;
      result.opportunityIds.push(id);
    }
    statements.push(...pending);
  });

  await batch(statements);
  if (!handTyped) {
    await stmt(
      "INSERT INTO import_runs (id, source, received, created, updated, failed, errors, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      newId(), source, result.received, result.created, result.updated, result.failed, JSON.stringify(result.errors.slice(0, 100)), now,
    ).run();
  }
  return result;
}
