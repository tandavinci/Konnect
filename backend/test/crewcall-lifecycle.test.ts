import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, day, query, resetAll, TestUser } from './helpers';

describe('crew call lifecycle', () => {
  let craftId: number;
  let poster: TestUser;
  let a: TestUser;
  let b: TestUser;

  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
    poster = await createUser({ name: 'Poster', tier: 1 });
    a = await createUser({ name: 'Applicant A', craftId });
    b = await createUser({ name: 'Applicant B', craftId });
  });
  afterAll(closeAll);

  async function newCall(extra: Record<string, unknown> = {}) {
    const res = await authed(poster.token).post('/crew-calls').send(crewCallBody(craftId, extra));
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  }

  it('rejects an end date before the start date', async () => {
    const res = await authed(poster.token).post('/crew-calls').send(
      crewCallBody(craftId, { start_date: day(12), end_date: day(10) })
    );
    expect(res.status).toBe(400);
  });

  it('runs apply, accept, double-respond, form team', async () => {
    const id = await newCall();

    const applied = await authed(a.token).post(`/crew-calls/${id}/apply`).send({ day_rate: '15,000 INR' });
    expect(applied.status).toBe(201);
    const appId = applied.body.data.id;

    const again = await authed(a.token).post(`/crew-calls/${id}/apply`).send({});
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_APPLIED');

    const own = await authed(poster.token).post(`/crew-calls/${id}/apply`).send({});
    expect(own.status).toBe(400);

    const notBool = await authed(poster.token).patch(`/crew-calls/applications/${appId}`).send({ accept: 'yes' });
    expect(notBool.status).toBe(400);

    const stranger = await authed(b.token).patch(`/crew-calls/applications/${appId}`).send({ accept: true });
    expect(stranger.status).toBe(403);

    const accepted = await authed(poster.token).patch(`/crew-calls/applications/${appId}`).send({ accept: true });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.status).toBe('accepted');

    const second = await authed(poster.token).patch(`/crew-calls/applications/${appId}`).send({ accept: false });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('ALREADY_RESPONDED');

    const team = await authed(poster.token).post('/teams/from-crew-call').send({ crew_call_id: id });
    expect(team.status).toBe(201);
    const members = await query(`SELECT user_id FROM team_members WHERE team_id = $1`, [team.body.data.id]);
    expect(members.rows.map((r: any) => r.user_id).sort()).toEqual([poster.id, a.id].sort());

    const status = await query(`SELECT status FROM crew_calls WHERE id = $1`, [id]);
    expect(status.rows[0].status).not.toBe('OPEN');

    const repeat = await authed(poster.token).post('/teams/from-crew-call').send({ crew_call_id: id });
    expect(repeat.status).toBe(409);
    expect(repeat.body.error.code).toBe('CREW_CALL_CLOSED');

    const late = await authed(b.token).post(`/crew-calls/${id}/apply`).send({});
    expect(late.status).toBe(400);
    expect(late.body.error.code).toBe('CREW_CALL_CLOSED');
  });

  it('rejects applications to an expired call', async () => {
    const id = await newCall();
    await query(`UPDATE crew_calls SET expires_at = NOW() - interval '1 hour' WHERE id = $1`, [id]);
    const res = await authed(a.token).post(`/crew-calls/${id}/apply`).send({});
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CREW_CALL_EXPIRED');
  });

  it('rejects applications once the call is full', async () => {
    const id = await newCall();
    await query(`UPDATE crew_calls SET max_applicants = 1 WHERE id = $1`, [id]);
    expect((await authed(a.token).post(`/crew-calls/${id}/apply`).send({})).status).toBe(201);
    const res = await authed(b.token).post(`/crew-calls/${id}/apply`).send({});
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CREW_CALL_FULL');
  });

  it('rolls the team back when the call cannot form one', async () => {
    const id = await newCall();
    await query(`UPDATE crew_calls SET status = 'CANCELLED' WHERE id = $1`, [id]);
    const before = await query(`SELECT COUNT(*)::int AS n FROM project_teams`);
    const res = await authed(poster.token).post('/teams/from-crew-call').send({ crew_call_id: id });
    expect(res.status).toBe(409);
    const after = await query(`SELECT COUNT(*)::int AS n FROM project_teams`);
    expect(after.rows[0].n).toBe(before.rows[0].n);
  });
});
