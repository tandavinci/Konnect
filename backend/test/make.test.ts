import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { authed, closeAll, createUser, day, eventually, query, resetAll, TestUser } from './helpers';

describe('Make release 1: channels, tasks, schedule, call sheets', () => {
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let teamId: string;
  let generalId: string;
  let announcementsId: string;

  beforeAll(async () => {
    await resetAll();
    owner = await createUser({ name: 'Maya Owner', tier: 1 });
    member = await createUser({ name: 'Ravi Member' });
    outsider = await createUser({ name: 'Out Sider' });
    const team = await authed(owner.token).post('/teams').send({ name: 'Monsoon unit' });
    expect(team.status).toBe(201);
    teamId = team.body.data.id;
    expect((await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id, role: 'DoP' })).status).toBe(201);
  });
  afterAll(closeAll);

  const base = () => `/make/teams/${teamId}`;

  it('creates #general and #announcements when a team is created', async () => {
    const res = await authed(member.token).get(`${base()}/channels`);
    expect(res.status).toBe(200);
    const kinds = res.body.data.map((c: any) => c.kind);
    expect(kinds).toEqual(['general', 'announcements', 'department', 'department', 'department', 'department']);
    generalId = res.body.data[0].id;
    announcementsId = res.body.data[1].id;
  });

  it('answers 403 "You\'re not on this team." to a non-member on every route', async () => {
    const id = '11111111-1111-4111-8111-111111111111';
    const routes: Array<[string, string, object?]> = [
      ['get', `/channels`], ['post', `/channels`, { name: 'extras' }], ['post', `/channels/${id}/read`],
      ['get', `/messages`], ['post', `/messages`, { message_text: 'hi' }],
      ['get', `/tasks`], ['post', `/tasks`, { title: 'x' }], ['patch', `/tasks/${id}`, { title: 'y' }], ['delete', `/tasks/${id}`],
      ['get', `/shoot-days`], ['post', `/shoot-days`, { shoot_date: day(3), title: 'Day 1' }],
      ['patch', `/shoot-days/${id}`, { title: 'z' }], ['delete', `/shoot-days/${id}`],
      ['get', `/shoot-days/${id}/call-sheet`], ['put', `/shoot-days/${id}/call-sheet`, { notes: 'n' }],
      ['get', `/call-sheets`], ['get', `/call-sheets/${id}`], ['post', `/call-sheets/${id}/publish`],
      ['get', `/files`], ['post', `/files/init`, { name: 'a.pdf', mime: 'application/pdf', bytes: 10 }],
      ['post', `/files/complete`, { file_id: id }], ['get', `/files/${id}/url`], ['delete', `/files/${id}`],
      ['get', `/calls`], ['post', `/calls`, { title: 'c', starts_at: new Date().toISOString(), duration_min: 30, join_url: 'https://meet.google.com/abc' }],
      ['patch', `/calls/${id}`, { title: 'd' }], ['delete', `/calls/${id}`], ['get', `/calls/${id}/ics`], ['post', `/calls/${id}/ics-link`],
    ];
    for (const [method, p, body] of routes) {
      const req = (authed(outsider.token) as any)[method](`${base()}${p}`);
      const res = await (body ? req.send(body) : req);
      expect(res.status, `${method} ${p}`).toBe(403);
      expect(res.body.error.message).toBe('You\'re not on this team.');
    }
    expect((await authed(member.token).get(`/make/teams/${teamId}/tasks`)).status).toBe(200);
  });

  it('posts to a channel, defaults to #general, and keeps #announcements owner-only', async () => {
    const plain = await authed(member.token).post(`/teams/${teamId}/messages`).send({ message_text: 'old client message' });
    expect(plain.status).toBe(201);
    expect(plain.body.data.channel_id).toBe(generalId);
    const viaMake = await authed(member.token).post(`${base()}/messages`).send({ message_text: 'in general', channel_id: generalId });
    expect(viaMake.status).toBe(201);
    const memberAnn = await authed(member.token).post(`${base()}/messages`).send({ message_text: 'hi', channel_id: announcementsId });
    expect(memberAnn.status).toBe(403);
    const ownerAnn = await authed(owner.token).post(`${base()}/messages`).send({ message_text: 'Wrap at 7', channel_id: announcementsId });
    expect(ownerAnn.status).toBe(201);
    const general = await authed(owner.token).get(`${base()}/messages?channel_id=${generalId}`);
    expect(general.body.data.map((m: any) => m.message_text)).toContain('in general');
    expect(general.body.data.map((m: any) => m.message_text)).not.toContain('Wrap at 7');
    const old = await authed(owner.token).get(`/teams/${teamId}/messages`);
    expect(old.body.data.map((m: any) => m.message_text)).toContain('old client message');
  });

  it('rejects a channel from another team', async () => {
    const other = await authed(outsider.token).post('/teams').send({ name: 'Other team' });
    const otherChannels = await authed(outsider.token).get(`/make/teams/${other.body.data.id}/channels`);
    const res = await authed(member.token).post(`${base()}/messages`).send({ message_text: 'x', channel_id: otherChannels.body.data[0].id });
    expect(res.status).toBe(404);
  });

  it('counts unread messages per channel and clears them on read', async () => {
    await authed(owner.token).post(`${base()}/messages`).send({ message_text: 'one', channel_id: generalId });
    await authed(owner.token).post(`${base()}/messages`).send({ message_text: 'two', channel_id: generalId });
    let list = await authed(member.token).get(`${base()}/channels`);
    expect(list.body.data[0].unread_count).toBeGreaterThanOrEqual(2);
    expect((await authed(member.token).post(`${base()}/channels/${generalId}/read`)).status).toBe(200);
    list = await authed(member.token).get(`${base()}/channels`);
    expect(list.body.data[0].unread_count).toBe(0);
  });

  it('only the owner creates custom channels', async () => {
    expect((await authed(member.token).post(`${base()}/channels`).send({ name: 'Wardrobe' })).status).toBe(403);
    const ok = await authed(owner.token).post(`${base()}/channels`).send({ name: 'Wardrobe' });
    expect(ok.status).toBe(201);
    expect(ok.body.data.slug).toBe('wardrobe');
    expect((await authed(owner.token).post(`${base()}/channels`).send({ name: 'Wardrobe' })).status).toBe(409);
  });

  it('notifies a member who is @mentioned', async () => {
    await authed(owner.token).post(`${base()}/messages`).send({ message_text: 'Need @Ravi Member on set early', channel_id: generalId });
    const n = await eventually(async () => {
      const r = await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_MENTION'`, [member.id]);
      return r.rows[0];
    });
    expect(n.title).toContain('mentioned you');
  });

  describe('tasks', () => {
    let taskId: string;
    it('lets a member create and assign a task, and notifies the assignee', async () => {
      const res = await authed(member.token).post(`${base()}/tasks`).send({ title: 'Book the lens kit', assignee_id: owner.id, priority: 'high', due_date: day(2) });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ status: 'todo', priority: 'high', assignee_id: owner.id, assignee_name: 'Maya Owner' });
      expect(res.body.data.due_date).toBe(day(2));
      taskId = res.body.data.id;
      const n = await eventually(async () => (await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_TASK_ASSIGNED'`, [owner.id])).rows[0]);
      expect(n.body).toBe('Book the lens kit');
    });
    it('moves a task to done and filters by status', async () => {
      const res = await authed(owner.token).patch(`${base()}/tasks/${taskId}`).send({ status: 'done' });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('done');
      const done = await authed(member.token).get(`${base()}/tasks?status=done`);
      expect(done.body.data.map((t: any) => t.id)).toEqual([taskId]);
      const todo = await authed(member.token).get(`${base()}/tasks?status=todo`);
      expect(todo.body.data).toHaveLength(0);
    });
    it('refuses to assign to someone outside the team and protects other people\'s tasks', async () => {
      const bad = await authed(member.token).post(`${base()}/tasks`).send({ title: 'x', assignee_id: outsider.id });
      expect(bad.status).toBe(400);
      const ownerTask = await authed(owner.token).post(`${base()}/tasks`).send({ title: 'Owner only' });
      expect((await authed(member.token).patch(`${base()}/tasks/${ownerTask.body.data.id}`).send({ title: 'mine now' })).status).toBe(403);
      expect((await authed(member.token).delete(`${base()}/tasks/${ownerTask.body.data.id}`)).status).toBe(403);
      expect((await authed(owner.token).delete(`${base()}/tasks/${ownerTask.body.data.id}`)).status).toBe(200);
    });
    it('validates input', async () => {
      expect((await authed(member.token).post(`${base()}/tasks`).send({ title: '' })).status).toBe(400);
      expect((await authed(member.token).patch(`${base()}/tasks/${taskId}`).send({})).status).toBe(400);
    });
  });

  describe('shoot days and call sheets', () => {
    let dayId: string;
    let sheetId: string;
    it('lets only the owner create and change shoot days, and notifies on a change', async () => {
      expect((await authed(member.token).post(`${base()}/shoot-days`).send({ shoot_date: day(5), title: 'Day 1' })).status).toBe(403);
      const res = await authed(owner.token).post(`${base()}/shoot-days`).send({
        shoot_date: day(5), title: 'Day 1: Rooftop', call_time: '06:30', location_name: 'Dadar rooftop',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({ shoot_date: day(5), call_time: '06:30:00' });
      dayId = res.body.data.id;
      expect((await authed(member.token).patch(`${base()}/shoot-days/${dayId}`).send({ call_time: '07:00' })).status).toBe(403);
      const moved = await authed(owner.token).patch(`${base()}/shoot-days/${dayId}`).send({ call_time: '07:00' });
      expect(moved.body.data.call_time).toBe('07:00:00');
      const n = await eventually(async () => (await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_SHOOT_DAY_CHANGED'`, [member.id])).rows[0]);
      expect(n.title).toContain('Day 1: Rooftop');
      const list = await authed(member.token).get(`${base()}/shoot-days`);
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0].has_call_sheet).toBe(false);
    });
    it('keeps a draft call sheet private to the owner', async () => {
      expect((await authed(member.token).put(`${base()}/shoot-days/${dayId}/call-sheet`).send({ notes: 'x' })).status).toBe(403);
      const res = await authed(owner.token).put(`${base()}/shoot-days/${dayId}/call-sheet`).send({
        general_call_time: '06:30', hospital_name: 'Lilavati', emergency_contact: 'Prod 98200 00000',
        scenes: [{ scene_no: '12', set: 'Rooftop', pages: '2 1/8' }],
        entries: [{ user_id: member.id, display_name: 'Ravi Member', role: 'DoP', call_time: '06:00' }, { display_name: 'Guest actor', role: 'Cast' }],
      });
      expect(res.status).toBe(200);
      sheetId = res.body.data.id;
      expect(res.body.data).toMatchObject({ status: 'draft', version: 1, general_call_time: '06:30:00' });
      expect(res.body.data.entries).toHaveLength(2);
      expect((await authed(member.token).get(`${base()}/call-sheets/${sheetId}`)).status).toBe(404);
      expect((await authed(member.token).get(`${base()}/call-sheets`)).body.data).toHaveLength(0);
      expect((await authed(member.token).get(`${base()}/shoot-days/${dayId}/call-sheet`)).body.data).toBeNull();
      expect((await authed(owner.token).get(`${base()}/call-sheets`)).body.data).toHaveLength(1);
    });
    it('rejects a crew line for someone who is not on the team', async () => {
      const res = await authed(owner.token).put(`${base()}/shoot-days/${dayId}/call-sheet`).send({ entries: [{ user_id: outsider.id, display_name: 'Nope' }] });
      expect(res.status).toBe(400);
      const still = await authed(owner.token).get(`${base()}/call-sheets/${sheetId}`);
      expect(still.body.data.entries).toHaveLength(2);
    });
    it('lets only the owner publish; republishing bumps the version', async () => {
      expect((await authed(member.token).post(`${base()}/call-sheets/${sheetId}/publish`)).status).toBe(403);
      const first = await authed(owner.token).post(`${base()}/call-sheets/${sheetId}/publish`);
      expect(first.status).toBe(200);
      expect(first.body.data).toMatchObject({ status: 'published', version: 1 });
      const seen = await authed(member.token).get(`${base()}/call-sheets/${sheetId}`);
      expect(seen.status).toBe(200);
      expect(seen.body.data.shoot_day.title).toBe('Day 1: Rooftop');
      const second = await authed(owner.token).post(`${base()}/call-sheets/${sheetId}/publish`);
      expect(second.body.data.version).toBe(2);
      const notes = await eventually(async () => {
        const r = await query(`SELECT * FROM notifications WHERE user_id = $1 AND type = 'MAKE_CALL_SHEET_PUBLISHED' ORDER BY created_at`, [member.id]);
        return r.rows.length >= 2 ? r.rows : null;
      });
      expect(notes[1].title).toContain('v2');
    });
    it('does not reuse older notification types', async () => {
      const r = await query(`SELECT DISTINCT type FROM notifications WHERE type LIKE 'MAKE_%' ORDER BY type`);
      expect(r.rows.map((x: any) => x.type)).toEqual(['MAKE_CALL_SHEET_PUBLISHED', 'MAKE_MENTION', 'MAKE_SHOOT_DAY_CHANGED', 'MAKE_TASK_ASSIGNED']);
    });
  });

  it('backfills existing team messages into #general (migration 029 statements)', async () => {
    const legacyOwner = await createUser({ name: 'Legacy' });
    const t = await query(`INSERT INTO project_teams (name, owner_id) VALUES ('Legacy team', $1) RETURNING id`, [legacyOwner.id]);
    const id = t.rows[0].id;
    await query(`INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, 'Owner')`, [id, legacyOwner.id]);
    await query(`INSERT INTO team_messages (team_id, sender_id, message_text) VALUES ($1, $2, 'before Make')`, [id, legacyOwner.id]);
    const sql = fs.readFileSync(path.join(__dirname, '../src/database/migrations/029_make_core.sql'), 'utf8');
    const statements = [
      sql.match(/INSERT INTO make_channels[\s\S]*?'general', 'general'[\s\S]*?;/)![0],
      sql.match(/INSERT INTO make_channels[\s\S]*?'announcements'[\s\S]*?;/)![0],
      sql.match(/UPDATE team_messages[\s\S]*?;/)![0],
    ];
    for (const s of statements) await query(s);
    // running them twice changes nothing
    for (const s of statements) await query(s);
    const rows = await query(
      `SELECT mc.slug FROM team_messages tm JOIN make_channels mc ON mc.id = tm.channel_id WHERE tm.team_id = $1`, [id]);
    expect(rows.rows.map((r: any) => r.slug)).toEqual(['general']);
    const channels = await query(`SELECT COUNT(*)::int AS n FROM make_channels WHERE team_id = $1`, [id]);
    expect(channels.rows[0].n).toBe(2);
    const list = await authed(legacyOwner.token).get(`/make/teams/${id}/messages`);
    expect(list.body.data.map((m: any) => m.message_text)).toContain('before Make');
  });
});

