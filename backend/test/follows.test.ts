import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { API, app, authed, closeAll, createUser, eventually, query, resetAll, tokenFor, verifyUser } from './helpers';

describe('follows', () => {
  beforeAll(resetAll);
  afterAll(closeAll);

  it('requires a login', async () => {
    expect((await request(app).post(`${API}/follows/${randomUUID()}`)).status).toBe(401);
  });

  it('blocks an unverified user with IDENTITY_VERIFICATION_REQUIRED', async () => {
    const a = await createUser();
    const b = await createUser();
    const res = await authed(a.token).post(`/follows/${b.id}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('IDENTITY_VERIFICATION_REQUIRED');
    expect((await query(`SELECT 1 FROM follows`)).rows).toHaveLength(0);
  });

  it('lets a verified user follow, counts it, and is idempotent', async () => {
    const a = await createUser();
    const b = await createUser();
    await verifyUser(a.id);
    const first = await authed(a.token).post(`/follows/${b.id}`);
    expect(first.status).toBe(200);
    expect(first.body.data).toEqual({ following: true, follower_count: 1, following_count: 0 });
    const again = await authed(a.token).post(`/follows/${b.id}`);
    expect(again.body.data.follower_count).toBe(1);
    expect((await query(`SELECT 1 FROM follows`)).rows.length).toBeGreaterThanOrEqual(1);

    const profile = await request(app).get(`${API}/profiles/${b.id}`);
    expect(profile.body.data.follower_count).toBe(1);
    expect(profile.body.data.following_count).toBe(0);
    const mine = await authed(a.token).get(`/follows/${b.id}`);
    expect(mine.body.data.following).toBe(true);
  });

  it('sends one NEW_FOLLOWER notification, not a second on repeat', async () => {
    const a = await createUser();
    const b = await createUser();
    await verifyUser(a.id);
    await authed(a.token).post(`/follows/${b.id}`);
    await authed(a.token).post(`/follows/${b.id}`);
    await eventually(async () => (await query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'NEW_FOLLOWER'`, [b.id])).rows.length === 1);
    await new Promise((r) => setTimeout(r, 300));
    expect((await query(`SELECT 1 FROM notifications WHERE user_id = $1 AND type = 'NEW_FOLLOWER'`, [b.id])).rows).toHaveLength(1);
  });

  it('rejects a self-follow with 400', async () => {
    const a = await createUser();
    await verifyUser(a.id);
    const res = await authed(a.token).post(`/follows/${a.id}`);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('CANNOT_FOLLOW_SELF');
  });

  it('404 for an unknown person and 400 for a malformed id', async () => {
    const a = await createUser();
    await verifyUser(a.id);
    expect((await authed(a.token).post(`/follows/${randomUUID()}`)).status).toBe(404);
    expect((await authed(a.token).post(`/follows/not-a-uuid`)).status).toBe(400);
  });

  it('ignores a JWT that claims anything: verification comes from the database', async () => {
    const a = await createUser({ tier: 2, raves: 99 });
    const b = await createUser();
    // Studio tier and 99 raves in the token do not make the user verified.
    expect((await authed(a.token).post(`/follows/${b.id}`)).status).toBe(403);
    // A token minted before verification keeps working after it, and one for a verified-then-withdrawn user stops.
    await verifyUser(a.id);
    expect((await authed(a.token).post(`/follows/${b.id}`)).status).toBe(200);
    await query(`DELETE FROM identity_verifications WHERE user_id = $1`, [a.id]);
    const sameToken = tokenFor({ id: a.id, email: a.email }, { tier: 2, raves: 99 });
    expect((await authed(sameToken).post(`/follows/${randomUUID()}`)).status).toBe(403);
  });

  it('unfollow works for anyone and is idempotent', async () => {
    const a = await createUser();
    const b = await createUser();
    await verifyUser(a.id);
    await authed(a.token).post(`/follows/${b.id}`);
    const res = await authed(a.token).delete(`/follows/${b.id}`);
    expect(res.body.data).toMatchObject({ following: false, follower_count: 0 });
    expect((await authed(a.token).delete(`/follows/${b.id}`)).status).toBe(200);
  });
});
