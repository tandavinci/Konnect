import { Candidate, Intent, ItemType, ViewerContext } from '../../src/feed/types';

/** Fixed clock for every ranker test. */
export const NOW = Date.parse('2026-03-10T12:00:00.000Z');
export const hoursAgo = (h: number) => new Date(NOW - h * 3_600_000).toISOString();

// Interest ids used in the fixtures. 1 and 2 are crafts, 25 is a genre, 37 and 38 are topics.
export const I = { director: 1, dop: 3, editor: 6, drama: 25, lighting: 38, gear: 37, sound: 40 };

export function viewer(over: Partial<ViewerContext> = {}): ViewerContext {
  return {
    id: 'viewer',
    intent: 'both',
    primaryCraftId: 3,
    secondaryCraftId: 4,
    department: 'Camera',
    city: 'Mumbai',
    state: 'Maharashtra',
    radiusKm: 50,
    interests: [
      { id: I.dop, label: 'Cinematographer', weight: 1, source: 'onboarding', ageDays: 2 },
      { id: I.lighting, label: 'Lighting', weight: 1, source: 'onboarding', ageDays: 2 },
      { id: I.drama, label: 'Drama', weight: 1, source: 'onboarding', ageDays: 2 },
    ],
    adjacentInterestIds: [I.editor],
    following: [], teammates: [], raveLinks: [], callPeers: [],
    ...over,
  };
}

let seq = 0;
export function cand(type: ItemType, over: Partial<Candidate> = {}): Candidate {
  seq++;
  return {
    type,
    id: `${type}-${seq}`,
    ownerId: over.ownerId ?? `owner-${type}-${seq}`,
    createdAt: hoursAgo(30),
    interestIds: [],
    craftId: null,
    department: null,
    city: null,
    state: null,
    distanceKm: null,
    engagement: 0,
    skillOverlap: 0,
    tier: 0,
    ...over,
  };
}

export const post = (over: Partial<Candidate> = {}) => cand('post', over);
export const call = (over: Partial<Candidate> = {}) => cand('call', { urgency: 'normal', startsInDays: 10, ...over });
export const person = (over: Partial<Candidate> = {}) => cand('person', { hasProfileContent: true, ...over });

/** A varied pool: 12 owners, 40 items across the three types, a mix of ages, tags and places. */
export function pool(): Candidate[] {
  seq = 100;
  const items: Candidate[] = [];
  const owners = Array.from({ length: 12 }, (_, i) => `o${i}`);
  for (let i = 0; i < 24; i++) {
    items.push(post({
      id: `p${i}`, ownerId: owners[i % 12], createdAt: hoursAgo(1 + i * 3),
      interestIds: i % 3 === 0 ? [I.lighting] : i % 3 === 1 ? [I.drama, I.gear] : [I.editor],
      craftId: i % 2 ? 3 : 6, department: i % 2 ? 'Camera' : 'Post', city: i % 4 === 0 ? 'Mumbai' : 'Pune',
      engagement: (i * 7) % 11,
    }));
  }
  for (let i = 0; i < 8; i++) {
    items.push(call({
      id: `c${i}`, ownerId: `cp${i}`, createdAt: hoursAgo(2 + i * 10), craftId: i % 2 ? 3 : 8,
      department: i % 2 ? 'Camera' : 'Sound', city: i % 3 ? 'Mumbai' : 'Delhi', distanceKm: i % 3 ? 5 + i : 800,
      radiusKm: 40, skillOverlap: (i % 4) / 4, urgency: (['urgent', 'normal', 'planned'] as const)[i % 3], startsInDays: i + 1,
      engagement: i,
    }));
  }
  for (let i = 0; i < 8; i++) {
    items.push(person({
      id: `u${i}`, ownerId: `u${i}`, createdAt: hoursAgo(24 * (3 + i * 5)), craftId: i % 2 ? 3 : 9,
      department: i % 2 ? 'Camera' : 'Art', city: 'Mumbai', skillOverlap: (i % 3) / 3, craftMatch: i % 2 ? 1 : 0.3,
      role: i % 2 ? 'talent' : 'recruiter', engagement: i % 5, interestIds: [I.dop],
    }));
  }
  return items;
}

export const INTENTS: Intent[] = ['crew', 'recruiter', 'both'];
