import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, query, resetAll, TestUser } from './helpers';

describe('team authorization', () => {
  let craftId: number;
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let callId: string;
  let teamId: string;

  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
    owner = await createUser({ name: 'Owner', tier: 1 });
    member = await createUser({ name: 'Member', craftId });
    outsider = await createUser({ name: 'Outsider', craftId });

    callId = (await authed(owner.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    const appId = (await authed(member.token).post(`/crew-calls/${callId}/apply`).send({})).body.data.id;
    await authed(owner.token).patch(`/crew-calls/applications/${appId}`).send({ accept: true });
    const team = await authed(owner.token).post('/teams/from-crew-call').send({ crew_call_id: callId });
    expect(team.status).toBe(201);
    teamId = team.body.data.id;
  });
  afterAll(closeAll);

  it('lets a member post and read messages', async () => {
    const sent = await authed(member.token).post(`/teams/${teamId}/messages`).send({ message_text: 'Call time is 6am' });
    expect(sent.status).toBe(201);
    const list = await authed(member.token).get(`/teams/${teamId}/messages`);
    expect(list.status).toBe(200);
    expect(list.body.data.some((m: any) => m.message_text === 'Call time is 6am')).toBe(true);
  });

  it('blocks a non-member from posting, reading messages, and opening the team', async () => {
    const post = await authed(outsider.token).post(`/teams/${teamId}/messages`).send({ message_text: 'let me in' });
    expect(post.status).toBe(403);
    expect((await authed(outsider.token).get(`/teams/${teamId}/messages`)).status).toBe(403);
    expect((await authed(outsider.token).get(`/teams/${teamId}`)).status).toBe(403);
  });

  it('rejects member_ids that were not accepted on the callers own crew call', async () => {
    const withCall = await authed(owner.token).post('/teams').send({
      name: 'Night unit', crew_call_id: callId, member_ids: [{ user_id: outsider.id, role: 'Gaffer' }],
    });
    expect(withCall.status).toBe(403);

    const noCall = await authed(owner.token).post('/teams').send({
      name: 'Night unit', member_ids: [{ user_id: outsider.id, role: 'Gaffer' }],
    });
    expect(noCall.status).toBe(403);

    const hijack = await authed(outsider.token).post('/teams').send({
      name: 'Stolen call', crew_call_id: callId, member_ids: [{ user_id: member.id, role: 'DoP' }],
    });
    expect(hijack.status).toBe(403);
    const teams = await query(`SELECT COUNT(*)::int AS n FROM project_teams`);
    expect(teams.rows[0].n).toBe(1);
  });

  it('only lets the owner add or remove people', async () => {
    const add = await authed(member.token).post(`/teams/${teamId}/members`).send({ user_id: outsider.id });
    expect(add.status).toBe(403);
    const remove = await authed(member.token).delete(`/teams/${teamId}/members/${owner.id}`);
    expect(remove.status).toBe(403);
  });

  it('removes a member, locks them out, and lets them rejoin', async () => {
    const removed = await authed(owner.token).delete(`/teams/${teamId}/members/${member.id}`);
    expect(removed.status).toBe(200);
    expect((await authed(member.token).get(`/teams/${teamId}`)).status).toBe(403);
    expect((await authed(member.token).post(`/teams/${teamId}/messages`).send({ message_text: 'hello?' })).status).toBe(403);

    const readded = await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id, role: 'Camera' });
    expect(readded.status).toBe(201);
    const back = await authed(member.token).post(`/teams/${teamId}/messages`).send({ message_text: 'back on set' });
    expect(back.status).toBe(201);

    const dupe = await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id });
    expect(dupe.status).toBe(409);
  });
});
