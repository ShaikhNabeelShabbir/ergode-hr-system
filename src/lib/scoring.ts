import type { SkillMatchStatus, SkillPriority } from '@/types/database';

export interface ScoreRow {
  priority: SkillPriority;
  weight?: number;
  status: SkillMatchStatus;
}

const STATUS_VALUE: Record<SkillMatchStatus, number> = {
  matched: 1,
  partial: 0.5,
  missing: 0,
};

// ---------------------------------------------------------------------------
// Deterministic Skill-Match Scoring (Client Mirror of Edge Function Scoring)
// The LLM never invents the final percentage. Scores are computed directly
// from matched (1.0), partial (0.5), and missing (0.0) requirement statuses.
// ---------------------------------------------------------------------------
export function calculateMatchPercentage(
  rows: ScoreRow[],
  requiredWeightPct = 75,
  preferredWeightPct = 25,
): number | null {
  if (rows.length === 0) return null;

  const required = rows.filter((r) => r.priority === 'required');
  const preferred = rows.filter((r) => r.priority === 'preferred');

  const avg = (bucket: ScoreRow[]): number | null => {
    if (bucket.length === 0) return null;
    const totalW = bucket.reduce((sum, item) => sum + (item.weight && item.weight > 0 ? item.weight : 1), 0);
    if (totalW === 0) return null;
    const earned = bucket.reduce(
      (sum, item) => sum + STATUS_VALUE[item.status] * (item.weight && item.weight > 0 ? item.weight : 1),
      0,
    );
    return earned / totalW;
  };

  const reqAvg = avg(required);
  const prefAvg = avg(preferred);

  let ratio: number;
  if (reqAvg !== null && prefAvg !== null) {
    const denom = requiredWeightPct + preferredWeightPct || 100;
    ratio = (reqAvg * requiredWeightPct + prefAvg * preferredWeightPct) / denom;
  } else if (reqAvg !== null) {
    ratio = reqAvg;
  } else if (prefAvg !== null) {
    ratio = prefAvg;
  } else {
    return null;
  }

  return Math.round(ratio * 1000) / 10;
}

/** Builds a readable tooltip explanation of how the match percentage was calculated. */
export function formatScoreBreakdown(
  rows: ScoreRow[],
  requiredWeightPct = 75,
  preferredWeightPct = 25,
): string {
  const req = rows.filter((r) => r.priority === 'required');
  const pref = rows.filter((r) => r.priority === 'preferred');

  const count = (bucket: ScoreRow[], s: SkillMatchStatus) =>
    bucket.filter((r) => r.status === s).length;

  const parts: string[] = [];
  if (req.length > 0) {
    parts.push(
      `Required (${pref.length > 0 ? `${requiredWeightPct}%` : '100%'}): ${count(req, 'matched')} matched, ${count(req, 'partial')} partial, ${count(req, 'missing')} missing`,
    );
  }
  if (pref.length > 0) {
    parts.push(
      `Preferred (${req.length > 0 ? `${preferredWeightPct}%` : '100%'}): ${count(pref, 'matched')} matched, ${count(pref, 'partial')} partial, ${count(pref, 'missing')} missing`,
    );
  }
  return parts.length > 0 ? parts.join(' · ') : 'No skill requirements configured.';
}
