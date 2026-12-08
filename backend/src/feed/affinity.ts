import { ActivityEvent } from '../validators/events.validators';

export interface ViewerInterestLike {
  id: number;
  label: string;
  weight: number;
  source: 'onboarding' | 'profile' | 'inferred';
  ageDays: number;
}

export interface AffinityRow {
  interest_id: number;
  label: string;
  /** Score already decayed to now. */
  score: number;
}

/** How much one point of affinity moves an interest weight. A score of 5 reaches the 1.5 cap. */
export const AFFINITY_TO_WEIGHT = 0.3;
export const AFFINITY_MIN = -2;
export const AFFINITY_MAX = 5;

/** Affinity loses 2 percent a day. Applied when reading and when the rollup adds new points. */
export const AFFINITY_DAILY_DECAY = 0.98;

export const clampAffinity = (x: number) => Math.min(AFFINITY_MAX, Math.max(AFFINITY_MIN, x));

/**
 * Fold learned affinity into the viewer's interests. A picked interest gets its weight moved up or down
 * (never below 0, never above 1.5); an interest the viewer never picked appears as 'inferred' when its
 * affinity is positive. Pure, so the ranker tests can use it without a database.
 */
export function applyAffinity<T extends ViewerInterestLike>(interests: T[], rows: AffinityRow[]): ViewerInterestLike[] {
  const byId = new Map<number, ViewerInterestLike>(interests.map((i) => [i.id, { ...i }]));
  for (const r of rows) {
    const delta = clampAffinity(r.score) * AFFINITY_TO_WEIGHT;
    const existing = byId.get(r.interest_id);
    if (existing) {
      existing.weight = Math.min(1.5, Math.max(0, existing.weight + delta));
    } else if (delta > 0.01) {
      byId.set(r.interest_id, { id: r.interest_id, label: r.label, weight: Math.min(1.5, delta), source: 'inferred', ageDays: 0 });
    }
  }
  return [...byId.values()];
}

/** Signal weights from the plan (3.6). Dwell counts only past 5 seconds; skip means visible under a second. */
export function affinityDelta(e: Pick<ActivityEvent, 'type' | 'value'>): number {
  switch (e.type) {
    case 'react': return 1;
    case 'comment': return 2;
    case 'apply': return 3;
    case 'message_start': return 1.5;
    case 'ad_click': return 0.5;
    case 'hide': return -2;
    case 'report': return -2;
    case 'dwell': return (e.value ?? 0) > 5000 ? 0.5 : 0;
    case 'skip': return -0.2;
    default: return 0;
  }
}
