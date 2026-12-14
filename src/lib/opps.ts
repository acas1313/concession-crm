/** Reading leads (opportunities) with their company and event, and the changes owners make to them. */
import { STAGE_IDS, stageLabel } from "./constants";
import { all, batch, first, stmt, type Param } from "./db";
import { computeScore, parseRatings, tierFor, type Ratings } from "./scoring";
import type { Settings } from "./settings";
import type { User } from "./users";
import { newId, nowIso } from "./util";

export interface Opp {
  id: string;
  company_id: string | null;
  event_id: string | null;
  title: string;
  segment: string;
  territory: string | null;
  distance_miles: number | null;
  stage: string;
  owner_id: string | null;
  next_action: string | null;
  next_action_date: string | null;
  ratings: string;
  score: number | null;
  tier: string | null;
  confidence: string | null;
  score_note: string | null;
  application_url: string | null;
  application_opens: string | null;
  application_deadline: string | null;
  application_status: string | null;
  vendor_fee: number | null;
  est_revenue: number | null;
  est_cost: number | null;
  notes: string | null;
  source_url: string | null;
  created_at: string;
  updated_at: string;
  /** When an owner first opened the lead. Empty = new, not looked at yet. */
  seen_at: string | null;
  // Joined:
  company_name: string | null;
  owner_name: string | null;
  event_name: string | null;
  start_date: string | null;
  end_date: string | null;
  city: string | null;
  state: string | null;
}

export const OPP_SELECT = `
  SELECT o.*, c.name AS company_name, u.name AS owner_name, e.name AS event_name, e.start_date, e.end_date,
         COALESCE(e.city, c.city) AS city, COALESCE(e.state, c.state) AS state
  FROM opportunities o
  LEFT JOIN companies c ON c.id = o.company_id
  LEFT JOIN events e ON e.id = o.event_id
  LEFT JOIN users u ON u.id = o.owner_id`;

export const getOpp = (id: string) => first<Opp>(`${OPP_SELECT} WHERE o.id = ?`, id);

export const listOpps = (where: string, params: Param[] = [], order = "o.updated_at DESC", limit = 500) =>
  all<Opp>(`${OPP_SELECT} WHERE ${where} ORDER BY ${order} LIMIT ${limit}`, ...params);

export function activity(fields: {
  opportunityId?: string | null;
  companyId?: string | null;
  contactId?: string | null;
  userId?: string | null;
  kind: string;
  status?: string | null;
  subject?: string | null;
  body?: string | null;
}): D1PreparedStatement {
  return stmt(
    "INSERT INTO activities (id, opportunity_id, company_id, contact_id, user_id, kind, status, subject, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    newId(), fields.opportunityId, fields.companyId, fields.contactId, fields.userId, fields.kind, fields.status, fields.subject, fields.body, nowIso(),
  );
}

/** Moves a lead to a stage and records who did it. Returns false for an unknown lead or stage, or no change. */
export async function setStage(id: string, stage: string, user: User): Promise<boolean> {
  if (!STAGE_IDS.includes(stage)) return false;
  const current = await first<{ stage: string; company_id: string | null }>("SELECT stage, company_id FROM opportunities WHERE id = ?", id);
  if (!current || current.stage === stage) return false;
  await batch([
    stmt("UPDATE opportunities SET stage = ?, updated_at = ? WHERE id = ?", stage, nowIso(), id),
    activity({ opportunityId: id, companyId: current.company_id, userId: user.id, kind: "stage", subject: `${stageLabel(current.stage)} → ${stageLabel(stage)}` }),
  ]);
  return true;
}

/** The statement that stores a lead's ratings with the score and tier they produce. */
export function scoreStatement(id: string, ratings: Ratings, settings: Settings, extra: { confidence?: string | null; note?: string | null } = {}): D1PreparedStatement {
  const { score } = computeScore(ratings, settings.weights);
  return stmt(
    "UPDATE opportunities SET ratings = ?, score = ?, tier = ?, confidence = COALESCE(?, confidence), score_note = COALESCE(?, score_note), updated_at = ? WHERE id = ?",
    JSON.stringify(ratings), score, tierFor(score, settings.tiers), extra.confidence, extra.note, nowIso(), id,
  );
}

/** Re-scores every rated lead after the weights or tier cut-offs change. */
export async function rescoreAll(settings: Settings): Promise<void> {
  const rows = await all<{ id: string; ratings: string }>("SELECT id, ratings FROM opportunities WHERE ratings != '{}'");
  await batch(
    rows.map((row) => {
      const { score } = computeScore(parseRatings(row.ratings), settings.weights);
      return stmt("UPDATE opportunities SET score = ?, tier = ? WHERE id = ?", score, tierFor(score, settings.tiers), row.id);
    }),
  );
}
