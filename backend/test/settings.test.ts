import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { API, app, authed, closeAll, createUser, query, resetAll } from './helpers';

describe('settings', () => {
  beforeAll(resetAll);
  afterAll(closeAll);

  it('requires a login', async () => {
    expect((await request(app).get(`${API}/settings`)).status).toBe(401);
    expect((await request(app).put(`${API}/settings`).send({ theme: 'dark' })).status).toBe(401);
  });

  it('returns defaults for a user that has no row yet', async () => {
    const user = await createUser({ name: 'Fresh Face' });
    const res = await authed(user.token).get('/settings');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      intent: 'both',
      theme: 'system',
      interests_completed_at: null,
      interests_skipped_at: null,
      tracking_consent: false,
      tracking_consent_at: null,
    });
  });

  it('creates the row at registration and returns it from /auth/me', async () => {
    const reg = await request(app)
      .post(`${API}/auth/register`)
      .send({ email: 'settings.reg@example.com', password: 'demo123456', full_name: 'Reg Person' });
    expect(reg.status).toBe(201);
    const rows = await query(`SELECT intent, theme FROM user_settings WHERE user_id = $1`, [reg.body.data.user.id]);
    expect(rows.rows).toEqual([{ intent: 'both', theme: 'system' }]);
    const me = await authed(reg.body.data.access_token).get('/auth/me');
    expect(me.body.data.settings.theme).toBe('system');
  });

  it('updates only the fields sent and stamps consent when it changes', async () => {
    const user = await createUser({ name: 'Picky' });
    const first = await authed(user.token).put('/settings').send({ theme: 'dark', intent: 'recruiter' });
    expect(first.status).toBe(200);
    expect(first.body.data).toMatchObject({ theme: 'dark', intent: 'recruiter', tracking_consent: false, tracking_consent_at: null });

    const second = await authed(user.token).put('/settings').send({ tracking_consent: true });
    expect(second.body.data.theme).toBe('dark');
    expect(second.body.data.tracking_consent).toBe(true);
    const stamp = second.body.data.tracking_consent_at;
    expect(stamp).not.toBeNull();

    const again = await authed(user.token).put('/settings').send({ tracking_consent: true });
    expect(again.body.data.tracking_consent_at).toBe(stamp);
  });

  it('rejects unknown values, unknown keys and empty bodies', async () => {
    const user = await createUser({ name: 'Careless' });
    for (const body of [{ theme: 'neon' }, { intent: 'boss' }, { tracking_consent: 'yes' }, { role: 'admin' }, {}]) {
      const res = await authed(user.token).put('/settings').send(body);
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
  });

  it('reads the live database row, not the token', async () => {
    const user = await createUser({ name: 'Live Read' });
    await authed(user.token).get('/settings');
    await query(`UPDATE user_settings SET theme = 'light' WHERE user_id = $1`, [user.id]);
    const res = await authed(user.token).get('/settings');
    expect(res.body.data.theme).toBe('light');
  });
});
