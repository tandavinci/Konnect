import {
  EXPLORE_EVERY, FRESH_HOURS, FRESH_SHARE, MAX_TYPE_RUN, MIX, ONBOARDING_DECAY_DAYS, OWNER_GAP, PAGE_SIZE,
  PAID_BOOST_ENABLED, PAID_BOOST_MULTIPLIER, POST_WINDOW_RECENCY_HOURS, PROXIMITY, SNAPSHOT_SIZE, URGENCY_VALUE, WEIGHTS,
} from './weights';
import { Candidate, FeatureValues, FeedMode, ItemType, RankedItem, Reason, ViewerContext } from './types';

/**
 * Pure ranking: no database, no clock, no randomness. The same input gives the same output.
 * Every feature is 0..1, score = sum(weight * feature) * quality gate.
 */

const HOUR_MS = 3_600_000;
const TYPES: ItemType[] = ['post', 'call', 'person'];

export const itemKey = (type: ItemType | 'ad', id: string) => `${type}:${id}`;

function ageHours(c: Candidate, now: number): number {
  return Math.max(0, (now - new Date(c.createdAt).getTime()) / HOUR_MS);
}

function craftFit(v: ViewerContext, craftId: number | null, department: string | null): number {
  if (craftId != null && craftId === v.primaryCraftId) return 1.0;
  if (craftId != null && craftId === v.secondaryCraftId) return 0.6;
  if (department && department === v.department) return 0.3;
  return 0;
}

function interestValue(v: ViewerContext, c: Candidate): { value: number; best: string | null } {
  if (c.interestIds.length === 0 || v.interests.length === 0) return { value: 0, best: null };
  const byId = new Map(v.interests.map((i) => [i.id, i]));
  let sum = 0;
  let best: { w: number; label: string } | null = null;
  for (const id of new Set(c.interestIds)) {
    const i = byId.get(id);
    if (!i) continue;
    // Onboarding picks decay from 1.0 to half over 60 days; other sources keep their weight. Capped at 1.5.
    const decayed = i.source === 'onboarding' ? i.weight * (1 - 0.5 * Math.min(1, i.ageDays / ONBOARDING_DECAY_DAYS)) : i.weight;
    const w = Math.min(1.5, decayed);
    sum += w;
    if (!best || w > best.w) best = { w, label: i.label };
  }
  return { value: Math.min(1, sum / 2), best: best?.label ?? null };
}

function locationValue(v: ViewerContext, c: Candidate): number {
  const radius = c.radiusKm && c.radiusKm > 0 ? c.radiusKm : v.radiusKm;
  let within = 0;
  if (c.distanceKm != null && c.distanceKm <= radius) within = 1 - c.distanceKm / radius;
  let named = 0;
  if (c.city && v.city && c.city.toLowerCase() === v.city.toLowerCase()) named = 0.8;
  else if (c.state && v.state && c.state.toLowerCase() === v.state.toLowerCase()) named = 0.4;
  return Math.max(within, named);
}

type Relation = 'teammate' | 'following' | 'rave' | 'callPeer' | null;

function relationOf(v: ViewerContext, ownerId: string): { value: number; relation: Relation } {
  if (v.teammates.includes(ownerId)) return { value: PROXIMITY.teammate, relation: 'teammate' };
  if (v.following.includes(ownerId)) return { value: PROXIMITY.following, relation: 'following' };
  if (v.raveLinks.includes(ownerId)) return { value: PROXIMITY.rave, relation: 'rave' };
  if (v.callPeers.includes(ownerId)) return { value: PROXIMITY.callPeer, relation: 'callPeer' };
  return { value: 0, relation: null };
}

function recencyValue(c: Candidate, now: number): number {
  const age = ageHours(c, now);
  if (c.type === 'post') return Math.exp(-age / POST_WINDOW_RECENCY_HOURS);
  if (c.type === 'call') {
    const urgency = URGENCY_VALUE[c.urgency ?? 'normal'];
    const days = Math.max(0, c.startsInDays ?? 14);
    return 0.7 * urgency + 0.3 * Math.exp(-days / 14);
  }
  const ageDays = age / 24;
  return c.hasProfileContent && ageDays < 14 ? 1 - ageDays / 14 : 0;
}

function rawVelocity(c: Candidate, now: number): number {
  const age = c.type === 'person' ? Math.max(24, ageHours(c, now)) : ageHours(c, now);
  return Math.log1p(Math.max(0, c.engagement)) / Math.pow(age + 2, 1.5);
}

/** 95th percentile of the positive raw values; falls back to the max when there are few. */
function percentile95(values: number[]): number {
  const sorted = values.filter((x) => x > 0).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)];
}

interface Scored {
  c: Candidate;
  key: string;
  features: FeatureValues;
  score: number;
  fresh: boolean;
  explore: boolean;
  bestInterest: string | null;
  relation: Relation;
}

export function scoreAll(v: ViewerContext, candidates: Candidate[], now: number): Scored[] {
  const p95: Record<ItemType, number> = { post: 0, person: 0, call: 0 };
  for (const t of TYPES) p95[t] = percentile95(candidates.filter((c) => c.type === t).map((c) => rawVelocity(c, now)));
  const picked = new Set(v.interests.map((i) => i.id));
  const adjacent = new Set(v.adjacentInterestIds);

  return candidates.map((c) => {
    const { value: interest, best } = interestValue(v, c);
    const fit = c.craftMatch != null ? c.craftMatch : craftFit(v, c.craftId, c.department);
    const craft_skill = c.type === 'post' ? fit : Math.min(1, 0.7 * fit + 0.3 * c.skillOverlap);
    const { value: proximity, relation } = relationOf(v, c.ownerId);
    const raw = rawVelocity(c, now);
    const velocity = p95[c.type] > 0 ? Math.min(1, raw / p95[c.type]) : 0;
    const features: FeatureValues = {
      interest, craft_skill, location: locationValue(v, c), proximity, velocity, recency: recencyValue(c, now),
    };
    const w = WEIGHTS[c.type];
    let score = 0;
    for (const k of Object.keys(features) as (keyof FeatureValues)[]) score += w[k] * features[k];
    // Quality gate: removed items never rank.
    if (c.removed) score = 0;
    if (PAID_BOOST_ENABLED && c.tier > 0 && c.type !== 'call') score *= PAID_BOOST_MULTIPLIER;
    const explore = c.type === 'post'
      && c.interestIds.some((id) => adjacent.has(id))
      && !c.interestIds.some((id) => picked.has(id));
    return {
      c, key: itemKey(c.type, c.id), features, score, explore, bestInterest: best, relation,
      fresh: ageHours(c, now) < FRESH_HOURS,
    };
  });
}

function reasonFor(s: Scored, v: ViewerContext): Reason {
  const w = WEIGHTS[s.c.type];
  if (s.explore) return { code: 'explore', text: 'Close to the crafts you picked' };
  const contributions = (Object.keys(s.features) as (keyof FeatureValues)[])
    .map((k) => ({ k, value: w[k] * s.features[k] }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value || (a.k < b.k ? -1 : 1));
  const top = contributions[0]?.k;
  switch (top) {
    case 'interest':
      return { code: 'interest', text: `Matches your interest: ${s.bestInterest}` };
    case 'craft_skill':
      if (s.c.type === 'call') return { code: 'hiring_in_craft', text: 'Hiring in your craft' };
      if (s.c.type === 'person') {
        return s.c.role === 'recruiter'
          ? { code: 'hiring_in_craft', text: 'Hiring in your craft' }
          : { code: 'talent_match', text: s.c.label ? `Fits your call: ${s.c.label}` : 'Matches the crafts you hire for' };
      }
      return { code: 'craft', text: s.c.craftName ? `From a ${s.c.craftName}` : 'From someone in your craft' };
    case 'location':
      return { code: 'near', text: 'Near you' };
    case 'proximity':
      if (s.relation === 'teammate') return { code: 'team', text: 'On a team with you' };
      if (s.relation === 'following') return { code: 'following', text: 'You follow them' };
      if (s.relation === 'rave') return { code: 'raved', text: 'Connected through a Rave' };
      return { code: 'call_peer', text: 'From a crew call you are on' };
    case 'velocity':
      return { code: 'rising', text: 'Getting reactions right now' };
    case 'recency':
      if (s.c.type === 'call') return { code: 'urgent', text: 'Starts soon' };
      if (s.c.type === 'person') return { code: 'new_profile', text: 'New on Konnect' };
      return { code: 'new', text: 'New today' };
    default:
      return { code: 'general', text: v.intent === 'crew' ? 'Picked for working crew' : 'Picked for you' };
  }
}

const byScore = (a: Scored, b: Scored) =>
  b.score - a.score || new Date(b.c.createdAt).getTime() - new Date(a.c.createdAt).getTime() || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);

export interface RankArgs {
  viewer: ViewerContext;
  candidates: Candidate[];
  now: number;
  mode?: FeedMode;
  hidden?: ReadonlySet<string>;
  seen?: ReadonlySet<string>;
  limit?: number;
}

export function rankFeed(args: RankArgs): RankedItem[] {
  const { viewer, now } = args;
  const mode = args.mode ?? 'for_you';
  const limit = args.limit ?? SNAPSHOT_SIZE;
  const hidden = args.hidden ?? new Set<string>();
  const seen = args.seen ?? new Set<string>();

  // Hidden and seen items are dropped first; the viewer's own items never show up.
  const seenKeys = new Set<string>();
  const live = args.candidates.filter((c) => {
    const key = itemKey(c.type, c.id);
    if (seenKeys.has(key) || hidden.has(key) || seen.has(key) || c.ownerId === viewer.id) return false;
    seenKeys.add(key);
    return true;
  });

  let scored = scoreAll(viewer, live, now).filter((s) => s.score > 0);

  if (mode === 'following') scored = scored.filter((s) => s.c.type === 'post' && s.relation === 'following');
  if (mode === 'rising') scored = scored.filter((s) => s.c.type === 'post' && s.c.engagement > 0);
  if (mode === 'nearby') scored = scored.filter((s) => s.features.location > 0);

  const order: (a: Scored, b: Scored) => number =
    mode === 'rising' ? (a, b) => b.features.velocity - a.features.velocity || byScore(a, b)
      : mode === 'nearby' ? (a, b) => b.features.location - a.features.location || byScore(a, b)
        : byScore;

  const lanes: Record<ItemType, Scored[]> = { post: [], call: [], person: [] };
  for (const s of scored.sort(order)) lanes[s.c.type].push(s);

  const mix: Record<ItemType, number> =
    mode === 'for_you' || mode === 'nearby' ? MIX[viewer.intent] : { post: 1, call: 0, person: 0 };

  const used = new Set<string>();
  const out: RankedItem[] = [];
  const recentOwners: string[] = [];
  const picked: Record<ItemType, number> = { post: 0, call: 0, person: 0 };
  const lastTypes: ItemType[] = [];
  const freshNeeded = Math.ceil(FRESH_SHARE * PAGE_SIZE);
  let freshInPage = 0;

  const ownerOk = (s: Scored) => !recentOwners.includes(s.c.ownerId);
  const firstValid = (list: Scored[], pred: (s: Scored) => boolean = () => true) =>
    list.find((s) => !used.has(s.key) && ownerOk(s) && pred(s)) ?? null;
  const remaining = () => TYPES.some((t) => lanes[t].some((s) => !used.has(s.key)));

  while (out.length < limit && remaining()) {
    const p = out.length;
    const pagePos = p % PAGE_SIZE;
    if (pagePos === 0) freshInPage = 0;
    let pick: Scored | null = null;

    // 1. Exploration slot: an adjacent-interest post the member did not pick.
    if (mode === 'for_you' && p % EXPLORE_EVERY === EXPLORE_EVERY - 1) pick = firstValid(lanes.post, (s) => s.explore);

    // 2. Freshness: when the page is about to run out of room, take the best fresh item.
    if (!pick && mode === 'for_you') {
      const slotsLeft = PAGE_SIZE - pagePos;
      const need = freshNeeded - freshInPage;
      if (need > 0 && slotsLeft <= need) {
        const all = TYPES.flatMap((t) => lanes[t]).sort(order);
        pick = firstValid(all, (s) => s.fresh);
      }
    }

    // 3. Quotas: the type furthest below its target share goes next, within the run limit.
    if (!pick) {
      const runType = lastTypes.length >= MAX_TYPE_RUN && lastTypes.slice(-MAX_TYPE_RUN).every((t) => t === lastTypes[lastTypes.length - 1])
        ? lastTypes[lastTypes.length - 1] : null;
      const ordered = [...TYPES]
        .filter((t) => mix[t] > 0)
        .sort((a, b) => (mix[b] * (p + 1) - picked[b]) - (mix[a] * (p + 1) - picked[a]) || TYPES.indexOf(a) - TYPES.indexOf(b));
      for (const t of ordered) {
        if (t === runType) continue;
        pick = firstValid(lanes[t]);
        if (pick) break;
      }
      if (!pick && runType) pick = firstValid(lanes[runType]);
    }

    // 4. Fallbacks so a thin candidate set still fills the page: owner gap, then anything left.
    if (!pick) pick = firstValid(TYPES.flatMap((t) => lanes[t]).sort(order));
    if (!pick) pick = TYPES.flatMap((t) => lanes[t]).sort(order).find((s) => !used.has(s.key)) ?? null;
    if (!pick) break;

    used.add(pick.key);
    picked[pick.c.type]++;
    lastTypes.push(pick.c.type);
    recentOwners.push(pick.c.ownerId);
    if (recentOwners.length > OWNER_GAP) recentOwners.shift();
    if (pick.fresh) freshInPage++;
    out.push({
      type: pick.c.type, id: pick.c.id, ownerId: pick.c.ownerId, score: Math.round(pick.score * 10000) / 10000,
      reason: reasonFor(pick, viewer), fresh: pick.fresh, explore: pick.explore,
    });
  }
  return out;
}
