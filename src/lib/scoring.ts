/**
 * Opportunity score: each criterion is rated 0-10 by a person (or later by AI)
 * and multiplied by its weight. Criteria nobody has rated are left out, never
 * guessed, and the score says how much of the weight it rests on.
 */
import { CRITERIA, type CriterionKey } from "./constants";

export type Ratings = Partial<Record<CriterionKey, number>>;
export type Weights = Record<CriterionKey, number>;
export interface Tiers {
  a: number;
  b: number;
  c: number;
}

export const DEFAULT_WEIGHTS = Object.fromEntries(CRITERIA.map((c) => [c.key, c.weight])) as Weights;
export const DEFAULT_TIERS: Tiers = { a: 85, b: 70, c: 50 };

export function parseRatings(json: string | null | undefined): Ratings {
  const out: Ratings = {};
  try {
    const raw = JSON.parse(json || "{}") as Record<string, unknown>;
    for (const c of CRITERIA) {
      const v = raw?.[c.key];
      if (typeof v === "number" && v >= 0 && v <= 10) out[c.key] = v;
    }
  } catch {
    // Unreadable ratings count as not rated.
  }
  return out;
}

export interface ScoreResult {
  /** 0-100 over the rated criteria; null when nothing is rated. */
  score: number | null;
  rated: number;
  /** Percent of total weight the score rests on. */
  coverage: number;
}

export function computeScore(ratings: Ratings, weights: Weights): ScoreResult {
  let sum = 0;
  let ratedWeight = 0;
  let totalWeight = 0;
  let rated = 0;
  for (const c of CRITERIA) {
    const w = weights[c.key] ?? 0;
    totalWeight += w;
    const r = ratings[c.key];
    if (r === undefined) continue;
    rated += 1;
    ratedWeight += w;
    sum += r * w;
  }
  if (rated === 0 || ratedWeight === 0) return { score: null, rated, coverage: 0 };
  return {
    score: Math.round((sum / ratedWeight) * 100) / 10,
    rated,
    coverage: totalWeight ? Math.round((ratedWeight / totalWeight) * 100) : 0,
  };
}

export function tierFor(score: number | null, tiers: Tiers): "A" | "B" | "C" | "D" | null {
  if (score === null) return null;
  if (score >= tiers.a) return "A";
  if (score >= tiers.b) return "B";
  if (score >= tiers.c) return "C";
  return "D";
}
