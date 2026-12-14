import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import http from 'http';
import { AddressInfo } from 'net';
import { io as connect } from 'socket.io-client';
import { initSocketServer } from '../src/services/chat.service';
import { authed, closeAll, craftIds, createUser, crewCallBody, eventually, query, redis, resetAll, TestUser } from './helpers';

describe('Slack-style workspaces: department channels, set cards, slash commands', () => {
  let owner: TestUser;
  let crew: TestUser;
  let crew2: TestUser;
  let outsider: TestUser;
  let teamId: string;
  let channels: Record<string, string> = {};

  const post = (token: string, channel: string, text: string) =>
    authed(token).post(`/teams/${teamId}/messages`).send({ message_text: text, channel_id: channels[channel] });

  beforeAll(async () => {
    await resetAll();
    const [craftId] = await craftIds(1);
    owner = await createUser({ name: 'Maya Owner', tier: 1 });
    crew = await createUser({ name: 'Ravi Crew', craftId });
    crew2 = await createUser({ name: 'Sana Crew', craftId });
    outsider = await createUser({ name: 'Out Sider' });
    const callId = (await authed(owner.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    for (const u of [crew, crew2]) {
      const app = await authed(u.token).post(`/crew-calls/${callId}/apply`).send({});
      await authed(owner.token).patch(`/crew-calls/applications/${app.body.data.id}`).send({ accept: true });
    }
    const team = await authed(owner.token).post('/teams/from-crew-call').send({ crew_call_id: callId });
    expect(team.status).toBe(201);
    teamId = team.body.data.id;
    const list = await authed(crew.token).get(`/make/teams/${teamId}/channels`);
    channels = Object.fromEntries(list.body.data.map((c: any) => [c.slug, c.id]));
  });
  afterAll(closeAll);

  it('scaffolds six channels on a team formed from a crew call', async () => {
    const list = await authed(crew.token).get(`/make/teams/${teamId}/channels`);
    expect(list.body.data.map((c: any) => c.slug)).toEqual([
      'general', 'announcements', 'call-sheets-and-locations', 'camera-and-lighting', 'dailies-and-files', 'sound-and-art',
    ]);
    const ann = list.body.data.find((c: any) => c.slug === 'announcements');
    expect(ann).toMatchObject({ name: 'general-announcements', kind: 'announcements', is_readonly: true });
    expect(list.body.data.filter((c: any) => c.kind === 'department')).toHaveLength(4);
  });

  it('read-only channel blocks crew and allows the owner', async () => {
    const blocked = await post(crew.token, 'announcements', 'hello?');
    expect(blocked.status).toBe(403);
    expect((await post(owner.token, 'announcements', 'Unit call is 6am')).status).toBe(201);
    expect((await post(crew.token, 'camera-and-lighting', 'Lens kit ready')).status).toBe(201);
  });

  it('/callsheet pins a card and notifies the crew', async () => {
    const res = await post(owner.token, 'call-sheets-and-locations', '/callsheet 06:30 Film City Gate 2 @19.1663,72.8526');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ message_type: 'callsheet_card', ack_count: 0 });
    expect(res.body.data.pinned_at).toBeTruthy();
    expect(res.body.data.card).toMatchObject({ call_time: '06:30', place: 'Film City Gate 2', latitude: 19.1663, longitude: 72.8526 });
    const list = await authed(crew.token).get(`/teams/${teamId}/messages?channel_id=${channels['call-sheets-and-locations']}`);
    const card = list.body.data.find((m: any) => m.message_type === 'callsheet_card');
    expect(card.card.place).toBe('Film City Gate 2');
    expect(card.acked_by_me).toBe(false);
    await eventually(async () => {
      const n = await query(`SELECT COUNT(*)::int AS n FROM notifications WHERE type = 'TEAM_CALLSHEET' AND user_id = $1`, [crew.id]);
      return n.rows[0].n === 1;
    });
  });

  it('rejects a malformed /callsheet and keeps /callsheet owner-only', async () => {
    expect((await post(owner.token, 'general', '/callsheet soon somewhere')).status).toBe(400);
    expect((await post(owner.token, 'general', '/callsheet 25:00 Gate')).status).toBe(400);
    expect((await post(owner.token, 'general', '/callsheet 06:00 Gate @95,10')).status).toBe(400);
    expect((await post(crew.token, 'general', '/callsheet 06:30 Gate')).status).toBe(403);
    expect((await post(crew.token, 'general', '/wrap')).status).toBe(403);
    // none of those became a message
    const n = await query(`SELECT COUNT(*)::int AS n FROM team_messages WHERE team_id = $1 AND message_text LIKE '/%'`, [teamId]);
    expect(n.rows[0].n).toBe(0);
  });

  it('acknowledgments are idempotent and counted; a non-member gets 403', async () => {
    const list = await authed(owner.token).get(`/teams/${teamId}/messages?channel_id=${channels['call-sheets-and-locations']}`);
    const cardId = list.body.data.find((m: any) => m.message_type === 'callsheet_card').id;
    const ack = (token: string) => authed(token).post(`/teams/${teamId}/messages/${cardId}/ack`);
    expect((await ack(crew.token)).body.data).toMatchObject({ acked: true, ack_count: 1 });
    expect((await ack(crew.token)).body.data.ack_count).toBe(1);
    expect((await ack(crew2.token)).body.data.ack_count).toBe(2);
    const out = await ack(outsider.token);
    expect(out.status).toBe(403);
    const after = await authed(crew.token).get(`/teams/${teamId}/messages?channel_id=${channels['call-sheets-and-locations']}`);
    const card = after.body.data.find((m: any) => m.id === cardId);
    expect(card.ack_count).toBe(2);
    expect(card.acked_by_me).toBe(true);
    // a plain text message is not ackable
    const text = await post(crew.token, 'general', 'plain');
    expect((await ack(crew.token).then(() => authed(crew.token).post(`/teams/${teamId}/messages/${text.body.data.id}/ack`))).status).toBe(404);
  });

  it('/wrap marks today shot with wrapped_at, creating the day when missing', async () => {
    const res = await post(owner.token, 'general', '/wrap');
    expect(res.status).toBe(201);
    expect(res.body.data.message_type).toBe('wrap_card');
    let days = await query(`SELECT status, wrapped_at FROM make_shoot_days WHERE team_id = $1 AND shoot_date = CURRENT_DATE`, [teamId]);
    expect(days.rows).toHaveLength(1);
    expect(days.rows[0].status).toBe('shot');
    expect(days.rows[0].wrapped_at).toBeTruthy();
    // an existing planned day for today is updated, not duplicated
    await query(`UPDATE make_shoot_days SET status = 'planned', wrapped_at = NULL WHERE team_id = $1`, [teamId]);
    expect((await post(owner.token, 'general', '/wrap')).status).toBe(201);
    days = await query(`SELECT status, wrapped_at FROM make_shoot_days WHERE team_id = $1`, [teamId]);
    expect(days.rows).toHaveLength(1);
    expect(days.rows[0].status).toBe('shot');
    expect(days.rows[0].wrapped_at).toBeTruthy();
  });

  it('/gear from any member notifies the rest of the team', async () => {
    const res = await post(crew.token, 'camera-and-lighting', '/gear 2 C-stands and a 4x4 floppy');
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({ message_type: 'gear_alert', card: { text: '2 C-stands and a 4x4 floppy' } });
    await eventually(async () => {
      const r = await query(`SELECT user_id FROM notifications WHERE type = 'TEAM_GEAR_REQUEST'`);
      return JSON.stringify(r.rows.map((x: any) => x.user_id).sort()) === JSON.stringify([owner.id, crew2.id].sort());
    });
    expect((await post(crew.token, 'general', '/gear')).status).toBe(400);
    expect((await post(outsider.token, 'general', '/gear anything')).status).toBe(403);
  });

  it('adding a department channel for an old team is idempotent (migration 033 backfill)', async () => {
    const legacyOwner = await createUser({ name: 'Legacy' });
    const t = await query(`INSERT INTO project_teams (name, owner_id) VALUES ('Legacy unit', $1) RETURNING id`, [legacyOwner.id]);
    const id = t.rows[0].id;
    await query(`INSERT INTO make_channels (team_id, slug, name, kind) VALUES ($1, 'general', 'general', 'general'), ($1, 'announcements', 'announcements', 'announcements')`, [id]);
    const sql = fs.readFileSync(path.join(__dirname, '../src/database/migrations/033_department_channels.sql'), 'utf8');
    const statements = [
      ...sql.match(/INSERT INTO make_channels[\s\S]*?;/g)!,
      sql.match(/UPDATE make_channels SET is_readonly[\s\S]*?;/)![0],
    ];
    expect(statements).toHaveLength(5);
    for (const round of [1, 2]) {
      for (const s of statements) await query(s);
      const rows = await query(`SELECT slug, is_readonly FROM make_channels WHERE team_id = $1 ORDER BY slug`, [id]);
      expect(rows.rows.map((r: any) => r.slug)).toEqual([
        'announcements', 'call-sheets-and-locations', 'camera-and-lighting', 'dailies-and-files', 'general', 'sound-and-art',
      ]);
      expect(rows.rows.find((r: any) => r.slug === 'announcements').is_readonly).toBe(true);
      expect(round).toBeGreaterThan(0);
    }
  });

  it('team_ack over the socket counts for members and answers a non-member with an error event', async () => {
    const server = http.createServer();
    initSocketServer(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const open = (token: string) => connect(url, { path: '/ws', auth: { token }, transports: ['websocket'], reconnection: false });
    const next = (s: any, ev: string) => new Promise<any>((res) => { const t = setTimeout(() => res(null), 3000); s.once(ev, (p: any) => { clearTimeout(t); res(p); }); });
    const m = open(crew.token);
    const o = open(outsider.token);
    try {
      await Promise.all([next(m, 'connect'), next(o, 'connect')]);
      const list = await authed(owner.token).get(`/teams/${teamId}/messages?channel_id=${channels['call-sheets-and-locations']}`);
      const cardId = list.body.data.find((x: any) => x.message_type === 'callsheet_card').id;
      m.emit('join_team', teamId);
      await next(m, 'joined_team');
      const seen = next(m, 'team_ack');
      m.emit('team_ack', { teamId, messageId: cardId });
      expect(await seen).toMatchObject({ message_id: cardId, ack_count: 2 });
      const err = next(o, 'error');
      o.emit('team_ack', { teamId, messageId: cardId });
      expect((await err).message).toBe('You\'re not on this team.');
    } finally {
      m.close(); o.close();
      await new Promise((r) => server.close(r));
    }
  });

  // Keep last
  // it disconnects Redis for the rest of the file.
  it('/gear answers 503 when Redis is down', async () => {
    redis.disconnect();
    const start = Date.now();
    while (redis.status !== 'end' && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 50));
    const res = await post(crew.token, 'general', '/gear a hot light');
    expect(res.status).toBe(503);
  });
});


