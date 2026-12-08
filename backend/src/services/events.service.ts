import { redis, isRedisConnected } from '../config/redis';
import { pool, query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { affinityDelta } from '../feed/affinity';
import {
  ActivityEvent, FUNCTIONAL_EVENTS, TRACKING_EVENTS,
} from '../validators/events.validators';

const FUNCTIONAL = new Set<string>(FUNCTIONAL_EVENTS);
const TRACKING = new Set<string>(TRACKING_EVENTS);

/** Which targets make sense for each event. Anything else is dropped. */
const ALLOWED_TARGETS: Record<string, string[]> = {
  react: ['post'],
  comment: ['post'],
  apply: ['crew_call', 'job'],
  hide: ['post', 'crew_call', 'profile'],
  report: ['post', 'profile'],
  message_start: ['profile', 'job', 'crew_call'],
  ad_click: ['ad'],
  impression: ['post'],
  dwell: ['post'],
  skip: ['post'],
};

const DWELL_CAP_MS = 30_000;
const SEEN_CAP = 2000;
const SEEN_TTL_SECONDS = 7 * 24 * 3600;

export const KEYS = {
  postStat: (id: string) => `pstat:${id}`,
  postDirty: 'pstat:dirty',
  affinity: (userId: string) => `aff:${userId}`,
  affinityDirty: 'aff:dirty',
  adStat: (adId: string, day: string) => `adstat:${adId}:${day}`,
  adDirty: 'adstat:dirty',
  seen: (userId: string) => `seen:${userId}`,
};

export const utcDay = (d: Date = new Date()) => d.toISOString().split('T')[0];

type TargetKey = string; // `${type}:${id}`
const tk = (type: string, id: string): TargetKey => `${type}:${id}`;

/** Interest ids for each target that exists. Targets that are missing, removed or closed are absent from the map. */
async function resolveTargets(events: ActivityEvent[]): Promise<Map<TargetKey, number[]>> {
  const ids = (type: string) => [...new Set(events.filter((e) => e.target_type === type).map((e) => e.target_id))];
  const out = new Map<TargetKey, number[]>();
  const posts = ids('post');
  const calls = ids('crew_call');
  const jobs = ids('job');
  const profiles = ids('profile');
  const ads = ids('ad');
  const [p, c, j, u, a] = await Promise.all([
    posts.length ? query(
      `SELECT p.id, COALESCE(array_agg(pi.interest_id) FILTER (WHERE pi.interest_id IS NOT NULL), '{}') AS interests
       FROM posts p LEFT JOIN post_interests pi ON pi.post_id = p.id
       WHERE p.id = ANY($1::uuid[]) AND p.status = 'active' GROUP BY p.id`, [posts]) : { rows: [] },
    calls.length ? query(
      `SELECT c.id, COALESCE(array_agg(i.id) FILTER (WHERE i.id IS NOT NULL), '{}') AS interests
       FROM crew_calls c LEFT JOIN interests i ON i.craft_id = c.target_craft_id
       WHERE c.id = ANY($1::uuid[]) GROUP BY c.id`, [calls]) : { rows: [] },
    jobs.length ? query(
      `SELECT j.id, COALESCE(array_agg(i.id) FILTER (WHERE i.id IS NOT NULL), '{}') AS interests
       FROM job_postings j LEFT JOIN interests i ON i.craft_id = j.target_craft_id
       WHERE j.id = ANY($1::uuid[]) GROUP BY j.id`, [jobs]) : { rows: [] },
    profiles.length ? query(
      `SELECT u.id, COALESCE(array_agg(i.id) FILTER (WHERE i.id IS NOT NULL), '{}') AS interests
       FROM users u LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN interests i ON i.craft_id = up.primary_craft_id
       WHERE u.id = ANY($1::uuid[]) GROUP BY u.id`, [profiles]) : { rows: [] },
    ads.length ? query(`SELECT id, interest_ids AS interests FROM ad_campaigns WHERE id = ANY($1::uuid[])`, [ads]) : { rows: [] },
  ]);
  for (const r of p.rows) out.set(tk('post', r.id), r.interests);
  for (const r of c.rows) out.set(tk('crew_call', r.id), r.interests);
  for (const r of j.rows) out.set(tk('job', r.id), r.interests);
  for (const r of u.rows) out.set(tk('profile', r.id), r.interests);
  for (const r of a.rows) out.set(tk('ad', r.id), r.interests);
  return out;
}

export interface IngestResult {
  accepted: number;
  dropped: number;
}

export class EventsService {
  async hasConsent(userId: string): Promise<boolean> {
    const r = await query(`SELECT tracking_consent FROM user_settings WHERE user_id = $1`, [userId]);
    return r.rows[0]?.tracking_consent === true;
  }

  /**
   * Take a batch of client events. Consent is read live from the database. Without it only explicit actions
   * are kept; impressions, dwell and skips are dropped. Interest ids come from the target, never from the client.
   */
  async ingest(userId: string, events: ActivityEvent[]): Promise<IngestResult> {
    if (!isRedisConnected()) {
      throw new AppError(503, 'Activity is temporarily unavailable. It will pick up again shortly.', 'RATE_LIMIT_UNAVAILABLE');
    }
    const consent = await this.hasConsent(userId);
    const seenIds = new Set<string>();
    const candidates = events.filter((e) => {
      if (seenIds.has(e.id)) return false;
      seenIds.add(e.id);
      if (!ALLOWED_TARGETS[e.type]?.includes(e.target_type)) return false;
      if (TRACKING.has(e.type)) return consent;
      return FUNCTIONAL.has(e.type);
    });
    if (candidates.length === 0) return { accepted: 0, dropped: events.length };

    const interestsByTarget = await resolveTargets(candidates);
    const valid = candidates.filter((e) => interestsByTarget.has(tk(e.target_type, e.target_id)));

    // Functional events are stored (idempotent on the client id). Only newly stored ones count towards signals.
    const functional = valid.filter((e) => FUNCTIONAL.has(e.type));
    const fresh = new Set<string>();
    if (functional.length > 0) {
      const inserted = await query(
        `INSERT INTO activity_events (client_id, user_id, event_type, target_type, target_id, interest_ids)
         SELECT t.client_id, $1, t.event_type, t.target_type, t.target_id,
                COALESCE(string_to_array(NULLIF(t.interests, ''), ',')::int[], '{}')
         FROM UNNEST($2::uuid[], $3::text[], $4::text[], $5::uuid[], $6::text[])
              AS t(client_id, event_type, target_type, target_id, interests)
         ON CONFLICT (user_id, client_id) DO NOTHING
         RETURNING client_id`,
        [
          userId,
          functional.map((e) => e.id),
          functional.map((e) => e.type),
          functional.map((e) => e.target_type),
          functional.map((e) => e.target_id),
          functional.map((e) => (interestsByTarget.get(tk(e.target_type, e.target_id)) ?? []).join(',')),
        ]
      );
      for (const r of inserted.rows) fresh.add(r.client_id);

      // A hide event also keeps the item out of this member's feed for good.
      const hides = functional.filter((e) => e.type === 'hide' && fresh.has(e.id));
      if (hides.length > 0) {
        const kind = (t: string) => (t === 'post' ? 'post' : t === 'crew_call' ? 'call' : 'person');
        await query(
          `INSERT INTO feed_hidden (user_id, item_type, item_id)
           SELECT $1, t.item_type, t.item_id FROM UNNEST($2::text[], $3::uuid[]) AS t(item_type, item_id)
           ON CONFLICT DO NOTHING`,
          [userId, hides.map((e) => kind(e.target_type)), hides.map((e) => e.target_id)]
        );
      }
    }

    const tracking = valid.filter((e) => TRACKING.has(e.type));
    const toCount = [...functional.filter((e) => fresh.has(e.id)), ...tracking];
    await this.count(userId, toCount, interestsByTarget, consent);
    return { accepted: functional.length + tracking.length, dropped: events.length - functional.length - tracking.length };
  }

  /** Redis counters that the rollup job moves into post_stats, user_interest_affinity and ad_stats. */
  private async count(userId: string, events: ActivityEvent[], interests: Map<TargetKey, number[]>, consent: boolean): Promise<void> {
    if (events.length === 0) return;
    const pipe = redis.pipeline();
    const day = utcDay();
    let touchedAffinity = false;
    for (const e of events) {
      const interestIds = interests.get(tk(e.target_type, e.target_id)) ?? [];
      if (e.target_type === 'post') {
        const stat = KEYS.postStat(e.target_id);
        let counted = true;
        if (e.type === 'impression') pipe.hincrby(stat, 'impressions', 1);
        else if (e.type === 'dwell') pipe.hincrby(stat, 'dwell_ms', Math.min(e.value ?? 0, DWELL_CAP_MS));
        else if (e.type === 'hide') pipe.hincrby(stat, 'hides', 1);
        else counted = false; // react, comment, report: reactions are counted from the table at rollup time
        if (counted) pipe.sadd(KEYS.postDirty, e.target_id);
        if (e.type === 'impression') pipe.sadd(KEYS.seen(userId), `post:${e.target_id}`);
      }
      if (e.type === 'ad_click') {
        pipe.hincrby(KEYS.adStat(e.target_id, day), 'clicks', 1);
        pipe.sadd(KEYS.adDirty, `${e.target_id}:${day}`);
      }
      // Learned affinity is part of tracking: it only moves while the member has tracking turned on.
      const delta = consent ? affinityDelta({ type: e.type, value: e.value ? Math.min(e.value, DWELL_CAP_MS) : e.value }) : 0;
      if (delta !== 0) {
        for (const id of interestIds) pipe.hincrbyfloat(KEYS.affinity(userId), String(id), delta);
        if (interestIds.length > 0) touchedAffinity = true;
      }
    }
    if (touchedAffinity) pipe.sadd(KEYS.affinityDirty, userId);
    if (events.some((e) => e.type === 'impression')) {
      pipe.expire(KEYS.seen(userId), SEEN_TTL_SECONDS);
    }
    await pipe.exec();
    if (events.some((e) => e.type === 'impression')) {
      const size = await redis.scard(KEYS.seen(userId));
      if (size > SEEN_CAP) await redis.spop(KEYS.seen(userId), size - SEEN_CAP);
    }
  }

  /** Posts this member has already scrolled past (kept 7 days, at most 2000). */
  async seenKeys(userId: string): Promise<Set<string>> {
    if (!isRedisConnected()) return new Set();
    try {
      return new Set(await redis.smembers(KEYS.seen(userId)));
    } catch {
      return new Set();
    }
  }

  /** Settings > Activity > Reset recommendations: clears learned affinity and the seen set. Picked interests stay. */
  async resetRecommendations(userId: string): Promise<void> {
    await query(`DELETE FROM user_interest_affinity WHERE user_id = $1`, [userId]);
    if (isRedisConnected()) await redis.del(KEYS.affinity(userId), KEYS.seen(userId)).catch(() => {});
  }

  /** Settings > Activity > Delete my activity data: events, affinity and the seen set. */
  async deleteActivityData(userId: string): Promise<{ events_deleted: number }> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const del = await client.query(`DELETE FROM activity_events WHERE user_id = $1`, [userId]);
      await client.query(`DELETE FROM user_interest_affinity WHERE user_id = $1`, [userId]);
      await client.query('COMMIT');
      if (isRedisConnected()) await redis.del(KEYS.affinity(userId), KEYS.seen(userId)).catch(() => {});
      return { events_deleted: del.rowCount ?? 0 };
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}

export const eventsService = new EventsService();
