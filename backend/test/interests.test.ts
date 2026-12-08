import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { API, app, authed, closeAll, createUser, query, redis, resetAll } from './helpers';

describe('interests', () => {
  let ids: number[] = [];

  beforeAll(async () => {
    await resetAll();
    ids = (await query(`SELECT id FROM interests ORDER BY id LIMIT 12`)).rows.map((r: { id: number }) => r.id);
  });
  afterAll(closeAll);

  it('lists seeded interests without a login: 24 crafts, genres and topics', async () => {
    const res = await request(app).get(`${API}/interests`);
    expect(res.status).toBe(200);
    const kinds = (res.body.data as { kind: string }[]).reduce<Record<string, number>>((acc, i) => {
      acc[i.kind] = (acc[i.kind] ?? 0) + 1;
      return acc;
    }, {});
    expect(kinds.craft).toBe(24);
    expect(kinds.genre).toBeGreaterThanOrEqual(10);
    expect(kinds.topic).toBeGreaterThanOrEqual(10);
  });

  it('caches the list in Redis', async () => {
    await request(app).get(`${API}/interests`);
    expect(await redis.get('interests:list:v1')).not.toBeNull();
  });

  it('requires a login to read or change my picks', async () => {
    expect((await request(app).get(`${API}/interests/me`)).status).toBe(401);
    expect((await request(app).put(`${API}/interests/me`).send({ interest_ids: ids.slice(0, 3) })).status).toBe(401);
  });

  it('rejects fewer than 3 and more than 10 picks', async () => {
    const user = await createUser();
    expect((await authed(user.token).put('/interests/me').send({ interest_ids: ids.slice(0, 2) })).status).toBe(400);
    const tooMany = (await query(`SELECT id FROM interests ORDER BY id LIMIT 11`)).rows.map((r: { id: number }) => r.id);
    expect((await authed(user.token).put('/interests/me').send({ interest_ids: tooMany })).status).toBe(400);
  });

  it('rejects an unknown interest id', async () => {
    const user = await createUser();
    const res = await authed(user.token).put('/interests/me').send({ interest_ids: [ids[0], ids[1], 999999] });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INTEREST');
  });

  it('replaces the previous picks and marks the picker as completed', async () => {
    const user = await createUser();
    const first = await authed(user.token).put('/interests/me').send({ interest_ids: ids.slice(0, 4) });
    expect(first.status).toBe(200);
    expect(first.body.data.interests).toHaveLength(4);
    expect(first.body.data.settings.interests_completed_at).not.toBeNull();

    const second = await authed(user.token).put('/interests/me').send({ interest_ids: ids.slice(5, 8) });
    expect(second.body.data.interests.map((i: { id: number }) => i.id).sort()).toEqual(ids.slice(5, 8).sort());
    const mine = await authed(user.token).get('/interests/me');
    expect(mine.body.data).toHaveLength(3);
  });

  it('records a skip without touching the picks', async () => {
    const user = await createUser();
    const res = await authed(user.token).post('/interests/skip');
    expect(res.status).toBe(200);
    expect(res.body.data.interests_skipped_at).not.toBeNull();
    expect(res.body.data.interests_completed_at).toBeNull();
  });

  it('stores the work intent through PUT /settings', async () => {
    const user = await createUser();
    const res = await authed(user.token).put('/settings').send({ intent: 'crew' });
    expect(res.status).toBe(200);
    expect(res.body.data.intent).toBe('crew');
    expect((await authed(user.token).put('/settings').send({ intent: 'boss' })).status).toBe(400);
  });
});
