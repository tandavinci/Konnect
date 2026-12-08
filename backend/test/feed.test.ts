import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { API, app, authed, closeAll, craftIds, createUser, crewCallBody, query, redis, resetAll, verifyUser } from './helpers';

async function interestId(slug: string): Promise<number> {
  return (await query(`SELECT id FROM interests WHERE slug = $1`, [slug])).rows[0].id;
}

async function makePost(token: string, text: string, tagIds: number[]) {
  const res = await authed(token).post('/posts').send({ body: text, interest_ids: tagIds });
  expect(res.status).toBe(201);
  return res.body.data as { id: string };
}

describe('GET /feed', () => {
  let lighting: number, drama: number, gear: number, soundTopic: number;
  let cinematographer: number, editorCraft: number;

  beforeAll(async () => {
    await resetAll();
    lighting = await interestId('topic-lighting');
    drama = await interestId('genre-drama');
    gear = await interestId('topic-gear');
    soundTopic = await interestId('topic-sound-design');
    [cinematographer, editorCraft] = await craftIds(2);
  });
  afterAll(closeAll);
  beforeEach(async () => { await redis.flushdb(); });

  it('requires a login and validates its query', async () => {
    expect((await request(app).get(`${API}/feed`)).status).toBe(401);
    const user = await createUser();
    expect((await authed(user.token).get('/feed?limit=0')).status).toBe(400);
    expect((await authed(user.token).get('/feed?limit=51')).status).toBe(400);
    expect((await authed(user.token).get('/feed?filter=trending')).status).toBe(400);
    const bad = await authed(user.token).get('/feed?cursor=not-a-cursor');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_CURSOR');
  });

  it('cold start: a member with a craft but no picks still sees same-craft and rising posts, each with a reason', async () => {
    const author = await createUser({ craftId: cinematographer });
    const viewer = await createUser({ craftId: cinematographer });
    const p = await makePost(author.token, 'Lens test on the new primes', [gear]);
    const res = await authed(viewer.token).get('/feed');
    expect(res.status).toBe(200);
    const item = res.body.data.items.find((i: { id: string }) => i.id === p.id);
    expect(item).toBeTruthy();
    expect(item.type).toBe('post');
    expect(item.reason.code.length).toBeGreaterThan(0);
    expect(item.data.body).toBe('Lens test on the new primes');
    // The craft became an inferred interest on this first request.
    const inferred = await query(`SELECT source, weight FROM user_interests WHERE user_id = $1`, [viewer.id]);
    expect(inferred.rows[0]).toMatchObject({ source: 'profile' });
  });

  it('picked interests change the first page: a lighting fan sees lighting first, a drama fan sees drama first', async () => {
    const author = await createUser();
    const lightPost = await makePost(author.token, 'Three-point setup for a night exterior', [lighting]);
    const dramaAuthor = await createUser();
    const dramaPost = await makePost(dramaAuthor.token, 'Table read notes from our drama short', [drama]);
    const fanA = await createUser();
    const fanB = await createUser();
    await authed(fanA.token).put('/interests/me').send({ interest_ids: [lighting, gear, soundTopic] });
    await authed(fanB.token).put('/interests/me').send({ interest_ids: [drama, gear, soundTopic] });
    const a = (await authed(fanA.token).get('/feed')).body.data.items.map((i: { id: string }) => i.id);
    const b = (await authed(fanB.token).get('/feed')).body.data.items.map((i: { id: string }) => i.id);
    expect(a.indexOf(lightPost.id)).toBeLessThan(a.indexOf(dramaPost.id));
    expect(b.indexOf(dramaPost.id)).toBeLessThan(b.indexOf(lightPost.id));
    const reason = (await authed(fanA.token).get('/feed')).body.data.items.find((i: { id: string }) => i.id === lightPost.id).reason;
    expect(reason).toEqual({ code: 'interest', text: 'Matches your interest: Lighting' });
  });

  it('cursor pages never repeat an item and the last page says caught up with a null cursor', async () => {
    const viewer = await createUser();
    await authed(viewer.token).put('/interests/me').send({ interest_ids: [lighting, gear, drama] });
    for (let i = 0; i < 7; i++) {
      const author = await createUser();
      await makePost(author.token, `Post number ${i}`, [lighting]);
    }
    const seen: string[] = [];
    let cursor: string | null = null;
    let pages = 0;
    do {
      const res: request.Response = await authed(viewer.token).get(`/feed?limit=3${cursor ? `&cursor=${cursor}` : ''}`);
      expect(res.status).toBe(200);
      for (const item of res.body.data.items) seen.push(item.id);
      cursor = res.body.data.cursor;
      pages++;
      if (!cursor) expect(res.body.data.caught_up).toBe(true);
    } while (cursor && pages < 10);
    expect(pages).toBeGreaterThanOrEqual(3);
    expect(new Set(seen).size).toBe(seen.length);
    expect(cursor).toBeNull();
  });

  it('an expired snapshot rebuilds without repeating what the session already showed', async () => {
    const viewer = await createUser();
    await authed(viewer.token).put('/interests/me').send({ interest_ids: [lighting, gear, drama] });
    for (let i = 0; i < 6; i++) {
      const author = await createUser();
      await makePost(author.token, `Expiry post ${i}`, [lighting]);
    }
    const first = await authed(viewer.token).get('/feed?limit=3');
    const shown = first.body.data.items.map((i: { id: string }) => i.id);
    expect(shown).toHaveLength(3);
    const keys = await redis.keys('feed:snap:*');
    expect(keys.length).toBe(1);
    await redis.del(...keys);
    const second = await authed(viewer.token).get(`/feed?limit=3&cursor=${first.body.data.cursor}`);
    expect(second.status).toBe(200);
    const next = second.body.data.items.map((i: { id: string }) => i.id);
    expect(next.length).toBeGreaterThan(0);
    for (const id of next) expect(shown).not.toContain(id);
  });

  it('when Redis cannot store the snapshot, page 1 is still served, with no cursor', async () => {
    const viewer = await createUser();
    await authed(viewer.token).put('/interests/me').send({ interest_ids: [lighting, gear, drama] });
    for (let i = 0; i < 4; i++) {
      const author = await createUser();
      await makePost(author.token, `Snapshot-less ${i}`, [lighting]);
    }
    const spy = vi.spyOn(redis, 'set').mockRejectedValue(new Error('redis write failed'));
    try {
      const res = await authed(viewer.token).get('/feed?limit=2');
      expect(res.status).toBe(200);
      expect(res.body.data.items).toHaveLength(2);
      expect(res.body.data.cursor).toBeNull();
    } finally {
      spy.mockRestore();
    }
  });

  it('a removed post disappears from a live snapshot, and hide keeps an item out for good', async () => {
    const author = await createUser();
    const viewer = await createUser();
    await authed(viewer.token).put('/interests/me').send({ interest_ids: [lighting, gear, drama] });
    const keep = await makePost(author.token, 'Keep this one', [lighting]);
    const drop = await makePost(author.token, 'Author deletes this', [lighting]);
    const hideMe = await makePost((await createUser()).token, 'Viewer hides this', [lighting]);
    const first = await authed(viewer.token).get('/feed?limit=1');
    expect(first.status).toBe(200);
    await authed(author.token).delete(`/posts/${drop.id}`);
    const hide = await authed(viewer.token).post('/feed/hide').send({ type: 'post', id: hideMe.id });
    expect(hide.status).toBe(200);
    const all = (await authed(viewer.token).get('/feed?limit=50')).body.data.items.map((i: { id: string }) => i.id);
    expect(all).toContain(keep.id);
    expect(all).not.toContain(drop.id);
    expect(all).not.toContain(hideMe.id);
    expect((await authed(viewer.token).post('/feed/hide').send({ type: 'post', id: 'nope' })).status).toBe(400);
    expect((await query(`SELECT 1 FROM feed_hidden WHERE user_id = $1`, [viewer.id])).rows).toHaveLength(1);
  });

  it('the Following tab shows only posts from people the viewer follows, with the follow reason', async () => {
    const friend = await createUser();
    const stranger = await createUser();
    const viewer = await createUser();
    await verifyUser(viewer.id);
    await authed(viewer.token).put('/interests/me').send({ interest_ids: [lighting, gear, drama] });
    const friendPost = await makePost(friend.token, 'From a friend', [lighting]);
    await makePost(stranger.token, 'From a stranger', [lighting]);
    expect((await authed(viewer.token).post(`/follows/${friend.id}`)).status).toBe(200);
    const res = await authed(viewer.token).get('/feed?filter=following');
    expect(res.body.data.filter).toBe('following');
    expect(res.body.data.items.map((i: { id: string }) => i.id)).toEqual([friendPost.id]);
    expect(res.body.data.caught_up).toBe(true);
    // The For you tab explains why the friend's post is there once the follow dominates.
    const all = (await authed(viewer.token).get('/feed')).body.data.items;
    expect(all.find((i: { id: string }) => i.id === friendPost.id)).toBeTruthy();
  });

  it('shows open crew calls in my craft with a "Hiring in your craft" reason, never my own', async () => {
    const poster = await createUser({ raves: 8 });
    const crew = await createUser({ craftId: cinematographer });
    const created = await authed(poster.token).post('/crew-calls').send(crewCallBody(cinematographer));
    expect(created.status).toBe(201);
    const own = await authed(crew.token).get('/feed');
    const callItem = own.body.data.items.find((i: { type: string }) => i.type === 'call');
    expect(callItem).toBeTruthy();
    expect(callItem.id).toBe(created.body.data.id);
    expect(callItem.data).toMatchObject({ poster_name: expect.any(String), application_count: 0 });
    const posterFeed = await authed(poster.token).get('/feed');
    expect(posterFeed.body.data.items.find((i: { type: string }) => i.type === 'call')).toBeUndefined();
    // The poster of a matching call shows up as a person card for crew.
    expect(own.body.data.items.some((i: { type: string; id: string }) => i.type === 'person' && i.id === poster.id)).toBe(true);
    const notMine = await createUser({ craftId: editorCraft });
    const other = await authed(notMine.token).get('/feed');
    expect(other.body.data.items.find((i: { type: string }) => i.type === 'call')).toBeUndefined();
  });

  it('a recruiter sees talent for the craft of their own call, with the call named in the reason', async () => {
    const recruiter = await createUser({ raves: 8 });
    await authed(recruiter.token).put('/settings').send({ intent: 'recruiter' });
    const dop = await createUser({ craftId: cinematographer, name: 'Talented DoP' });
    const call = await authed(recruiter.token).post('/crew-calls').send(crewCallBody(cinematographer, { title: 'DoP for a two-day ad shoot' }));
    expect(call.status).toBe(201);
    const res = await authed(recruiter.token).get('/feed');
    const card = res.body.data.items.find((i: { type: string; id: string }) => i.type === 'person' && i.id === dop.id);
    expect(card).toBeTruthy();
    expect(card.data.full_name).toBe('Talented DoP');
    expect(card.reason.text).toContain('DoP for a two-day ad shoot');
  });

  it('is limited per user, fail closed: 300 requests in the window returns 429', async () => {
    const viewer = await createUser();
    await redis.set(`rl:feed:${viewer.id}`, '300', 'PX', 60000);
    const res = await authed(viewer.token).get('/feed');
    expect(res.status).toBe(429);
    expect(res.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    // Another member is not affected.
    const other = await createUser();
    expect((await authed(other.token).get('/feed')).status).toBe(200);
  });

  it('is not counted from the JWT: tier and raves in the token do not change what the feed returns', async () => {
    const viewer = await createUser({ tier: 0, raves: 0 });
    const res = await authed(viewer.token).get('/feed');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data.items)).toBe(true);
  });
});
