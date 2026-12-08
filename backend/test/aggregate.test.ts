import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { authed, closeAll, createUser, query, redis, resetAll } from './helpers';
import { cleanPendingUploads, deleteOldActivity, pruneAffinity, retentionDays, runNightly, runRollup } from '../src/jobs/aggregate';
import { getStorage } from '../src/storage';

describe('aggregate job', () => {
  let tag = 0;
  let postId = '';
  let userId = '';
  let token = '';
  beforeAll(async () => {
    await resetAll();
    tag = (await query(`SELECT id FROM interests ORDER BY id LIMIT 1`)).rows[0].id;
    const author = await createUser();
    postId = (await authed(author.token).post('/posts').send({ body: 'Rollup target', interest_ids: [tag] })).body.data.id;
    const u = await createUser();
    userId = u.id;
    token = u.token;
  });
  afterAll(closeAll);

  it('rolls Redis counters into post_stats, affinity and ad_stats, and resets them', async () => {
    await redis.hset(`pstat:${postId}`, { impressions: 4, dwell_ms: 12000, hides: 1 });
    await redis.sadd('pstat:dirty', postId);
    await redis.hset(`aff:${userId}`, String(tag), '2.5');
    await redis.sadd('aff:dirty', userId);
    const adId = (await query(
      `INSERT INTO ad_campaigns (advertiser_name, headline, body, cta_label, cta_url) VALUES ('Test Rental', 'h', 'b', 'Open', 'https://example.com') RETURNING id`
    )).rows[0].id;
    const day = new Date().toISOString().split('T')[0];
    await redis.hset(`adstat:${adId}:${day}`, { impressions: 7, clicks: 2 });
    await redis.sadd('adstat:dirty', `${adId}:${day}`);

    const first = await runRollup();
    expect(first).toEqual({ posts: 1, users: 1, ads: 1 });
    const stats = (await query(`SELECT * FROM post_stats WHERE post_id = $1`, [postId])).rows[0];
    expect(stats).toMatchObject({ impressions: 4, hides: 1, dwell_ms_total: '12000' });
    expect((await query(`SELECT score FROM user_interest_affinity WHERE user_id = $1 AND interest_id = $2`, [userId, tag])).rows[0].score).toBeCloseTo(2.5, 3);
    expect((await query(`SELECT impressions, clicks FROM ad_stats WHERE ad_id = $1`, [adId])).rows[0]).toEqual({ impressions: 7, clicks: 2 });
    expect(await redis.exists(`pstat:${postId}`, `aff:${userId}`, `adstat:${adId}:${day}`)).toBe(0);

    // Second batch adds (decay over a few ms is negligible) and the 0..5 clamp holds.
    await redis.set('lock:aggregate', '1', 'PX', 1); await new Promise((r) => setTimeout(r, 5));
    await redis.hset(`aff:${userId}`, String(tag), '9');
    await redis.sadd('aff:dirty', userId);
    await redis.hset(`pstat:${postId}`, { impressions: 1 });
    await redis.sadd('pstat:dirty', postId);
    await runRollup();
    expect((await query(`SELECT score FROM user_interest_affinity WHERE user_id = $1 AND interest_id = $2`, [userId, tag])).rows[0].score).toBe(5);
    expect((await query(`SELECT impressions FROM post_stats WHERE post_id = $1`, [postId])).rows[0].impressions).toBe(5);
  });

  it('a second instance holding no lock skips the rollup', async () => {
    await redis.set('lock:aggregate', '1', 'EX', 60);
    expect(await runRollup()).toBeNull();
    await redis.del('lock:aggregate');
  });

  it('post_stats velocity and reactions come from the live reaction table', async () => {
    const fan = await createUser();
    await authed(fan.token).post(`/posts/${postId}/react`);
    await redis.del('lock:aggregate');
    await runRollup();
    const s = (await query(`SELECT reactions, velocity FROM post_stats WHERE post_id = $1`, [postId])).rows[0];
    expect(s.reactions).toBe(1);
    expect(s.velocity).toBeGreaterThan(0);
  });

  it('retention deletes events older than 90 days and keeps newer ones', async () => {
    expect(retentionDays()).toBe(90);
    await query(`TRUNCATE activity_events RESTART IDENTITY`);
    const rows: [string, string][] = [['91 days', 'old'], ['89 days', 'recent'], ['400 days', 'ancient'], ['1 hour', 'today']];
    for (const [age] of rows) {
      await query(
        `INSERT INTO activity_events (client_id, user_id, event_type, target_type, target_id, created_at)
         VALUES ($1, $2, 'react', 'post', $3, NOW() - $4::interval)`,
        [randomUUID(), userId, postId, age]
      );
    }
    expect(await deleteOldActivity()).toBe(2);
    expect((await query(`SELECT COUNT(*)::int AS n FROM activity_events`)).rows[0].n).toBe(2);
    process.env.RETENTION_DAYS = '30';
    try {
      expect(retentionDays()).toBe(30);
    } finally {
      delete process.env.RETENTION_DAYS;
    }
  });

  it('prunes affinity that has faded under 0.05', async () => {
    await query(`DELETE FROM user_interest_affinity`);
    const ids = (await query(`SELECT id FROM interests ORDER BY id LIMIT 3`)).rows.map((r: any) => r.id);
    await query(`INSERT INTO user_interest_affinity (user_id, interest_id, score, updated_at) VALUES ($1, $2, 0.04, NOW()), ($1, $3, 1.0, NOW()), ($1, $4, 1.0, NOW() - INTERVAL '200 days')`, [userId, ids[0], ids[1], ids[2]]);
    expect(await pruneAffinity()).toBe(2); // 0.04 now, and 1.0 decayed over 200 days (0.98^200 is about 0.018)
    expect((await query(`SELECT interest_id FROM user_interest_affinity WHERE user_id = $1`, [userId])).rows.map((r: any) => r.interest_id)).toEqual([ids[1]]);
  });

  it('removes pending video uploads older than an hour and leaves fresh ones', async () => {
    const priv = getStorage('private');
    const stale = `profile-media/${userId}/pending/${randomUUID()}.mp4`;
    const fresh = `profile-media/${userId}/pending/${randomUUID()}.mp4`;
    await priv.put(stale, Buffer.from('x'), 'video/mp4');
    await priv.put(fresh, Buffer.from('y'), 'video/mp4');
    const removed = await cleanPendingUploads(Date.now() + 2 * 3600 * 1000 - 1000);
    expect(removed).toBeGreaterThanOrEqual(2);
    await priv.put(fresh, Buffer.from('y'), 'video/mp4');
    expect(await cleanPendingUploads()).toBe(0);
    expect(await priv.head(fresh)).not.toBeNull();
    await priv.delete(fresh);
  });

  it('runNightly runs once a day per lock and every time with force', async () => {
    await redis.flushdb();
    expect(await runNightly()).not.toBeNull();
    expect(await runNightly()).toBeNull();
    expect(await runNightly({ force: true })).not.toBeNull();
    void token;
  });
});
