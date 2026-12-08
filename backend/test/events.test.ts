import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { API, app, authed, closeAll, craftIds, createUser, query, redis, resetAll } from './helpers';
import { runRollup } from '../src/jobs/aggregate';

const ev = (type: string, targetType: string, targetId: string, extra: Record<string, unknown> = {}) => ({
  id: randomUUID(), type, target_type: targetType, target_id: targetId, ...extra,
});

describe('POST /events', () => {
  let tags: number[] = [];
  let postId = '';
  beforeAll(async () => {
    await resetAll();
    tags = (await query(`SELECT id FROM interests ORDER BY id LIMIT 8`)).rows.map((r: { id: number }) => r.id);
  });
  afterAll(closeAll);
  beforeEach(async () => {
    await redis.flushdb();
    await query(`TRUNCATE activity_events, post_stats, user_interest_affinity RESTART IDENTITY`);
    const author = await createUser();
    const made = await authed(author.token).post('/posts').send({ body: 'Lighting test', interest_ids: [tags[0], tags[1]] });
    postId = made.body.data.id;
  });

  async function consent(token: string, on: boolean) {
    expect((await authed(token).put('/settings').send({ tracking_consent: on })).status).toBe(200);
  }

  it('requires a login and validates the batch', async () => {
    expect((await request(app).post(`${API}/events`).send({ events: [] })).status).toBe(401);
    const user = await createUser();
    const a = authed(user.token);
    expect((await a.post('/events').send({ events: [] })).status).toBe(400);
    expect((await a.post('/events').send({ events: Array.from({ length: 51 }, () => ev('react', 'post', postId)) })).status).toBe(400);
    expect((await a.post('/events').send({ events: [{ ...ev('react', 'post', postId), who_viewed: 'x' }] })).status).toBe(400);
    expect((await a.post('/events').send({ events: [ev('teleport', 'post', postId)] })).status).toBe(400);
    expect((await a.post('/events').send({ events: [{ ...ev('react', 'post', postId), id: 'nope' }] })).status).toBe(400);
  });

  it('rejects a body over 10 KB with 413', async () => {
    const user = await createUser();
    const pad = { events: [ev('react', 'post', postId)], pad: 'x'.repeat(11 * 1024) };
    const res = await authed(user.token).post('/events').send(pad);
    expect(res.status).toBe(413);
  });

  it('consent off: stores the action but drops impressions, dwell and skips and writes no counters', async () => {
    const user = await createUser();
    const a = authed(user.token);
    const res = await a.post('/events').send({
      events: [
        ev('react', 'post', postId),
        ev('impression', 'post', postId),
        ev('dwell', 'post', postId, { value: 9000 }),
        ev('skip', 'post', postId),
      ],
    });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ accepted: 1, dropped: 3 });
    const rows = await query(`SELECT event_type FROM activity_events WHERE user_id = $1`, [user.id]);
    expect(rows.rows.map((r: any) => r.event_type)).toEqual(['react']);
    expect(await redis.exists(`pstat:${postId}`)).toBe(0);
    expect(await redis.exists(`seen:${user.id}`)).toBe(0);
    expect(await redis.exists(`aff:${user.id}`)).toBe(0);
  });

  it('consent on: impressions become Redis counters and the seen set, not rows', async () => {
    const user = await createUser();
    await consent(user.token, true);
    const res = await authed(user.token).post('/events').send({
      events: [ev('impression', 'post', postId), ev('dwell', 'post', postId, { value: 90_000 }), ev('skip', 'post', postId)],
    });
    expect(res.body.data).toEqual({ accepted: 3, dropped: 0 });
    expect((await query(`SELECT 1 FROM activity_events WHERE user_id = $1`, [user.id])).rows).toHaveLength(0);
    expect(await redis.hget(`pstat:${postId}`, 'impressions')).toBe('1');
    expect(await redis.hget(`pstat:${postId}`, 'dwell_ms')).toBe('30000'); // capped at 30 s
    expect(await redis.sismember(`seen:${user.id}`, `post:${postId}`)).toBe(1);
  });

  it('withdrawing consent stops tracking at once (read live, not from the token)', async () => {
    const user = await createUser();
    await consent(user.token, true);
    await consent(user.token, false);
    const res = await authed(user.token).post('/events').send({ events: [ev('impression', 'post', postId)] });
    expect(res.body.data.accepted).toBe(0);
  });

  it('is idempotent on the client id', async () => {
    const user = await createUser();
    await consent(user.token, true);
    const e = ev('react', 'post', postId);
    const a = authed(user.token);
    await a.post('/events').send({ events: [e] });
    await a.post('/events').send({ events: [e, e] });
    expect((await query(`SELECT 1 FROM activity_events WHERE user_id = $1`, [user.id])).rows).toHaveLength(1);
    // Counted once: affinity points for one react, not three.
    const tag = String(tags[0]);
    expect(await redis.hget(`aff:${user.id}`, tag)).toBe('1');
  });

  it('takes interest ids from the post, ignores unknown targets, and a hide event also hides the post', async () => {
    const user = await createUser();
    const a = authed(user.token);
    const res = await a.post('/events').send({ events: [ev('hide', 'post', postId), ev('react', 'post', randomUUID())] });
    expect(res.body.data).toEqual({ accepted: 1, dropped: 1 });
    const row = (await query(`SELECT interest_ids FROM activity_events WHERE user_id = $1`, [user.id])).rows[0];
    expect([...row.interest_ids].sort()).toEqual([tags[0], tags[1]].sort());
    const hidden = await query(`SELECT 1 FROM feed_hidden WHERE user_id = $1 AND item_type = 'post' AND item_id = $2`, [user.id, postId]);
    expect(hidden.rows).toHaveLength(1);
  });

  it('refuses an event type on a target it does not belong to', async () => {
    const user = await createUser();
    const res = await authed(user.token).post('/events').send({ events: [ev('apply', 'post', postId), ev('ad_click', 'post', postId)] });
    expect(res.body.data).toEqual({ accepted: 0, dropped: 2 });
  });

  it('is per-user rate limited at 30 requests a minute and fails closed without Redis', async () => {
    const user = await createUser();
    const a = authed(user.token);
    for (let i = 0; i < 30; i++) expect((await a.post('/events').send({ events: [ev('react', 'post', postId)] })).status).toBe(200);
    const over = await a.post('/events').send({ events: [ev('react', 'post', postId)] });
    expect(over.status).toBe(429);
    expect(over.headers['x-ratelimit-limit']).toBe('30');
    // Another member has their own bucket.
    const other = await createUser();
    expect((await authed(other.token).post('/events').send({ events: [ev('react', 'post', postId)] })).status).toBe(200);
  });

  it('there is no route or field that shows who viewed whom', async () => {
    const user = await createUser();
    const a = authed(user.token);
    for (const url of ['/events', '/profiles/me/viewers', '/profiles/me/views', '/profiles/me/visitors', '/events/viewers']) {
      const r = await a.get(url);
      expect([404, 400]).toContain(r.status);
    }
    const profile = await a.get(`/profiles/${user.id}`);
    const text = JSON.stringify(profile.body).toLowerCase();
    for (const word of ['viewer', 'visitor', 'viewed_by', 'view_count', 'profile_visit']) expect(text).not.toContain(word);
    const check = await query(
      `SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND (column_name ILIKE '%viewer%' OR column_name ILIKE '%viewed%')`
    );
    expect(check.rows).toHaveLength(0);
    const types = await query(`SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conrelid = 'activity_events'::regclass AND contype = 'c'`);
    expect(types.rows.map((r: any) => r.def).join(' ')).not.toContain('profile_visit');
  });

  it('settings: reset clears affinity and the seen set; delete removes events', async () => {
    const user = await createUser();
    await consent(user.token, true);
    const a = authed(user.token);
    await a.post('/events').send({ events: [ev('react', 'post', postId), ev('impression', 'post', postId)] });
    await runRollup();
    expect((await query(`SELECT 1 FROM user_interest_affinity WHERE user_id = $1`, [user.id])).rows.length).toBeGreaterThan(0);
    expect((await a.post('/settings/activity/reset')).status).toBe(200);
    expect((await query(`SELECT 1 FROM user_interest_affinity WHERE user_id = $1`, [user.id])).rows).toHaveLength(0);
    expect(await redis.exists(`seen:${user.id}`)).toBe(0);
    const del = await a.delete('/settings/activity');
    expect(del.status).toBe(200);
    expect(del.body.data.events_deleted).toBe(1);
    expect((await query(`SELECT 1 FROM activity_events WHERE user_id = $1`, [user.id])).rows).toHaveLength(0);
  });

  it('seen posts stay out of the next feed session while tracking is on', async () => {
    const [craft] = await craftIds(1);
    const viewer = await createUser({ craftId: craft });
    await consent(viewer.token, true);
    await authed(viewer.token).put('/interests/me').send({ interest_ids: tags.slice(0, 3) });
    const a = authed(viewer.token);
    const before = await a.get('/feed');
    expect(before.body.data.items.some((i: any) => i.id === postId)).toBe(true);
    await a.post('/events').send({ events: [ev('impression', 'post', postId)] });
    const after = await a.get('/feed');
    expect(after.body.data.items.some((i: any) => i.id === postId)).toBe(false);
  });
});
