import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { API, app, authed, closeAll, createUser, eventually, query, redis, resetAll, verifyUser } from './helpers';

// 1x1 transparent PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

describe('posts, reactions, reports and comments', () => {
  let tags: number[] = [];
  beforeAll(async () => {
    await resetAll();
    tags = (await query(`SELECT id FROM interests ORDER BY id LIMIT 8`)).rows.map((r: { id: number }) => r.id);
  });
  afterAll(closeAll);

  const body = (extra: Record<string, unknown> = {}) => ({ body: 'Wrapped a night shoot on the Alexa Mini.', interest_ids: [tags[0], tags[1]], ...extra });

  it('requires a login', async () => {
    expect((await request(app).post(`${API}/posts`).send(body())).status).toBe(401);
    expect((await request(app).get(`${API}/posts/${randomUUID()}`)).status).toBe(401);
  });

  it('creates a text post with 1 to 5 interest tags and returns live counts', async () => {
    const user = await createUser({ name: 'Post Author' });
    const res = await authed(user.token).post('/posts').send(body());
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      author_id: user.id, author_name: 'Post Author', kind: 'text', reaction_count: 0, comment_count: 0, reacted: false, author_verified: false,
    });
    expect(res.body.data.interests).toHaveLength(2);
  });

  it('validates body length, tag count and link scheme', async () => {
    const user = await createUser();
    const a = authed(user.token);
    expect((await a.post('/posts').send(body({ body: '' }))).status).toBe(400);
    expect((await a.post('/posts').send(body({ body: 'x'.repeat(2001) }))).status).toBe(400);
    expect((await a.post('/posts').send(body({ interest_ids: [] }))).status).toBe(400);
    expect((await a.post('/posts').send(body({ interest_ids: tags.slice(0, 6) }))).status).toBe(400);
    expect((await a.post('/posts').send(body({ interest_ids: [999999] }))).status).toBe(400);
    for (const bad of ['http://example.com/reel', 'javascript:alert(1)', 'https://localhost/x', 'https://127.0.0.1/x', 'https://user:pw@example.com/x']) {
      expect((await a.post('/posts').send(body({ link_url: bad }))).status, bad).toBe(400);
    }
    const ok = await a.post('/posts').send(body({ link_url: 'https://vimeo.com/12345' }));
    expect(ok.status).toBe(201);
    expect(ok.body.data.kind).toBe('link');
  });

  it('accepts up to 4 images through storage and rejects a fifth or a fake image', async () => {
    const user = await createUser();
    const send = (n: number, data: Buffer = PNG) => {
      let r = request(app).post(`${API}/posts`).set('Authorization', `Bearer ${user.token}`).field('body', 'Stills from the recce').field('interest_ids', `${tags[0]},${tags[2]}`);
      for (let i = 0; i < n; i++) r = r.attach('images', data, { filename: `s${i}.png`, contentType: 'image/png' });
      return r;
    };
    const ok = await send(4);
    expect(ok.status).toBe(201);
    expect(ok.body.data.kind).toBe('image');
    expect(ok.body.data.media).toHaveLength(4);
    expect(ok.body.data.media[0].url).toMatch(/^https?:\/\//);
    expect((await send(5)).status).toBe(400);
    const fake = await send(1, Buffer.from('this is not an image'));
    expect(fake.status).toBe(400);
    expect(fake.body.error.code).toBe('INVALID_FILE_TYPE');
  });

  it('only the author can delete; a removed post is gone for everyone', async () => {
    const author = await createUser();
    const other = await createUser();
    const post = (await authed(author.token).post('/posts').send(body())).body.data;
    expect((await authed(other.token).delete(`/posts/${post.id}`)).status).toBe(403);
    expect((await authed(author.token).delete(`/posts/${post.id}`)).status).toBe(200);
    expect((await authed(other.token).get(`/posts/${post.id}`)).status).toBe(404);
    expect((await authed(other.token).post(`/posts/${post.id}/react`)).status).toBe(404);
  });

  it('reactions are idempotent, per user, and never write to raves_log', async () => {
    const author = await createUser({ raves: 0 });
    const fan = await createUser();
    const post = (await authed(author.token).post('/posts').send(body())).body.data;
    const first = await authed(fan.token).post(`/posts/${post.id}/react`);
    expect(first.body.data).toEqual({ reacted: true, reaction_count: 1 });
    expect((await authed(fan.token).post(`/posts/${post.id}/react`)).body.data.reaction_count).toBe(1);
    expect((await authed(fan.token).get(`/posts/${post.id}`)).body.data.reacted).toBe(true);
    expect((await authed(author.token).get(`/posts/${post.id}`)).body.data.reacted).toBe(false);
    expect((await query(`SELECT 1 FROM raves_log`)).rows).toHaveLength(0);
    expect((await query(`SELECT total_raves FROM users WHERE id = $1`, [author.id])).rows[0].total_raves).toBe(0);
    const undone = await authed(fan.token).delete(`/posts/${post.id}/react`);
    expect(undone.body.data).toEqual({ reacted: false, reaction_count: 0 });
  });

  it('report creates one content_reports row per reporter and rejects missing targets', async () => {
    const author = await createUser();
    const reporter = await createUser();
    const post = (await authed(author.token).post('/posts').send(body())).body.data;
    expect((await authed(reporter.token).post(`/posts/${post.id}/report`).send({})).status).toBe(400);
    expect((await authed(reporter.token).post(`/posts/${post.id}/report`).send({ reason: 'Spam link' })).status).toBe(201);
    expect((await authed(reporter.token).post(`/posts/${post.id}/report`).send({ reason: 'Spam link' })).status).toBe(201);
    const rows = await query(`SELECT target_type, status FROM content_reports WHERE target_id = $1`, [post.id]);
    expect(rows.rows).toEqual([{ target_type: 'post', status: 'open' }]);
    expect((await authed(reporter.token).post(`/posts/${randomUUID()}/report`).send({ reason: 'Spam link' })).status).toBe(404);
  });

  it('comments: unverified 403, verified 201, listed for anyone logged in', async () => {
    const author = await createUser();
    const unverified = await createUser();
    const verified = await createUser({ name: 'Verified Voice' });
    await verifyUser(verified.id);
    const post = (await authed(author.token).post('/posts').send(body())).body.data;

    const denied = await authed(unverified.token).post(`/posts/${post.id}/comments`).send({ body: 'Love the grade.' });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('IDENTITY_VERIFICATION_REQUIRED');

    const ok = await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'Love the grade.' });
    expect(ok.status).toBe(201);
    expect(ok.body.data).toMatchObject({ author_name: 'Verified Voice', author_verified: true, body: 'Love the grade.' });

    const list = await authed(unverified.token).get(`/posts/${post.id}/comments`);
    expect(list.status).toBe(200);
    expect(list.body.data.data).toHaveLength(1);
    expect(list.body.data.pagination.total).toBe(1);
    expect((await authed(author.token).get(`/posts/${post.id}`)).body.data.comment_count).toBe(1);

    expect((await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: '' })).status).toBe(400);
    expect((await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'x'.repeat(1001) })).status).toBe(400);
  });

  it('a comment notifies the post author with POST_COMMENT_RECEIVED, not the job-comment type', async () => {
    const author = await createUser();
    const verified = await createUser();
    await verifyUser(verified.id);
    const post = (await authed(author.token).post('/posts').send(body())).body.data;
    await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'Where was this shot?' });
    await eventually(async () => (await query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'POST_COMMENT_RECEIVED'`, [author.id])).rows.length === 1);
    expect((await query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'comment_on_job'`, [author.id])).rows).toHaveLength(0);
  });

  it('comment moderation: author-delete, post-author delete, report; strangers cannot delete', async () => {
    const author = await createUser();
    const verified = await createUser();
    const stranger = await createUser();
    await verifyUser(verified.id);
    const post = (await authed(author.token).post('/posts').send(body())).body.data;
    const c1 = (await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'first' })).body.data;
    const c2 = (await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'second' })).body.data;

    expect((await authed(stranger.token).delete(`/posts/${post.id}/comments/${c1.id}`)).status).toBe(403);
    expect((await authed(verified.token).delete(`/posts/${post.id}/comments/${c1.id}`)).status).toBe(200);
    expect((await authed(author.token).delete(`/posts/${post.id}/comments/${c2.id}`)).status).toBe(200);
    expect((await authed(stranger.token).get(`/posts/${post.id}/comments`)).body.data.data).toHaveLength(0);

    const c3 = (await authed(verified.token).post(`/posts/${post.id}/comments`).send({ body: 'third' })).body.data;
    expect((await authed(stranger.token).post(`/posts/${post.id}/comments/${c3.id}/report`).send({ reason: 'Abusive' })).status).toBe(201);
    const row = await query(`SELECT target_type FROM content_reports WHERE target_id = $1`, [c3.id]);
    expect(row.rows).toEqual([{ target_type: 'post_comment' }]);
    // The id belongs to another post: not found rather than leaking across posts.
    const other = (await authed(author.token).post('/posts').send(body())).body.data;
    expect((await authed(author.token).delete(`/posts/${other.id}/comments/${c3.id}`)).status).toBe(404);
  });

  it('the daily post cap returns 429 DAILY_LIMIT_REACHED', async () => {
    const user = await createUser();
    const key = `daily:post_create:${user.id}:${new Date().toISOString().split('T')[0]}`;
    await redis.set(key, '30', 'EX', 3600);
    const capped = await authed(user.token).post('/posts').send(body());
    expect(capped.status).toBe(429);
    expect(capped.body.error.code).toBe('DAILY_LIMIT_REACHED');
  });
});
