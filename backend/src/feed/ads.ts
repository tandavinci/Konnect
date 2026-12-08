import { redis, isRedisConnected } from '../config/redis';
import { query } from '../config/database';
import { parseSafeHttpsUrl } from '../utils/url';
import { KEYS, utcDay } from '../services/events.service';
import { ViewerContext } from './types';
import { SnapshotItem } from './snapshot';

/** Slot rules. Changed only with a test update. */
export const AD_RULES = {
  /** Number of organic items before the first ad (so an ad is never in the first 5). */
  firstAfter: 5,
  /** Organic items between two ads. */
  gap: 8,
  maxPerSession: 3,
  maxPerAdPerUserPerDay: 2,
  candidateLimit: 20,
} as const;

export interface AdCandidate {
  id: string;
  score: number;
}

export interface AdCard {
  id: string;
  advertiser_name: string;
  headline: string;
  body: string;
  media_url: string | null;
  cta_label: string;
  cta_url: string;
  /** Always "Sponsored". */
  label: 'Sponsored';
}

/**
 * Place ads into an organic list. Pure: no clock, no I/O.
 * First ad after 5 organic items, then at least 8 organic items between ads, at most 3 per session,
 * and an ad never repeats inside one session. `ads` must already be ordered best first.
 */
export function slotAds(organic: SnapshotItem[], ads: AdCandidate[]): SnapshotItem[] {
  const out: SnapshotItem[] = [];
  const queue = ads.map((a) => a.id).filter((id, i, all) => all.indexOf(id) === i);
  let placed = 0;
  let sinceAd = 0;
  for (const item of organic) {
    const needed = placed === 0 ? AD_RULES.firstAfter : AD_RULES.gap;
    if (queue.length > 0 && placed < AD_RULES.maxPerSession && sinceAd >= needed) {
      out.push({ type: 'ad', id: queue.shift()!, reason: { code: 'sponsored', text: 'Sponsored' } });
      placed += 1;
      sinceAd = 0;
    }
    out.push(item);
    sinceAd += 1;
  }
  return out;
}

interface AdRow {
  id: string;
  interest_ids: number[];
  craft_ids: number[];
  city: string | null;
}

/** Active house ads that match the viewer's interests, craft or city, best first. */
export async function loadAdCandidates(viewer: ViewerContext): Promise<AdCandidate[]> {
  const rows = await query(
    `SELECT id, interest_ids, craft_ids, city FROM ad_campaigns
     WHERE kind = 'house' AND status = 'active' AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW())
     ORDER BY created_at, id LIMIT $1`,
    [AD_RULES.candidateLimit]
  );
  const mine = new Map(viewer.interests.map((i) => [i.id, i.weight]));
  const crafts = [viewer.primaryCraftId, viewer.secondaryCraftId].filter((c): c is number => c != null);
  const out: AdCandidate[] = [];
  for (const ad of rows.rows as AdRow[]) {
    const targeted = ad.interest_ids.length > 0 || ad.craft_ids.length > 0 || !!ad.city;
    const interest = ad.interest_ids.reduce((s, id) => s + (mine.get(id) ?? 0), 0);
    const craft = ad.craft_ids.some((c) => crafts.includes(c)) ? 1 : 0;
    const city = ad.city && viewer.city && ad.city.toLowerCase() === viewer.city.toLowerCase() ? 1 : 0;
    const score = Math.min(1, interest / 2) + craft + city;
    if (targeted && score === 0) continue; // targeted at someone else
    out.push({ id: ad.id, score: targeted ? score : 0.05 });
  }
  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

/**
 * Ads for one feed session, or none. Fails closed: if Redis is down the per-user daily cap cannot be checked,
 * so no ad is shown. Using an ad here counts one use against its 2-a-day cap for this member.
 */
export async function pickAds(userId: string, candidates: AdCandidate[]): Promise<AdCandidate[]> {
  if (candidates.length === 0 || !isRedisConnected()) return [];
  try {
    const day = utcDay();
    const keys = candidates.map((c) => `adcap:${userId}:${c.id}:${day}`);
    const counts = await redis.mget(...keys);
    const eligible = candidates.filter((_, i) => Number(counts[i] ?? 0) < AD_RULES.maxPerAdPerUserPerDay);
    const chosen = eligible.slice(0, AD_RULES.maxPerSession);
    if (chosen.length === 0) return [];
    const pipe = redis.pipeline();
    for (const c of chosen) {
      const key = `adcap:${userId}:${c.id}:${day}`;
      pipe.incr(key);
      pipe.expire(key, 36 * 3600);
    }
    await pipe.exec();
    return chosen;
  } catch {
    return [];
  }
}

/** Live ad rows for a page. Ads that ended, were paused or have an unsafe link are dropped. */
export async function hydrateAds(ids: string[]): Promise<Map<string, AdCard>> {
  if (ids.length === 0) return new Map();
  const r = await query(
    `SELECT id, advertiser_name, headline, body, media_url, cta_label, cta_url FROM ad_campaigns
     WHERE id = ANY($1::uuid[]) AND kind = 'house' AND status = 'active' AND starts_at <= NOW() AND (ends_at IS NULL OR ends_at > NOW())`,
    [ids]
  );
  const out = new Map<string, AdCard>();
  for (const row of r.rows) {
    if (!parseSafeHttpsUrl(row.cta_url)) continue;
    out.set(row.id, { ...row, label: 'Sponsored' as const });
  }
  return out;
}

/** Count that an ad was served on a page. No member id is stored with it. */
export async function countAdServed(adIds: string[]): Promise<void> {
  if (adIds.length === 0 || !isRedisConnected()) return;
  try {
    const day = utcDay();
    const pipe = redis.pipeline();
    for (const id of adIds) {
      pipe.hincrby(KEYS.adStat(id, day), 'impressions', 1);
      pipe.sadd(KEYS.adDirty, `${id}:${day}`);
    }
    await pipe.exec();
  } catch {
    // Impressions are a soft count; losing one does not matter.
  }
}
