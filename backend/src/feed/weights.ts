import { FeatureValues, Intent, ItemType } from './types';

/**
 * Feature weights per item type. Each column sums to 1.0 so a score is comparable inside a type.
 * Cross-type order comes from the interleave quotas below. Change a weight only with a test update.
 */
export const WEIGHTS: Record<ItemType, FeatureValues> = {
  post: { interest: 0.35, craft_skill: 0.15, location: 0.10, proximity: 0.10, velocity: 0.15, recency: 0.15 },
  person: { interest: 0.20, craft_skill: 0.35, location: 0.15, proximity: 0.15, velocity: 0.10, recency: 0.05 },
  call: { interest: 0.15, craft_skill: 0.35, location: 0.20, proximity: 0.05, velocity: 0.05, recency: 0.20 },
};

/** Share of each type in a page, by what the member is here to do. */
export const MIX: Record<Intent, Record<ItemType, number>> = {
  crew: { post: 0.55, call: 0.25, person: 0.20 },
  recruiter: { post: 0.45, person: 0.40, call: 0.15 },
  both: { post: 0.50, call: 0.20, person: 0.30 },
};

/** Proximity values by relationship. Following sits between a Rave link and a teammate. */
export const PROXIMITY = { teammate: 1.0, following: 0.8, rave: 0.7, callPeer: 0.5 } as const;

/** Paid boost exists but is off until the product decision is made. Tests assert it stays off. */
export const PAID_BOOST_ENABLED = false;
export const PAID_BOOST_MULTIPLIER = 1.10;

export const PAGE_SIZE = 20;
export const SNAPSHOT_SIZE = 120;
export const SNAPSHOT_TTL_SECONDS = 15 * 60;
/** At least this share of each page must be under FRESH_HOURS old, when that many candidates exist. */
export const FRESH_SHARE = 0.2;
export const FRESH_HOURS = 24;
/** The same owner may not appear twice within this many positions. */
export const OWNER_GAP = 10;
/** Every Nth slot goes to an adjacent-interest post the member did not pick (10 percent). */
export const EXPLORE_EVERY = 10;
/** No more than this many items of one type in a row. */
export const MAX_TYPE_RUN = 3;
export const POST_WINDOW_RECENCY_HOURS = 36;
export const ONBOARDING_DECAY_DAYS = 60;
export const URGENCY_VALUE = { urgent: 1.0, normal: 0.6, planned: 0.3 } as const;
