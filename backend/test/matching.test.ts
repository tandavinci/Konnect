import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  addSkill, authed, closeAll, craftIds, createUser, crewCallBody, day, eventually, query, resetAll,
  setAvailable, setLiveLocation, TestUser,
} from './helpers';

// Mumbai centre, a point ~10 km away, and Bengaluru (~840 km away)
const MUMBAI = { lat: 19.076, lon: 72.8777 };
const NEAR = { lat: 19.12, lon: 72.9 };
const BENGALURU = { lat: 12.9716, lon: 77.5946 };

describe('crew call matching', () => {
  let craftA: number;
  let craftB: number;
  let poster: TestUser;
  let callId: string;
  const people: Record<string, TestUser> = {};

  async function candidate(name: string, craftId: number, where: { lat: number; lon: number } | null, from = day(9), to = day(13)) {
    const u = await createUser({ name, craftId });
    if (where) await setLiveLocation(u.id, where.lat, where.lon);
    if (from) await setAvailable(u.id, from, to);
    people[name] = u;
    return u;
  }

  beforeAll(async () => {
    await resetAll();
    [craftA, craftB] = await craftIds(2);
    poster = await createUser({ name: 'Poster', tier: 1 });

    const skilled = await candidate('skilled', craftA, NEAR);
    await addSkill(skilled.id, 'Steadicam');
    await candidate('plain', craftA, NEAR);
    await candidate('far', craftA, BENGALURU);
    await candidate('wrongCraft', craftB, NEAR);
    await candidate('partialDates', craftA, NEAR, day(11), day(20)); // does not cover day(10)
    await candidate('noLocation', craftA, null);
    const busy = await createUser({ name: 'busy', craftId: craftA });
    await setLiveLocation(busy.id, NEAR.lat, NEAR.lon);
    await setAvailable(busy.id, day(9), day(13), 'busy');

    const res = await authed(poster.token).post('/crew-calls').send(
      crewCallBody(craftA, {
        required_skills: ['steadicam'],
        latitude: MUMBAI.lat,
        longitude: MUMBAI.lon,
        radius_km: 25,
      })
    );
    expect(res.status).toBe(201);
    callId = res.body.data.id;
  });

  afterAll(closeAll);

  it('returns only people in the radius with the right craft and covering availability, best score first', async () => {
    const res = await authed(poster.token).get(`/crew-calls/${callId}/matches`);
    expect(res.status).toBe(200);
    const names = res.body.data.map((m: any) => m.full_name);
    expect(names).toEqual(['skilled', 'plain']);
    expect(res.body.data[0].match_score).toBe(80); // 50 craft + 10 skill + 20 availability
    expect(res.body.data[1].match_score).toBe(70);
  });

  it('notifies matched people with CREW_CALL_INVITE, and nobody else', async () => {
    const rows = await eventually(async () => {
      const r = await query(`SELECT user_id, type FROM notifications WHERE type = 'CREW_CALL_INVITE'`);
      return r.rows.length >= 2 ? r.rows : null;
    });
    const ids = rows.map((r: any) => r.user_id).sort();
    expect(ids).toEqual([people.skilled.id, people.plain.id].sort());
  });

  it('keeps matches private to the poster', async () => {
    const res = await authed(people.skilled.token).get(`/crew-calls/${callId}/matches`);
    expect(res.status).toBe(403);
  });

  it('rejects a SQL injection payload in latitude with 400 and writes nothing', async () => {
    const before = await query(`SELECT COUNT(*)::int AS n FROM crew_calls`);
    const res = await authed(poster.token).post('/crew-calls').send(
      crewCallBody(craftA, { latitude: '1);select 1--', longitude: 72 })
    );
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const after = await query(`SELECT COUNT(*)::int AS n FROM crew_calls`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });

  it('accepts 0,0 as a real coordinate', async () => {
    const res = await authed(poster.token).post('/crew-calls').send(
      crewCallBody(craftA, { latitude: 0, longitude: 0 })
    );
    expect(res.status).toBe(201);
    const row = await query(`SELECT location_coordinates IS NOT NULL AS has_point FROM crew_calls WHERE id = $1`, [res.body.data.id]);
    expect(row.rows[0].has_point).toBe(true);
  });
});
