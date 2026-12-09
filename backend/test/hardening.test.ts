import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import http from 'http';
import { AddressInfo } from 'net';
import { io as connect, Socket } from 'socket.io-client';
import { initSocketServer } from '../src/services/chat.service';
import { PAID_BOOST_ENABLED } from '../src/feed/weights';
import { moderate, parseArgs } from '../scripts/moderate';
import { authed, closeAll, craftIds, createUser, crewCallBody, query, resetAll, TestUser, verifyUser } from './helpers';

/** Wait for one event on a socket, or resolve null after `ms` (for "nothing should arrive"). */
function once<T = any>(socket: Socket, event: string, ms = 2000): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    socket.once(event, (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

afterAll(closeAll);

describe('team sockets', () => {
  let server: http.Server;
  let url: string;
  let owner: TestUser;
  let member: TestUser;
  let outsider: TestUser;
  let teamId: string;
  const open: Socket[] = [];

  async function client(user: TestUser): Promise<Socket> {
    const s = connect(url, { path: '/ws', auth: { token: user.token }, transports: ['websocket'], reconnection: false });
    open.push(s);
    await once(s, 'connect', 5000);
    return s;
  }

  beforeAll(async () => {
    await resetAll();
    server = http.createServer();
    initSocketServer(server);
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const [craftId] = await craftIds(1);
    owner = await createUser({ name: 'Owner', tier: 1 });
    member = await createUser({ name: 'Member', craftId });
    outsider = await createUser({ name: 'Outsider', craftId });
    const callId = (await authed(owner.token).post('/crew-calls').send(crewCallBody(craftId))).body.data.id;
    const appId = (await authed(member.token).post(`/crew-calls/${callId}/apply`).send({})).body.data.id;
    await authed(owner.token).patch(`/crew-calls/applications/${appId}`).send({ accept: true });
    teamId = (await authed(owner.token).post('/teams/from-crew-call').send({ crew_call_id: callId })).body.data.id;
  });
  afterAll(async () => {
    open.forEach((s) => s.close());
    await new Promise((r) => server.close(r));
  });

  it('refuses a socket without a valid token', async () => {
    const s = connect(url, { path: '/ws', auth: { token: 'nope' }, transports: ['websocket'], reconnection: false });
    open.push(s);
    const err = await once<Error>(s, 'connect_error', 5000);
    expect(err?.message).toBe('Invalid token');
  });

  it('answers join_team from a non-member with an error and no room', async () => {
    const s = await client(outsider);
    const err = once<{ message: string }>(s, 'error');
    const joined = once(s, 'joined_team', 500);
    s.emit('join_team', teamId);
    expect((await err)?.message).toBe("You're not on this team.");
    expect(await joined).toBeNull();
  });

  it('lets a member join, and delivers team_send_message to members only', async () => {
    const m = await client(member);
    const o = await client(owner);
    const out = await client(outsider);
    const joined = once(m, 'joined_team');
    m.emit('join_team', teamId);
    expect(await joined).toEqual({ teamId });
    o.emit('join_team', teamId);
    await once(o, 'joined_team');
    out.emit('join_team', teamId); // refused, so it never joins the room
    const seenByOwner = once<any>(o, 'team_message');
    const seenByOutsider = once(out, 'team_message', 800);
    m.emit('team_send_message', { teamId, message: '  Call time is 6am  ' });
    const msg = await seenByOwner;
    expect(msg?.message_text).toBe('Call time is 6am');
    expect(await seenByOutsider).toBeNull();
    const stored = await query(`SELECT message_text FROM team_messages WHERE team_id = $1`, [teamId]);
    expect(stored.rows.map((r) => r.message_text)).toContain('Call time is 6am');
  });

  it('rejects an empty team message and a message from a non-member', async () => {
    const m = await client(member);
    const empty = once<{ message: string }>(m, 'error');
    m.emit('team_send_message', { teamId, message: '   ' });
    expect((await empty)?.message).toBe('Write a message before sending.');

    const out = await client(outsider);
    const before = (await query(`SELECT COUNT(*)::int AS n FROM team_messages WHERE team_id = $1`, [teamId])).rows[0].n;
    const denied = once<{ message: string }>(out, 'error');
    out.emit('team_send_message', { teamId, message: 'let me in' });
    expect((await denied)?.message).toBe("You're not on this team.");
    const after = (await query(`SELECT COUNT(*)::int AS n FROM team_messages WHERE team_id = $1`, [teamId])).rows[0].n;
    expect(after).toBe(before);
  });

  it('sends team_typing to other members, and nothing from a non-member', async () => {
    const m = await client(member);
    const o = await client(owner);
    m.emit('join_team', teamId);
    await once(m, 'joined_team');
    o.emit('join_team', teamId);
    await once(o, 'joined_team');
    const typing = once<any>(o, 'team_user_typing');
    m.emit('team_typing', { teamId, isTyping: true });
    expect(await typing).toMatchObject({ userId: member.id, isTyping: true });

    const out = await client(outsider);
    const stray = once(o, 'team_user_typing', 800);
    out.emit('team_typing', { teamId, isTyping: true });
    expect(await stray).toBeNull();
  });
});

describe('pitch comment caps', () => {
  let poster: TestUser;
  let jobId: string;

  async function pitch(user: TestUser) {
    return authed(user.token).post(`/jobs/${jobId}/comments`).send({ comment_text: 'I can shoot this. Reel in my profile.' });
  }

  beforeAll(async () => {
    await resetAll();
    const [craftId] = await craftIds(1);
    poster = await createUser({ name: 'Poster', tier: 1 });
    const job = await authed(poster.token).post('/jobs').send({ title: 'DOP for a short', description: 'Three days in Mumbai.', target_craft_id: craftId });
    expect(job.status).toBe(201);
    jobId = job.body.data.id;
  });
  it('stops a free user with under 5 Raves at 5 pitches a day', async () => {
    const u = await createUser({ name: 'Newcomer', raves: 4 });
    for (let i = 0; i < 5; i++) expect((await pitch(u)).status).toBe(201);
    const over = await pitch(u);
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('DAILY_LIMIT_REACHED');
  });

  it('stops a free user with 5 or more Raves at 15, and reads the Rave count live', async () => {
    const u = await createUser({ name: 'Established', raves: 5 });
    for (let i = 0; i < 15; i++) expect((await pitch(u)).status).toBe(201);
    expect((await pitch(u)).status).toBe(429);
    // The JWT still says 5 Raves; the live count decides.
    const stale = await createUser({ name: 'Stale claim', raves: 5 });
    await query(`UPDATE users SET total_raves = 0 WHERE id = $1`, [stale.id]);
    for (let i = 0; i < 5; i++) expect((await pitch(stale)).status).toBe(201);
    expect((await pitch(stale)).status).toBe(429);
  });

  it('does not cap Pro users', async () => {
    const pro = await createUser({ name: 'Pro', tier: 1 });
    for (let i = 0; i < 16; i++) expect((await pitch(pro)).status).toBe(201);
  });
});

describe('paid boost', () => {
  it('stays disabled in the real ranker constants', () => {
    expect(PAID_BOOST_ENABLED).toBe(false);
  });

  it('is ignored by the real feed: the demo-only preview_boost flag changes nothing', async () => {
    await resetAll();
    const [craftId] = await craftIds(1);
    const viewer = await createUser({ name: 'Viewer', craftId });
    const pro = await createUser({ name: 'Pro author', tier: 1, craftId });
    await verifyUser(pro.id);
    const post = await authed(pro.token).post('/posts').send({ body: 'Wrapped a night shoot.', interest_ids: [craftId] });
    expect(post.status).toBe(201);
    const plain = await authed(viewer.token).get('/feed?limit=20');
    const flagged = await authed(viewer.token).get('/feed?limit=20&preview_boost=1');
    expect(flagged.status).toBe(200);
    const ids = (r: any) => r.body.data.items.map((i: any) => `${i.type}:${i.id}:${i.reason.text}`);
    expect(ids(flagged)).toEqual(ids(plain));
    expect(JSON.stringify(flagged.body)).not.toContain('Preview');
  });
});

describe('moderation script', () => {
  let author: TestUser;
  let reporter: TestUser;
  let postId: string;
  let commentId: string;

  beforeAll(async () => {
    await resetAll();
    author = await createUser({ name: 'Author' });
    reporter = await createUser({ name: 'Reporter' });
    await verifyUser(author.id);
    postId = (await query(`INSERT INTO posts (author_id, kind, body) VALUES ($1, 'text', 'Spam spam') RETURNING id`, [author.id])).rows[0].id;
    commentId = (await query(`INSERT INTO post_comments (post_id, author_id, body) VALUES ($1, $2, 'More spam') RETURNING id`, [postId, author.id])).rows[0].id;
  });
  const reportId = async (type: string, id: string) =>
    (await query(`SELECT id FROM content_reports WHERE target_type = $1 AND target_id = $2`, [type, id])).rows[0].id as string;

  it('parses flags and rejects unknown ones', () => {
    expect(parseArgs(['--report', 'abc', '--remove'])).toEqual({ report: 'abc', action: 'remove' });
    expect(() => parseArgs(['--nuke'])).toThrow(/Unknown argument/);
  });

  it('removes a reported post and closes its report', async () => {
    expect((await authed(reporter.token).post(`/posts/${postId}/report`).send({ reason: 'Spam' })).status).toBe(201);
    expect(await moderate({ list: true })).toContain(postId);
    const msg = await moderate({ report: await reportId('post', postId), action: 'remove' });
    expect(msg).toContain('1 report(s) actioned');
    expect((await query(`SELECT status FROM posts WHERE id = $1`, [postId])).rows[0].status).toBe('removed');
    expect((await authed(reporter.token).get(`/posts/${postId}`)).status).toBe(404);
  });

  it('dismisses a report without touching the comment', async () => {
    expect((await authed(reporter.token).post(`/posts/${postId}/comments/${commentId}/report`).send({ reason: 'Not spam after all' })).status).toBe(201);
    const msg = await moderate({ report: await reportId('post_comment', commentId), action: 'dismiss' });
    expect(msg).toContain('dismissed');
    expect((await query(`SELECT status FROM post_comments WHERE id = $1`, [commentId])).rows[0].status).toBe('active');
  });

  it('refuses a closed report, an unknown report and a bad id', async () => {
    await expect(moderate({ report: await reportId('post', postId), action: 'remove' })).rejects.toThrow(/already actioned/);
    await expect(moderate({ report: '00000000-0000-4000-8000-000000000000', action: 'remove' })).rejects.toThrow(/No report/);
    await expect(moderate({ report: 'not-an-id', action: 'remove' })).rejects.toThrow(/--report/);
  });

  it('rejects one profile media row', async () => {
    const id = (await query(
      `INSERT INTO profile_media (user_id, slot, kind, url, storage_key, mime, bytes) VALUES ($1, 1, 'still', 'https://x.test/a.webp', 'k', 'image/webp', 10) RETURNING id`,
      [author.id]
    )).rows[0].id;
    await moderate({ media: id, action: 'remove' });
    expect((await query(`SELECT status FROM profile_media WHERE id = $1`, [id])).rows[0].status).toBe('rejected');
  });
});
