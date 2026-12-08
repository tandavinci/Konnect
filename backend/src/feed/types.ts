export type ItemType = 'post' | 'person' | 'call';
export type Intent = 'crew' | 'recruiter' | 'both';
export type FeedMode = 'for_you' | 'following' | 'rising' | 'nearby';
export type Urgency = 'urgent' | 'normal' | 'planned';

export interface ViewerInterest {
  id: number;
  label: string;
  weight: number;
  source: 'onboarding' | 'profile' | 'inferred';
  ageDays: number;
}

/** Everything the ranker knows about the person looking at the feed. Built from live database reads. */
export interface ViewerContext {
  id: string;
  intent: Intent;
  primaryCraftId: number | null;
  secondaryCraftId: number | null;
  department: string | null;
  city: string | null;
  state: string | null;
  /** Radius used for posts and people, in km. Calls bring their own. */
  radiusKm: number;
  interests: ViewerInterest[];
  /** Interests the viewer did not pick but that sit in the departments of the ones they did. */
  adjacentInterestIds: number[];
  following: string[];
  teammates: string[];
  raveLinks: string[];
  callPeers: string[];
}

export interface Candidate {
  type: ItemType;
  id: string;
  /** Author of a post, the person themselves, or the poster of a call. */
  ownerId: string;
  createdAt: string;
  interestIds: number[];
  craftId: number | null;
  department: string | null;
  craftName?: string | null;
  city: string | null;
  state: string | null;
  /** Straight-line distance in km when both sides have live coordinates. */
  distanceKm: number | null;
  /** Call radius, in km. */
  radiusKm?: number | null;
  /** Weighted reactions, raves or applications that make the item "rising". */
  engagement: number;
  /** 0..1 share of required skills the other side covers. */
  skillOverlap: number;
  /** When the generator already knows how well the craft fits (people). */
  craftMatch?: number | null;
  urgency?: Urgency;
  startsInDays?: number;
  hasProfileContent?: boolean;
  tier: number;
  role?: 'talent' | 'recruiter';
  /** Call title or the open call a person matches, for the reason line. */
  label?: string | null;
  removed?: boolean;
}

export interface Reason {
  code: string;
  text: string;
}

export interface RankedItem {
  type: ItemType;
  id: string;
  ownerId: string;
  score: number;
  reason: Reason;
  fresh: boolean;
  explore: boolean;
}

export interface FeatureValues {
  interest: number;
  craft_skill: number;
  location: number;
  proximity: number;
  velocity: number;
  recency: number;
}
