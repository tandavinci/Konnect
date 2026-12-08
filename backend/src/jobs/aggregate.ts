import { redis, isRedisConnected } from '../config/redis';
import { query } from '../config/database';
import { getStorage } from '../storage';
import { KEYS, utcDay } from '../services/events.service';
import { AFFINITY_DAILY_DECAY } from '../feed/affinity';

/**
 * Rollups and retention for activity signals.
 * - Every 5 minutes: Redis counters become post_stats, user_interest_affinity and ad_stats (guarded by a Redis lock).
 * - Nightly: delete raw events past the retention window, prune faded affinity, delete abandoned video uploads.
 * Runs inside the API process (see server.ts) and by hand with `npm run aggregate`.
 */

const LOCK_KEY = 'lock:aggregate';
const LOCK_SECONDS = 240;
const ROLLUP_EVERY_MS = 5 * 60 * 1000;
const PENDING_MAX_AGE_MS = 60 * 60 * 1000;

export function retentionDays(): number {
  const n = Number.parseInt(process.env.RETENTION_DAYS ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 90;
}

async function takeLock(key: string, seconds: number): Promise<boolean> {
  if (!isRedisConnected()) return false;
  try {
    return (await redis.set(key, '1', 'EX', seconds, 'NX')) === 'OK';
  } catch {
    return false;
  }
}

/** Atomically move a counter hash aside so increments that arrive during the rollup start a fresh hash. */
async function takeHash(key: string): Promise<Record<string, string> | null> {
  const tmp = `${key}:proc`;
  try {
    await redis.rename(key, tmp);
  } catch {
    return null; // no such key
  }
  const data = await redis.hgetall(tmp);
  await redis.del(tmp);
  return data;
}

async function drainSet(key: string): Promise<string[]> {
  const tmp = `${key}:proc`;
  try {
    await redis.rename(key, tmp);
  } catch {
    return [];
  }
  const members = await redis.smembers(tmp);
  await redis.del(tmp);
  return members;
}

export interface RollupResult {
  posts: number;
  users: number;
  ads: number;
}

/** Move counters into the tables. Safe to call from two instances at once: the loser skips. */
export async function runRollup(): Promise<RollupResult | null> {
  if (!(await takeLock(LOCK_KEY, LOCK_SECONDS))) return null;
  const result: RollupResult = { posts: 0, users: 0, ads: 0 };

  // Posts
  const postIds = await drainSet(KEYS.postDirty);
  for (const postId of postIds) {
    const h = await takeHash(KEYS.postStat(postId));
    if (!h) continue;
    await query(
      `INSERT INTO post_stats (post_id, impressions, hides, dwell_ms_total)
       SELECT p.id, $2, $3, $4 FROM posts p WHERE p.id = $1
       ON CONFLICT (post_id) DO UPDATE SET
         impressions = post_stats.impressions + EXCLUDED.impressions,
         hides = post_stats.hides + EXCLUDED.hides,
         dwell_ms_total = post_stats.dwell_ms_total + EXCLUDED.dwell_ms_total,
         updated_at = NOW()`,
      [postId, Number(h.impressions ?? 0), Number(h.hides ?? 0), Number(h.dwell_ms ?? 0)]
    );
    result.posts += 1;
  }
  // Reactions and velocity come from the live tables, so they stay right even when counters were lost.
  // Velocity = log1p(reactions) / (age_hours + 2)^1.5, the same family as the feed ranker.
  await query(
    `INSERT INTO post_stats (post_id, reactions, velocity)
     SELECT p.id, COUNT(r.user_id)::int,
            LN(1 + COUNT(r.user_id)) / POWER(EXTRACT(EPOCH FROM (NOW() - p.created_at)) / 3600 + 2, 1.5)
     FROM posts p LEFT JOIN post_reactions r ON r.post_id = p.id
     WHERE p.status = 'active' AND p.created_at > NOW() - INTERVAL '7 days'
     GROUP BY p.id
     ON CONFLICT (post_id) DO UPDATE SET reactions = EXCLUDED.reactions, velocity = EXCLUDED.velocity, updated_at = NOW()`
  );

  // Affinity
  const userIds = await drainSet(KEYS.affinityDirty);
  for (const userId of userIds) {
    const h = await takeHash(KEYS.affinity(userId));
    if (!h) continue;
    const ids = Object.keys(h).map(Number).filter((n) => Number.isInteger(n));
    if (ids.length === 0) continue;
    await query(
      `INSERT INTO user_interest_affinity (user_id, interest_id, score)
       SELECT $1, t.interest_id, LEAST(5, GREATEST(-2, t.delta))
       FROM UNNEST($2::int[], $3::real[]) AS t(interest_id, delta)
       WHERE EXISTS (SELECT 1 FROM interests i WHERE i.id = t.interest_id)
       ON CONFLICT (user_id, interest_id) DO UPDATE SET
         score = LEAST(5, GREATEST(-2,
           user_interest_affinity.score * POWER($4::real, EXTRACT(EPOCH FROM (NOW() - user_interest_affinity.updated_at)) / 86400)
           + EXCLUDED.score)),
         updated_at = NOW()`,
      [userId, ids, ids.map((id) => Number(h[String(id)])), AFFINITY_DAILY_DECAY]
    );
    result.users += 1;
  }

  // Ads
  const adKeys = await drainSet(KEYS.adDirty);
  for (const member of adKeys) {
    const [adId, day] = [member.slice(0, 36), member.slice(37)];
    const h = await takeHash(KEYS.adStat(adId, day));
    if (!h) continue;
    await query(
      `INSERT INTO ad_stats (ad_id, day, impressions, clicks)
       SELECT a.id, $2::date, $3, $4 FROM ad_campaigns a WHERE a.id = $1
       ON CONFLICT (ad_id, day) DO UPDATE SET
         impressions = ad_stats.impressions + EXCLUDED.impressions, clicks = ad_stats.clicks + EXCLUDED.clicks`,
      [adId, day, Number(h.impressions ?? 0), Number(h.clicks ?? 0)]
    );
    result.ads += 1;
  }
  return result;
}

/** Delete raw events older than the retention window. Returns the number of rows removed. */
export async function deleteOldActivity(days: number = retentionDays()): Promise<number> {
  const r = await query(`DELETE FROM activity_events WHERE created_at < NOW() - make_interval(days => $1::int)`, [days]);
  return r.rowCount ?? 0;
}

/** Remove affinity rows whose decayed score is under 0.05 in either direction. */
export async function pruneAffinity(): Promise<number> {
  const r = await query(
    `DELETE FROM user_interest_affinity
     WHERE ABS(score * POWER($1::real, EXTRACT(EPOCH FROM (NOW() - updated_at)) / 86400)) < 0.05`,
    [AFFINITY_DAILY_DECAY]
  );
  return r.rowCount ?? 0;
}

/** Delete video uploads that were started but never completed (older than one hour). */
export async function cleanPendingUploads(now: number = Date.now()): Promise<number> {
  const priv = getStorage('private');
  const objects = await priv.list('profile-media/');
  let removed = 0;
  for (const o of objects) {
    if (!o.key.includes('/pending/')) continue;
    if (o.lastModified && now - o.lastModified.getTime() < PENDING_MAX_AGE_MS) continue;
    await priv.delete(o.key);
    removed += 1;
  }
  return removed;
}

export interface NightlyResult {
  events_deleted: number;
  affinity_pruned: number;
  pending_removed: number | null;
}

/** Once a day (Redis lock per UTC day), or always with `force`. */
export async function runNightly(opts: { force?: boolean } = {}): Promise<NightlyResult | null> {
  if (!opts.force && !(await takeLock(`lock:nightly:${utcDay()}`, 90_000))) return null;
  const result: NightlyResult = { events_deleted: await deleteOldActivity(), affinity_pruned: await pruneAffinity(), pending_removed: null };
  try {
    result.pending_removed = await cleanPendingUploads();
  } catch (err: any) {
    // Storage not configured or unreachable: the bucket lifecycle rule is the backstop.
    console.error('Pending upload cleanup skipped:', err?.message ?? err);
  }
  return result;
}

let timer: NodeJS.Timeout | null = null;

/** Start the 5-minute rollup and the nightly job inside this process. Not started in tests. */
export function startAggregateJobs(): void {
  if (timer) return;
  const tick = async () => {
    try {
      await runRollup();
      await runNightly();
    } catch (err: any) {
      console.error('Aggregate job failed:', err?.message ?? err);
    }
  };
  timer = setInterval(tick, ROLLUP_EVERY_MS);
  timer.unref();
}

export function stopAggregateJobs(): void {
  if (timer) clearInterval(timer);
  timer = null;
}

if (require.main === module) {
  (async () => {
    // Wait for Redis so the lock and counters are reachable.
    for (let i = 0; i < 50 && !isRedisConnected(); i++) await new Promise((r) => setTimeout(r, 100));
    const rollup = await runRollup();
    const nightly = await runNightly({ force: true });
    console.log('Rollup:', JSON.stringify(rollup), 'Nightly:', JSON.stringify(nightly));
    process.exit(0);
  })().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
