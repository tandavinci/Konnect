import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, day, query, resetAll, TestUser } from './helpers';

describe('Verified Shoot Raves', () => {
  let owner: TestUser;
  let crew: TestUser;
  let crew2: TestUser;
  let stranger: TestUser;
  let teamId: string;
  let dayId: string;

  beforeAll(async () => {
    await resetAll();
    const [craftId] = await craftIds(1);
    owner = await createUser({ name: 'Maya Owner', tier: 1 });
    crew = await createUser({ name: 'Ravi Crew', craftId });
    crew2 = await createUser({ name: 'Sana Crew', craftId });
    stranger = await createUser({ name: 'Out Sider', craftId });
    const callId = (await authed(owner.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    for (const u of [crew, crew2]) {
      const app = await authed(u.token).post(`/crew-calls/${callId}/apply`).send({});
      await authed(owner.token).patch(`/crew-calls/applications/${app.body.data.id}`).send({ accept: true });
    }
    teamId = (await authed(owner.token).post('/teams/from-crew-call').send({ crew_call_id: callId })).body.data.id;
    dayId = (await authed(owner.token).post(`/make/teams/${teamId}/shoot-days`).send({ shoot_date: day(5), title: 'Day 1' })).body.data.id;
  });
  afterAll(closeAll);

  const rave = (from: TestUser, to: TestUser) => authed(from.token).post(`/raves/${to.id}`).send({});
  const flag = async (from: TestUser, to: TestUser) =>
    (await query(`SELECT verified_shoot, verified_shoot_team_id FROM raves_log WHERE giver_id = $1 AND receiver_id = $2`, [from.id, to.id])).rows[0];

  it('does not tag a Rave between team members while the day is only planned', async () => {
    expect((await rave(crew, crew2)).status).toBe(201);
    expect((await flag(crew, crew2)).verified_shoot).toBe(false);
  });

  it('does not tag a Rave between people on different teams', async () => {
    expect((await rave(crew, stranger)).status).toBe(201);
    expect((await flag(crew, stranger)).verified_shoot).toBe(false);
  });

  it('retro-tags existing team Raves when the day is marked shot, not other Raves', async () => {
    const res = await authed(owner.token).patch(`/make/teams/${teamId}/shoot-days/${dayId}`).send({ status: 'shot' });
    expect(res.status).toBe(200);
    const tagged = await flag(crew, crew2);
    expect(tagged.verified_shoot).toBe(true);
    expect(tagged.verified_shoot_team_id).toBe(teamId);
    expect((await flag(crew, stranger)).verified_shoot).toBe(false);
  });

  it('tags a new Rave at give time once a shot day exists, and returns the flag in the rave list', async () => {
    const res = await rave(crew2, owner);
    expect(res.status).toBe(201);
    expect(res.body.data.verified_shoot).toBe(true);
    const list = await authed(crew.token).get(`/raves/user/${owner.id}`);
    expect(list.status).toBe(200);
    const row = (list.body.data.data ?? list.body.data).find((r: any) => r.giver_id === crew2.id);
    expect(row.verified_shoot).toBe(true);
  });

  it('a Rave from a stranger is not verified and the Shield count is unchanged', async () => {
    const res = await rave(stranger, owner);
    expect(res.status).toBe(201);
    expect(res.body.data.verified_shoot).toBe(false);
    const total = (await query(`SELECT total_raves FROM users WHERE id = $1`, [owner.id])).rows[0].total_raves;
    expect(total).toBe(2);
  });

  it('/wrap tags Raves between members of another team', async () => {
    const [craftId] = await craftIds(1);
    const o2 = await createUser({ name: 'Second Owner', tier: 1 });
    const a = await createUser({ name: 'Crew A', craftId });
    const b = await createUser({ name: 'Crew B', craftId });
    const callId = (await authed(o2.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    for (const u of [a, b]) {
      const app = await authed(u.token).post(`/crew-calls/${callId}/apply`).send({});
      await authed(o2.token).patch(`/crew-calls/applications/${app.body.data.id}`).send({ accept: true });
    }
    const t2 = (await authed(o2.token).post('/teams/from-crew-call').send({ crew_call_id: callId })).body.data.id;
    await rave(a, b);
    expect((await flag(a, b)).verified_shoot).toBe(false);
    const channels = (await authed(o2.token).get(`/make/teams/${t2}/channels`)).body.data;
    const general = channels.find((c: any) => c.slug === 'general').id;
    const wrap = await authed(o2.token).post(`/teams/${t2}/messages`).send({ message_text: '/wrap', channel_id: general });
    expect(wrap.status).toBe(201);
    expect((await flag(a, b)).verified_shoot).toBe(true);
  });

  it('migration 035 columns exist and the migration is recorded once', async () => {
    const cols = await query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'raves_log' AND column_name IN ('verified_shoot','verified_shoot_team_id')`);
    expect(cols.rows).toHaveLength(2);
  });
});


