/**
 * Lead refinement: the scraper researches each lead in depth (official website, contacts,
 * attendance, vendor rules) and reports what it found here.
 *
 * Rules, same as imports:
 * - Findings only fill blanks. Nothing an owner typed is overwritten.
 * - Every finding is written to the lead's history with the page it came from.
 * - Claude's estimated ratings may be updated; an owner's ratings never are.
 * - Nothing runs while the pause switch is on.
 */
import { env } from "cloudflare:workers";
import { CRITERIA } from "./constants";
import { all, batch, first, run, stmt } from "./db";
import { milesBetween, territoryFor } from "./geo";
import { authorityOf, companyPageUrl, profileUrl } from "./linkedin";
import { activity, scoreStatement } from "./opps";
import { parseRatings, type Ratings } from "./scoring";
import { getSettings } from "./settings";
import { tiktokProfileUrl } from "./tiktok";
import { nameKey, newId, normalizeDomain, normalizeEmail, normalizeState, normalizeUrl, nowIso, num, str, text } from "./util";

export const REFINE_BATCH = 25;
const ESTIMATE_PREFIX = "Estimated by Claude";

export interface QueueLead {
  id: string;
  title: string;
  segment: string;
  application_url: string | null;
  source_url: string | null;
  refined_at: string | null;
  score: number | null;
  notes: string | null;
  n_contacts: number;
  n_named: number;
  company: {
    id: string | null; name: string | null; website: string | null; phone: string | null; address: string | null; city: string | null; state: string | null;
    segment: string | null; lat: number | null; lng: number | null; linkedin: string | null; linkedin_checked_at: string | null; tiktok: string | null;
  };
  event: { id: string | null; name: string | null; start_date: string | null; end_date: string | null; venue: string | null; city: string | null; state: string | null; website: string | null; source_url: string | null; attendance: number | null; recurrence: string | null } | null;
  contact_emails: string[];
  /** Everyone already on file for the company, so a lookup doesn't send the same person back. */
  contacts: { name: string | null; role: string | null; email: string | null; linkedin: string | null; authority: string }[];
  ratings: Ratings;
  ratings_are_estimates: boolean;
}

export type RefineScope = "new" | "all" | "linkedin";

/**
 * Leads waiting for refinement: never refined ("new"), every lead ("all"), oldest refinement first; or
 * "linkedin": leads whose company has never been looked up on LinkedIn, those with no named contact first.
 */
export async function refineQueue(scope: RefineScope, limit = 500): Promise<QueueLead[]> {
  const where = scope === "new" ? "AND o.refined_at IS NULL" : scope === "linkedin" ? "AND o.company_id IS NOT NULL AND c.linkedin_checked_at IS NULL" : "";
  const order = scope === "linkedin" ? "n_named_any > 0, o.created_at" : "o.refined_at IS NOT NULL, o.refined_at, o.created_at";
  const rows = await all<Record<string, unknown>>(
    `SELECT o.id, o.title, o.segment, o.application_url, o.source_url, o.refined_at, o.ratings, o.score_note, o.score, o.notes,
            e.recurrence, c.lng AS c_lng,
            (SELECT COUNT(*) FROM contacts k WHERE k.company_id = o.company_id) AS n_contacts,
            (SELECT COUNT(*) FROM contacts k WHERE k.company_id = o.company_id AND k.name IS NOT NULL AND k.email IS NOT NULL) AS n_named,
            (SELECT COUNT(*) FROM contacts k WHERE k.company_id = o.company_id AND k.name IS NOT NULL) AS n_named_any,
            c.linkedin AS c_linkedin, c.tiktok AS c_tiktok, c.linkedin_checked_at AS c_linkedin_checked_at,
            (SELECT json_group_array(json_object('name', k.name, 'role', k.role, 'email', k.email, 'linkedin', k.linkedin, 'authority', k.authority))
               FROM contacts k WHERE k.company_id = o.company_id) AS contacts_json,
            c.id AS c_id, c.name AS c_name, c.website AS c_website, c.phone AS c_phone, c.address AS c_address, c.city AS c_city,
            c.state AS c_state, c.segment AS c_segment, c.lat AS c_lat,
            e.id AS e_id, e.name AS e_name, e.start_date, e.end_date, e.venue, e.city AS e_city, e.state AS e_state,
            e.website AS e_website, e.source_url AS e_source_url, e.attendance,
            (SELECT group_concat(k.email) FROM contacts k WHERE k.company_id = o.company_id AND k.email IS NOT NULL) AS emails,
            (SELECT COUNT(*) FROM activities a WHERE a.opportunity_id = o.id AND a.subject = 'Score updated' AND a.user_id IS NOT NULL) AS owner_scored
       FROM opportunities o
       LEFT JOIN companies c ON c.id = o.company_id
       LEFT JOIN events e ON e.id = o.event_id
      WHERE o.stage NOT IN ('done', 'lost') ${where}
      ORDER BY ${order}
      LIMIT ?`,
    limit,
  );
  return rows.map((r) => {
    const ratings = parseRatings(r.ratings as string);
    return {
      id: r.id as string,
      title: r.title as string,
      segment: r.segment as string,
      application_url: (r.application_url as string) ?? null,
      source_url: (r.source_url as string) ?? null,
      refined_at: (r.refined_at as string) ?? null,
      score: (r.score as number) ?? null,
      notes: (r.notes as string) ?? null,
      n_contacts: Number(r.n_contacts ?? 0),
      n_named: Number(r.n_named ?? 0),
      company: {
        id: (r.c_id as string) ?? null, name: (r.c_name as string) ?? null, website: (r.c_website as string) ?? null,
        phone: (r.c_phone as string) ?? null, address: (r.c_address as string) ?? null, city: (r.c_city as string) ?? null,
        state: (r.c_state as string) ?? null, segment: (r.c_segment as string) ?? null,
        lat: (r.c_lat as number) ?? null, lng: (r.c_lng as number) ?? null,
        linkedin: (r.c_linkedin as string) ?? null, linkedin_checked_at: (r.c_linkedin_checked_at as string) ?? null,
        tiktok: (r.c_tiktok as string) ?? null,
      },
      event: r.e_id
        ? {
            id: r.e_id as string, name: (r.e_name as string) ?? null, start_date: (r.start_date as string) ?? null, end_date: (r.end_date as string) ?? null,
            venue: (r.venue as string) ?? null, city: (r.e_city as string) ?? null, state: (r.e_state as string) ?? null,
            website: (r.e_website as string) ?? null, source_url: (r.e_source_url as string) ?? null, attendance: (r.attendance as number) ?? null,
            recurrence: (r.recurrence as string) ?? null,
          }
        : null,
      contact_emails: r.emails ? String(r.emails).split(",") : [],
      contacts: r.contacts_json ? (JSON.parse(String(r.contacts_json)) as QueueLead["contacts"]) : [],
      ratings,
      // Only Claude's own estimates may be revised; once an owner has rated a lead, its ratings are theirs.
      ratings_are_estimates: Number(r.owner_scored) === 0 && (Object.keys(ratings).length === 0 || String(r.score_note ?? "").startsWith(ESTIMATE_PREFIX)),
    };
  });
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);

export interface ApplyResult {
  applied: number;
  skipped: number;
  errors: { opportunity_id: string | null; error: string }[];
}

/** Applies one batch of findings from the scraper. Fills blanks only, logs every lead's findings, marks them refined. */
export async function applyRefinements(runId: string | null, results: unknown[]): Promise<ApplyResult> {
  const settings = await getSettings();
  const out: ApplyResult = { applied: 0, skipped: 0, errors: [] };
  const now = nowIso();

  for (const raw of results) {
    const r = obj(raw);
    const oppId = str(r?.opportunity_id, 64);
    if (!r || !oppId) {
      out.errors.push({ opportunity_id: oppId, error: "needs opportunity_id" });
      continue;
    }
    const opp = await first<{ id: string; company_id: string | null; event_id: string | null; distance_miles: number | null; ratings: string; score_note: string | null; c_state: string | null }>(
      "SELECT o.id, o.company_id, o.event_id, o.distance_miles, o.ratings, o.score_note, c.state AS c_state FROM opportunities o LEFT JOIN companies c ON c.id = o.company_id WHERE o.id = ?",
      oppId,
    );
    if (!opp) {
      out.skipped += 1;
      continue;
    }
    const statements: D1PreparedStatement[] = [];

    // ── Company: website, phone, address, place, socials ──────────────────
    const co = obj(r.company);
    let lat: number | null = null;
    let lng: number | null = null;
    let state: string | null = null;
    if (co && opp.company_id) {
      const website = normalizeUrl(co.website);
      let domain = normalizeDomain(co.website);
      if (domain) {
        // A website already filed under another company would break the one-company-per-domain rule: leave it out.
        const clash = await first<{ id: string }>("SELECT id FROM companies WHERE domain = ? AND id != ?", domain, opp.company_id);
        if (clash) domain = null;
      }
      lat = num(co.lat);
      lng = num(co.lng);
      if (lat !== null && (lat < -90 || lat > 90)) lat = null;
      if (lng !== null && (lng < -180 || lng > 180)) lng = null;
      state = normalizeState(co.state);
      let liPage = companyPageUrl(co.linkedin);
      if (liPage && (await first("SELECT id FROM companies WHERE linkedin = ? AND id != ?", liPage, opp.company_id))) liPage = null;
      statements.push(
        stmt(
          `UPDATE companies SET website = COALESCE(website, ?), domain = COALESCE(domain, ?), phone = COALESCE(phone, ?), address = COALESCE(address, ?),
             city = COALESCE(city, ?), state = COALESCE(state, ?), lat = COALESCE(lat, ?), lng = COALESCE(lng, ?),
             instagram = COALESCE(instagram, ?), facebook = COALESCE(facebook, ?), tiktok = COALESCE(tiktok, ?), linkedin = COALESCE(linkedin, ?),
             updated_at = ? WHERE id = ?`,
          domain ? website : null, domain, str(co.phone, 40), str(co.address, 300), str(co.city, 120), state, lat, lng,
          normalizeUrl(co.instagram), normalizeUrl(co.facebook), tiktokProfileUrl(co.tiktok), liPage, now, opp.company_id,
        ),
      );
    }
    // The scraper's LinkedIn lookup marks the company as looked up, found or not, so it isn't searched again.
    if (r.linkedin_checked === true && opp.company_id) {
      statements.push(stmt("UPDATE companies SET linkedin_checked_at = ? WHERE id = ?", now, opp.company_id));
    }

    // Distance and territory, once the place is known.
    // Only when the event is in the company's own town: a promoter's office is not where its fairs happen.
    if (opp.distance_miles === null && lat !== null && lng !== null && r.distance_from_company !== false) {
      const miles = Math.round(milesBetween(settings.home, { lat, lng }));
      // The area is worked out from distance whenever distance is known (it was only a guess from the state before).
      statements.push(stmt("UPDATE opportunities SET distance_miles = ?, territory = ? WHERE id = ?", miles, territoryFor(miles, state ?? opp.c_state), oppId));
    }

    // ── Event: attendance, website, hours, how often it repeats ───────────
    const ev = obj(r.event);
    if (ev && opp.event_id) {
      const attendance = num(ev.attendance);
      statements.push(
        stmt(
          `UPDATE events SET attendance = COALESCE(attendance, ?), website = COALESCE(website, ?), hours = COALESCE(hours, ?),
             recurrence = COALESCE(recurrence, ?), updated_at = ? WHERE id = ?`,
          attendance !== null && attendance > 0 && attendance < 5_000_000 ? Math.round(attendance) : null, normalizeUrl(ev.website), str(ev.hours, 120),
          str(ev.recurrence, 120), now, opp.event_id,
        ),
      );
    }

    // ── Lead: application link, fee ───────────────────────────────────────
    const op = obj(r.opportunity);
    if (op) {
      const fee = num(op.vendor_fee);
      statements.push(
        stmt(
          "UPDATE opportunities SET application_url = COALESCE(application_url, ?), vendor_fee = COALESCE(vendor_fee, ?), updated_at = ? WHERE id = ?",
          normalizeUrl(op.application_url), fee !== null && fee >= 0 ? fee : null, now, oppId,
        ),
      );
    }

    // ── Contacts: add the ones not already in the CRM ─────────────────────
    const contacts = Array.isArray(r.contacts) ? r.contacts : [];
    let added = 0;
    let topped = 0;
    const seenEmails = new Set<string>();
    const seenLinkedin = new Set<string>();
    const companyPeople = opp.company_id
      ? await all<{ id: string; name: string | null }>("SELECT id, name FROM contacts WHERE company_id = ? AND name IS NOT NULL", opp.company_id)
      : [];
    for (const rawContact of contacts.slice(0, 25)) {
      const c = obj(rawContact);
      if (!c || !opp.company_id) continue;
      const email = normalizeEmail(c.email);
      const phone = str(c.phone, 40);
      const name = str(c.name, 160);
      const linkedin = profileUrl(c.linkedin);
      const role = str(c.role, 120);
      // A LinkedIn decision-maker with no public email yet is still worth keeping: name + profile is enough.
      if (!email && !phone && !(name && linkedin)) continue;
      // The same address or profile can arrive twice in one report (different spellings that clean up the same).
      if (email && seenEmails.has(email)) continue;
      if (linkedin && seenLinkedin.has(linkedin)) continue;
      if (email) seenEmails.add(email);
      if (linkedin) seenLinkedin.add(linkedin);
      const emailOwner = email ? await first<{ id: string }>("SELECT id FROM contacts WHERE email = ?", email) : null;
      const liOwner = linkedin ? await first<{ id: string }>("SELECT id FROM contacts WHERE linkedin = ?", linkedin) : null;
      if (!email && !linkedin && phone && (await first("SELECT id FROM contacts WHERE company_id = ? AND phone = ?", opp.company_id, phone))) continue;
      const authority = authorityOf(c.authority, role, name, email);
      // Someone already on file (same email, LinkedIn profile, or name at this company): fill their blanks instead of adding them twice.
      const sameId =
        emailOwner?.id ?? liOwner?.id ?? (name ? companyPeople.find((p) => p.id && p.name && nameKey(p.name) === nameKey(name))?.id : undefined);
      if (sameId) {
        statements.push(
          stmt(
            `UPDATE contacts SET name = COALESCE(name, ?), role = COALESCE(role, ?), email = COALESCE(email, ?), phone = COALESCE(phone, ?),
               linkedin = COALESCE(linkedin, ?), authority = CASE WHEN authority = 'unknown' THEN ? ELSE authority END, updated_at = ? WHERE id = ?`,
            name, role, emailOwner && emailOwner.id !== sameId ? null : email, phone, liOwner && liOwner.id !== sameId ? null : linkedin, authority, now, sameId,
          ),
        );
        topped += 1;
        continue;
      }
      statements.push(
        stmt(
          `INSERT INTO contacts (id, company_id, name, role, email, phone, linkedin, authority, source_url, retrieved_at, verification, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'unknown', ?, ?)`,
          newId(), opp.company_id, name, role, email, phone, linkedin, authority, normalizeUrl(c.source_url), now.slice(0, 10), now, now,
        ),
      );
      if (name) companyPeople.push({ id: "", name });
      added += 1;
    }

    // ── Ratings: revise Claude's estimates only ───────────────────────────
    const ratingsIn = obj(r.ratings);
    if (ratingsIn) {
      const ownerScored = await first("SELECT id FROM activities WHERE opportunity_id = ? AND subject = 'Score updated' AND user_id IS NOT NULL", oppId);
      const current = parseRatings(opp.ratings);
      const isEstimate = !ownerScored && (Object.keys(current).length === 0 || String(opp.score_note ?? "").startsWith(ESTIMATE_PREFIX));
      if (isEstimate) {
        const ratings: Ratings = {};
        for (const c of CRITERIA) {
          const v = num(ratingsIn[c.key]);
          if (v !== null && v >= 1 && v <= 10) ratings[c.key] = Math.round(v);
        }
        const note = str(r.score_note, 600);
        if (Object.keys(ratings).length > 0 && note?.startsWith(ESTIMATE_PREFIX)) {
          statements.push(scoreStatement(oppId, ratings, settings, { confidence: str(r.confidence, 10), note }));
          statements.push(stmt("UPDATE opportunities SET score_note = ? WHERE id = ?", note, oppId));
        }
      }
    }

    // ── History: what was found, and where ────────────────────────────────
    const findings = text(r.findings, 6000);
    const sources = (Array.isArray(r.sources) ? r.sources : []).map((s) => normalizeUrl(s)).filter((s): s is string => !!s).slice(0, 30);
    const body = [findings, sources.length ? `Sources:\n${sources.map((s) => `- ${s}`).join("\n")}` : null].filter(Boolean).join("\n\n");
    statements.push(
      activity({
        opportunityId: oppId,
        companyId: opp.company_id,
        kind: "edit",
        subject: `${r.linkedin_checked === true ? "LinkedIn lookup by Claude" : "Refined by Claude"}${added ? `: ${added} new contact${added === 1 ? "" : "s"}` : ""}${topped ? `${added ? "," : ":"} ${topped} topped up` : ""}`,
        body: body || "Researched; nothing new found.",
      }),
    );
    // A LinkedIn lookup is its own pass: it doesn't count as the website research the Refine button does.
    if (r.linkedin_checked !== true) statements.push(stmt("UPDATE opportunities SET refined_at = ? WHERE id = ?", now, oppId));

    try {
      await batch(statements);
      out.applied += 1;
    } catch (error) {
      console.error("[refine] apply failed", oppId, error);
      out.errors.push({ opportunity_id: oppId, error: "could not save this lead's findings" });
    }
  }

  if (runId) await run("UPDATE refine_runs SET leads_refined = leads_refined + ? WHERE id = ?", out.applied, runId);
  return out;
}

export interface RefineRun {
  id: string;
  scope: string;
  status: string;
  requested_by_name: string | null;
  requested_at: string;
  started_at: string | null;
  finished_at: string | null;
  leads_total: number | null;
  leads_refined: number;
  searches_used: number;
  message: string | null;
}

export const recentRuns = () =>
  all<RefineRun>(
    `SELECT r.*, u.name AS requested_by_name FROM refine_runs r LEFT JOIN users u ON u.id = r.requested_by ORDER BY r.requested_at DESC LIMIT 10`,
  );

/** Records a run's progress as the scraper reports it. */
export async function updateRun(id: string, fields: { status?: string | null; leads_total?: number | null; searches_used?: number | null; message?: string | null }): Promise<void> {
  const status = fields.status && ["running", "done", "failed"].includes(fields.status) ? fields.status : null;
  await run(
    `UPDATE refine_runs SET status = COALESCE(?, status),
       started_at = CASE WHEN ? = 'running' AND started_at IS NULL THEN ? ELSE started_at END,
       finished_at = CASE WHEN ? IN ('done', 'failed') THEN ? ELSE finished_at END,
       leads_total = COALESCE(?, leads_total), searches_used = COALESCE(?, searches_used), message = COALESCE(?, message)
     WHERE id = ?`,
    status, status, nowIso(), status, nowIso(), fields.leads_total ?? null, fields.searches_used ?? null, str(fields.message, 500), id,
  );
}

/**
 * Starts a refinement run: records it, then asks GitHub to run the scraper's "refine" job.
 * Needs the GITHUB_DISPATCH_TOKEN secret and REFINE_REPO (owner/name) on the Worker.
 */
export async function startRun(scope: RefineScope, userId: string): Promise<{ ok: boolean; message: string }> {
  const settings = await getSettings();
  if (settings.paused) return { ok: false, message: "Everything is paused. Turn it back on in Settings first." };
  // An optional secret: the button works only once it is set (docs/REFINE.md).
  const token = String((env as unknown as Record<string, unknown>).GITHUB_DISPATCH_TOKEN ?? "").trim();
  const repo = String(env.REFINE_REPO ?? "").trim();
  if (!token || !repo) return { ok: false, message: "Refining isn't connected to GitHub yet (missing GITHUB_DISPATCH_TOKEN or REFINE_REPO)." };
  const busy = await first<{ id: string }>(
    "SELECT id FROM refine_runs WHERE status IN ('requested', 'running') AND requested_at > ?",
    new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString(),
  );
  if (busy) return { ok: false, message: "A refinement is already running. Results appear as each lead is finished." };

  const id = newId();
  await run("INSERT INTO refine_runs (id, scope, status, requested_by, requested_at) VALUES (?, ?, 'requested', ?, ?)", id, scope, userId, nowIso());
  const response = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/refine.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "concession-crm",
    },
    body: JSON.stringify({ ref: "main", inputs: { scope, run_id: id } }),
  });
  if (response.status !== 204) {
    const detail = (await response.text()).slice(0, 200);
    await updateRun(id, { status: "failed", message: `GitHub refused to start the job (HTTP ${response.status}).` });
    console.error("[refine] dispatch failed", response.status, detail);
    return { ok: false, message: `GitHub refused to start the job (HTTP ${response.status}). Check the token and repository settings.` };
  }
  return { ok: true, message: "Started. Leads are updated one by one as they're researched; this page shows progress." };
}
