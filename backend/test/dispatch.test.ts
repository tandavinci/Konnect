import http from 'http';
import { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, day, eventually, query, redis, resetAll, setAvailable, setLiveLocation, TestUser } from './helpers';

const BASE = { lat: 19.076, lon: 72.8777 };
/** Latitude offset in degrees for a north-south distance in km (1 degree is about 111.19 km). */
const north = (km: number) => BASE.lat + km / 111.19;
const TOKEN = 'ExponentPushToken[dispatchtesttoken0001]';

describe('Available Today and emergency dispatch', () => {
  let stub: http.Server;
  let received: any[][] = [];
  let craftId: number;
  let otherCraft: number;
  let poster: TestUser;
  let near10: TestUser;
  let near24: TestUser;
  let far26: TestUser;
  let notToday: TestUser;
  let wrongCraft: TestUser;
  let noLocation: TestUser;
  let callId: string;

  const emergencyCount = async (userId: string) =>
    (await query(`SELECT COUNT(*)::int AS n FROM notifications WHERE type = 'CREW_CALL_EMERGENCY' AND user_id = $1`, [userId])).rows[0].n as number;
  const urgentCall = (extra: Record<string, unknown> = {}) =>
    authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, {
      urgency: 'urgent', start_date: day(0), end_date: day(1), latitude: BASE.lat, longitude: BASE.lon, ...extra,
    }));

  beforeAll(async () => {
    await resetAll();
    stub = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        const messages = JSON.parse(body);
        received.push(messages);
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ data: messages.map((_: any, i: number) => ({ status: 'ok', id: `t-${i}` })) }));
      });
    });
    await new Promise<void>((resolve) => stub.listen(0, '127.0.0.1', resolve));
    process.env.EXPO_PUSH_URL = `http://127.0.0.1:${(stub.address() as AddressInfo).port}/push`;

    [craftId, otherCraft] = await craftIds(2);
    poster = await createUser({ name: 'Poster', tier: 1 });
    near10 = await createUser({ name: 'Near Ten', craftId });
    near24 = await createUser({ name: 'Near TwentyFour', craftId });
    far26 = await createUser({ name: 'Far TwentySix', craftId });
    notToday = await createUser({ name: 'Not Today', craftId });
    wrongCraft = await createUser({ name: 'Wrong Craft', craftId: otherCraft });
    noLocation = await createUser({ name: 'No Location', craftId });

    for (const [u, km] of [[near10, 10], [near24, 24], [far26, 26], [notToday, 5], [wrongCraft, 5]] as [TestUser, number][]) {
      await setLiveLocation(u.id, north(km), BASE.lon);
    }
    for (const u of [near10, near24, far26, wrongCraft, noLocation]) {
      expect((await authed(u.token).put('/crew-calls/profile/availability/today').send({ available: true })).status).toBe(200);
    }
    await authed(near10.token).post('/notifications/token').send({ token: TOKEN, platform: 'android' });
    callId = (await urgentCall()).body.data.id;
  });
  afterAll(async () => {
    await new Promise((r) => stub.close(r));
    await closeAll();
  });

  it('toggles Available Today on and off and reports the live state', async () => {
    const on = await authed(notToday.token).put('/crew-calls/profile/availability/today').send({ available: true });
    expect(on.body.data).toEqual({ available_today: true });
    const again = await authed(notToday.token).put('/crew-calls/profile/availability/today').send({ available: true });
    expect(again.body.data).toEqual({ available_today: true });
    const rows = await query(`SELECT 1 FROM user_availability WHERE user_id = $1 AND notes = 'available_today'`, [notToday.id]);
    expect(rows.rows).toHaveLength(1);
    const off = await authed(notToday.token).put('/crew-calls/profile/availability/today').send({ available: false });
    expect(off.body.data).toEqual({ available_today: false });
    expect((await authed(notToday.token).get('/crew-calls/profile/availability/today')).body.data).toEqual({ available_today: false });
    expect((await authed(near10.token).get('/crew-calls/profile/availability/today')).body.data).toEqual({ available_today: true });
    expect((await authed(notToday.token).put('/crew-calls/profile/availability/today').send({ available: 'yes' })).status).toBe(400);
  });

  it('notifies Available Today crew of the right craft within 25 km, and nobody else', async () => {
    received = [];
    const res = await authed(poster.token).post(`/crew-calls/${callId}/dispatch`).send({ radius_km: "1; DROP TABLE users", latitude: 0 });
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ notified: 2, radius_km: 25 });
    expect(await emergencyCount(near10.id)).toBe(1);
    expect(await emergencyCount(near24.id)).toBe(1);
    for (const u of [far26, notToday, wrongCraft, noLocation, poster]) expect(await emergencyCount(u.id)).toBe(0);
  });

  it('uses its own notification type, not the invite or application types', async () => {
    const rows = await query(`SELECT DISTINCT type FROM notifications WHERE user_id = $1 ORDER BY type`, [near10.id]);
    const types = rows.rows.map((r: any) => r.type);
    expect(types).toContain('CREW_CALL_EMERGENCY');
    const emergency = await query(`SELECT data FROM notifications WHERE user_id = $1 AND type = 'CREW_CALL_EMERGENCY'`, [near10.id]);
    expect(emergency.rows[0].data.type).toBe('CREW_CALL_EMERGENCY');
  });

  it('sends a high-priority push on the urgent channel and records it in push_deliveries', async () => {
    const delivery = await eventually(async () => {
      const r = await query(
        `SELECT d.status, d.token FROM push_deliveries d JOIN notifications n ON n.id = d.notification_id
         WHERE d.user_id = $1 AND n.type = 'CREW_CALL_EMERGENCY'`,
        [near10.id]
      );
      return r.rows[0];
    });
    expect(delivery).toMatchObject({ status: 'ok', token: TOKEN });
    const msg = received.flat().find((m) => m.data?.type === 'CREW_CALL_EMERGENCY');
    expect(msg).toMatchObject({ to: TOKEN, priority: 'high', channelId: 'urgent' });
  });

  it('is poster only', async () => {
    expect((await authed(near10.token).post(`/crew-calls/${callId}/dispatch`).send({})).status).toBe(403);
    expect((await authed(poster.token).post(`/crew-calls/00000000-0000-4000-8000-000000000000/dispatch`).send({})).status).toBe(404);
  });

  it('rejects calls that are not urgent, not starting within 24 h, or have no map point', async () => {
    const normal = (await urgentCall({ urgency: 'normal' })).body.data.id;
    const later = (await urgentCall({ start_date: day(3), end_date: day(4) })).body.data.id;
    const noPoint = (await authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, { urgency: 'urgent', start_date: day(0), end_date: day(1) }))).body.data.id;
    const a = await authed(poster.token).post(`/crew-calls/${normal}/dispatch`).send({});
    const b = await authed(poster.token).post(`/crew-calls/${later}/dispatch`).send({});
    const c = await authed(poster.token).post(`/crew-calls/${noPoint}/dispatch`).send({});
    expect([a.status, a.body.error.code]).toEqual([400, 'NOT_URGENT']);
    expect([b.status, b.body.error.code]).toEqual([400, 'NOT_WITHIN_24H']);
    expect([c.status, c.body.error.code]).toEqual([400, 'NO_LOCATION']);
  });

  it('caps dispatches per poster per day in Redis', async () => {
    await redis.del(...(await redis.keys('daily:emergency_dispatch:*')));
    for (let i = 0; i < 3; i++) {
      expect((await authed(poster.token).post(`/crew-calls/${callId}/dispatch`).send({})).status).toBe(200);
    }
    const over = await authed(poster.token).post(`/crew-calls/${callId}/dispatch`).send({});
    expect([over.status, over.body.error.code]).toEqual([429, 'DAILY_LIMIT_REACHED']);
  });


  // Keep last: it disconnects Redis for the rest of the file.
  it('answers 503 when Redis is down', async () => {
    redis.disconnect();
    const start = Date.now();
    while (redis.status !== 'end' && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 50));
    const res = await authed(poster.token).post(`/crew-calls/${callId}/dispatch`).send({});
    expect(res.status).toBe(503);
  });
});


