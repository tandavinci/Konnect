import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, query, redis, resetAll, setLiveLocation, TestUser } from './helpers';

const body = (tier: string, rate = 20000, extra: Record<string, unknown> = {}) => ({
  title: `${tier} rate`, tier_type: tier, day_rate: rate, shift_hours: 12, gear_included: ['Sony FX6'], ...extra,
});

describe('crew packages', () => {
  let craftId: number;
  let dop: TestUser;
  let other: TestUser;
  let producer: TestUser;

  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
    dop = await createUser({ name: 'Package DOP', craftId });
    other = await createUser({ name: 'Other Crew', craftId });
    producer = await createUser({ name: 'Package Producer', tier: 1 });
    await setLiveLocation(dop.id, 19.076, 72.877);
    await setLiveLocation(other.id, 19.08, 72.88);
  });
  afterAll(closeAll);

  it('creates three tiers, rejects a duplicate tier and a fourth', async () => {
    const a = authed(dop.token);
    expect((await a.post('/packages').send(body('crew_only', 15000))).status).toBe(201);
    const dup = await a.post('/packages').send(body('crew_only', 16000));
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('DUPLICATE_TIER');
    expect((await a.post('/packages').send(body('crew_core_kit', 30000))).status).toBe(201);
    expect((await a.post('/packages').send(body('full_turnkey', 60000))).status).toBe(201);
    const fourth = await a.post('/packages').send(body('full_turnkey', 61000));
    expect(fourth.status).toBe(400);
    expect(fourth.body.error.code).toBe('PACKAGE_LIMIT');
    const bad = await a.post('/packages').send(body('platinum'));
    expect(bad.status).toBe(400);
    const list = await authed(producer.token).get(`/packages/user/${dop.id}`);
    expect(list.body.data.map((p: any) => p.tier_type)).toEqual(['crew_only', 'crew_core_kit', 'full_turnkey']);
  });

  it('lets only the owner edit or delete', async () => {
    const [pkg] = (await authed(dop.token).get('/packages/mine')).body.data;
    expect((await authed(other.token).patch(`/packages/${pkg.id}`).send({ day_rate: 1 })).status).toBe(403);
    expect((await authed(other.token).delete(`/packages/${pkg.id}`)).status).toBe(403);
    const ok = await authed(dop.token).patch(`/packages/${pkg.id}`).send({ day_rate: 16000 });
    expect(ok.status).toBe(200);
    expect(ok.body.data.day_rate).toBe(16000);
  });

  const nearby = (qs: string) =>
    authed(producer.token).get(`/location/nearby?latitude=19.076&longitude=72.877&radius_km=25${qs}`);

  it('filters nearby search by tier and day rate within the radius', async () => {
    const all = await nearby('');
    expect(all.body.data.data.map((u: any) => u.id).sort()).toEqual([dop.id, other.id].sort());

    const turnkey = await nearby('&package_tier=full_turnkey');
    expect(turnkey.body.data.data.map((u: any) => u.id)).toEqual([dop.id]);
    expect(turnkey.body.data.pagination.total).toBe(1);
    expect(turnkey.body.data.data[0].packages).toHaveLength(3);

    expect((await nearby('&package_tier=full_turnkey&max_day_rate=50000')).body.data.data).toHaveLength(0);
    expect((await nearby('&package_tier=crew_only&max_day_rate=16000')).body.data.data).toHaveLength(1);
    expect((await nearby(`&max_day_rate=20000&craft_id=${craftId}`)).body.data.data.map((u: any) => u.id)).toEqual([dop.id]);

    // far away: no match even with a matching package
    const far = await authed(producer.token).get('/location/nearby?latitude=28.61&longitude=77.2&radius_km=25&package_tier=crew_only');
    expect(far.body.data.data).toHaveLength(0);
  });

  it('treats hostile filter strings as inert', async () => {
    for (const qs of [
      `&package_tier=${encodeURIComponent("crew_only' OR '1'='1")}`,
      `&max_day_rate=${encodeURIComponent('1; DROP TABLE crew_packages;--')}`,
    ]) {
      expect((await nearby(qs)).status).toBe(400);
    }
    const still = await query(`SELECT COUNT(*)::int AS n FROM crew_packages`);
    expect(still.rows[0].n).toBe(3);
  });

  it('sends a PACKAGE_INVITE, not a crew call invite, and blocks a repeat', async () => {
    const [pkg] = (await authed(dop.token).get('/packages/mine')).body.data;
    const call = await authed(producer.token).post('/crew-calls').send(crewCallBody(craftId));
    expect(call.status).toBe(201);
    const res = await authed(producer.token).post(`/packages/${pkg.id}/invite`).send({ crew_call_id: call.body.data.id, message: 'Two days, Mumbai' });
    expect(res.status).toBe(201);
    const notes = await query(`SELECT type FROM notifications WHERE user_id = $1 AND type IN ('PACKAGE_INVITE')`, [dop.id]);
    expect(notes.rows).toHaveLength(1);
    const wrong = await query(`SELECT id FROM notifications WHERE user_id = $1 AND type = 'CREW_CALL_INVITE' AND data->>'inviteId' IS NOT NULL`, [dop.id]);
    expect(wrong.rows).toHaveLength(0);
    expect((await authed(producer.token).post(`/packages/${pkg.id}/invite`).send({ crew_call_id: call.body.data.id })).status).toBe(409);
    expect((await authed(dop.token).post(`/packages/${pkg.id}/invite`).send({})).status).toBe(400);
  });

  it('caps invites per day', async () => {
    const [pkg] = (await authed(dop.token).get('/packages/mine')).body.data;
    const spammer = await createUser({ name: 'Spammer' });
    const day = new Date().toISOString().slice(0, 10);
    const keys = await redis.keys('daily:package_invites:*');
    const stamp = keys[0].split(':').slice(3).join(':');
    expect(stamp).toContain(day.slice(0, 4));
    await redis.set(`daily:package_invites:${spammer.id}:${stamp}`, '20', 'EX', 3600);
    const res = await authed(spammer.token).post(`/packages/${pkg.id}/invite`).send({});
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('DAILY_LIMIT_REACHED');
  });
  // Keep last: it disconnects Redis for the rest of the file.
  it('answers 503 when Redis is down', async () => {
    const [pkg] = (await authed(dop.token).get('/packages/mine')).body.data;
    redis.disconnect();
    const start = Date.now();
    while (redis.status !== 'end' && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 50));
    const res = await authed(producer.token).post(`/packages/${pkg.id}/invite`).send({ message: 'x' });
    expect(res.status).toBe(503);
  });
});
