import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomBytes } from 'crypto';
import request from 'supertest';
import { API, app, authed, closeAll, createUser, query, redis, resetAll, TestUser } from './helpers';
import { decryptToken, encryptToken } from '../src/utils/tokenCrypto';

/**
 * Google is replaced by a mocked fetch in this file. These tests prove our request building,
 * token storage and error handling. They do NOT verify the real Google integration.
 */
describe('calendar (mocked Google HTTP)', () => {
  const realFetch = globalThis.fetch;
  const saved: Record<string, string | undefined> = {};
  let calls: Array<{ url: string; method: string; body: string; auth?: string }> = [];
  let owner: TestUser;
  let member: TestUser;
  let teamId: string;

  const env = {
    GOOGLE_OAUTH_CLIENT_ID: 'client-id.apps.test',
    GOOGLE_OAUTH_CLIENT_SECRET: 'client-secret',
    GOOGLE_OAUTH_REDIRECT_URI: 'http://localhost:4000/api/v1/calendar/google/callback',
    CALENDAR_TOKEN_ENC_KEY: randomBytes(32).toString('base64'),
  };

  function mockGoogle(handler: (url: string, init: RequestInit) => Response | undefined) {
    globalThis.fetch = (async (input: any, init: RequestInit = {}) => {
      const url = String(input);
      if (!/google|googleapis/.test(url)) return realFetch(input, init);
      calls.push({ url, method: init.method || 'GET', body: String(init.body || ''), auth: (init.headers as any)?.Authorization });
      return handler(url, init) || new Response('{}', { status: 200 });
    }) as typeof fetch;
  }
  const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

  beforeAll(async () => {
    for (const k of Object.keys(env)) saved[k] = process.env[k];
    await resetAll();
    owner = await createUser({ name: 'Maya Owner', tier: 1 });
    member = await createUser({ name: 'Ravi Member' });
    teamId = (await authed(owner.token).post('/teams').send({ name: 'Monsoon unit' })).body.data.id;
    await authed(owner.token).post(`/teams/${teamId}/members`).send({ user_id: member.id, role: 'DoP' });
  });
  afterEach(() => { globalThis.fetch = realFetch; calls = []; });
  afterAll(async () => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await closeAll();
  });

  describe('token encryption', () => {
    it('round-trips with AES-256-GCM and a fresh IV each time', () => {
      process.env.CALENDAR_TOKEN_ENC_KEY = env.CALENDAR_TOKEN_ENC_KEY;
      const a = encryptToken('1//refresh-token');
      const b = encryptToken('1//refresh-token');
      expect(a.ciphertext).not.toContain('refresh');
      expect(a.iv).not.toBe(b.iv);
      expect(decryptToken(a)).toBe('1//refresh-token');
    });
    it('rejects a tampered tag or a different key', () => {
      process.env.CALENDAR_TOKEN_ENC_KEY = env.CALENDAR_TOKEN_ENC_KEY;
      const a = encryptToken('secret');
      expect(() => decryptToken({ ...a, tag: Buffer.alloc(16).toString('base64') })).toThrow();
      process.env.CALENDAR_TOKEN_ENC_KEY = randomBytes(32).toString('base64');
      expect(() => decryptToken(a)).toThrow();
    });
    it('fails closed (503) with no key or a short key', async () => {
      delete process.env.CALENDAR_TOKEN_ENC_KEY;
      expect(() => encryptToken('x')).toThrowError(/not set up/);
      process.env.CALENDAR_TOKEN_ENC_KEY = Buffer.alloc(16).toString('base64');
      expect(() => encryptToken('x')).toThrowError(/not set up/);
    });
  });

  describe('connect flow', () => {
    it('answers 503 on connect when Google is not configured, and status says so', async () => {
      for (const k of Object.keys(env)) delete process.env[k];
      const status = await authed(member.token).get('/calendar/status');
      expect(status.body.data).toMatchObject({ configured: false, connected: false });
      const res = await authed(member.token).post('/calendar/google/connect').send({});
      expect(res.status).toBe(503);
      expect(res.body.error.code).toBe('CALENDAR_NOT_CONFIGURED');
    });

    it('builds an authorization URL with PKCE and a state bound to the user, then stores only an encrypted refresh token', async () => {
      Object.assign(process.env, env);
      const res = await authed(member.token).post('/calendar/google/connect').send({ return_to: 'app' });
      expect(res.status).toBe(200);
      const url = new URL(res.body.data.url);
      expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
      expect(url.searchParams.get('code_challenge_method')).toBe('S256');
      expect(url.searchParams.get('access_type')).toBe('offline');
      expect(url.searchParams.get('scope')).toContain('https://www.googleapis.com/auth/calendar.events');
      const state = url.searchParams.get('state')!;
      expect(await redis.ttl(`cal:state:${state}`)).toBeGreaterThan(0);

      const idToken = `x.${Buffer.from(JSON.stringify({ email: 'ravi@example.test' })).toString('base64url')}.y`;
      mockGoogle((u) => u.includes('oauth2.googleapis.com/token')
        ? json({ refresh_token: '1//REFRESH', scope: 'https://www.googleapis.com/auth/calendar.events openid email', id_token: idToken })
        : undefined);
      const cb = await request(app).get(`${API}/calendar/google/callback?code=abc&state=${state}`);
      expect(cb.status).toBe(200);
      expect(cb.text).toContain('connected');
      const token = calls.find((c) => c.url.includes('/token'))!;
      expect(token.body).toContain('code_verifier=');
      const row = (await query(`SELECT * FROM calendar_connections WHERE user_id = $1`, [member.id])).rows[0];
      expect(row.google_email).toBe('ravi@example.test');
      expect(JSON.stringify(row)).not.toContain('1//REFRESH');
      expect(decryptToken({ ciphertext: row.refresh_token_enc, iv: row.token_iv, tag: row.token_tag })).toBe('1//REFRESH');
      // state is single-use
      expect((await request(app).get(`${API}/calendar/google/callback?code=abc&state=${state}`)).status).toBe(400);
      const status = await authed(member.token).get('/calendar/status');
      expect(status.body.data).toMatchObject({ configured: true, connected: true, google_email: 'ravi@example.test' });
    });

    it('does not connect when Google withholds the calendar scope', async () => {
      const res = await authed(owner.token).post('/calendar/google/connect').send({});
      const state = new URL(res.body.data.url).searchParams.get('state')!;
      mockGoogle(() => json({ refresh_token: 'r', scope: 'openid email' }));
      await request(app).get(`${API}/calendar/google/callback?code=abc&state=${state}`);
      expect((await query(`SELECT 1 FROM calendar_connections WHERE user_id = $1`, [owner.id])).rows).toHaveLength(0);
    });
  });

  describe('syncing a call to each connected member', () => {
    let callId: string;
    const startsAt = new Date(Date.now() + 86_400_000).toISOString();

    const googleHandler = (u: string, init: RequestInit) => {
      if (u.includes('/token')) return json({ access_token: 'ya29.access' });
      if (u.includes('/events') && (init.method || 'GET') === 'GET') return json({ items: [] });
      if (u.includes('/events') && init.method === 'POST') return json({ id: 'evt-1' });
      if (u.includes('/events') && init.method === 'PUT') return json({ id: 'evt-1' });
      return undefined;
    };

    it('writes the event to the primary calendar of connected members only', async () => {
      mockGoogle(googleHandler);
      const res = await authed(owner.token).post(`/make/teams/${teamId}/calls`).send({ title: 'Recce call', starts_at: startsAt, duration_min: 45, join_url: 'https://meet.google.com/abc-defg-hij' });
      expect(res.status).toBe(201);
      callId = res.body.data.id;
      await vi.waitFor(async () => {
        const r = await query(`SELECT * FROM make_call_calendar_events WHERE call_id = $1`, [callId]);
        expect(r.rows).toHaveLength(1);
        expect(r.rows[0]).toMatchObject({ user_id: member.id, status: 'synced', google_event_id: 'evt-1' });
      });
      const post = calls.find((c) => c.method === 'POST' && c.url.includes('/calendars/primary/events'))!;
      expect(post.auth).toBe('Bearer ya29.access');
      const body = JSON.parse(post.body);
      expect(body.summary).toBe('Recce call');
      expect(body.extendedProperties.private.konnectCallId).toBe(callId);
      expect(body.attendees).toBeUndefined();
      const lookup = calls.find((c) => c.method === 'GET' && c.url.includes('privateExtendedProperty'));
      expect(lookup).toBeTruthy();
    });

    it('updates the same event on a change and deletes it on cancel', async () => {
      mockGoogle(googleHandler);
      await authed(owner.token).patch(`/make/teams/${teamId}/calls/${callId}`).send({ duration_min: 60 });
      await vi.waitFor(() => expect(calls.some((c) => c.method === 'PUT' && c.url.endsWith('/events/evt-1'))).toBe(true));
      calls = [];
      mockGoogle((u, init) => (init.method === 'DELETE' ? new Response(null, { status: 204 }) : googleHandler(u, init)));
      await authed(owner.token).delete(`/make/teams/${teamId}/calls/${callId}`);
      await vi.waitFor(async () => {
        const r = await query(`SELECT status FROM make_call_calendar_events WHERE call_id = $1`, [callId]);
        expect(r.rows[0].status).toBe('deleted');
      });
      expect(calls.some((c) => c.method === 'DELETE' && c.url.endsWith('/events/evt-1'))).toBe(true);
    });

    it('records a Google failure for that member without failing the request', async () => {
      mockGoogle((u) => (u.includes('/token') ? json({ error: 'invalid_grant' }, 400) : undefined));
      const res = await authed(owner.token).post(`/make/teams/${teamId}/calls`).send({ title: 'Second', starts_at: startsAt, duration_min: 30, join_url: 'https://zoom.us/j/1' });
      expect(res.status).toBe(201);
      await vi.waitFor(async () => {
        const r = await query(`SELECT status, last_error FROM make_call_calendar_events WHERE call_id = $1`, [res.body.data.id]);
        expect(r.rows[0].status).toBe('error');
        expect(r.rows[0].last_error).toContain('Reconnect');
      });
    });

    it('revokes at Google and deletes the stored token on disconnect', async () => {
      mockGoogle(() => undefined);
      const res = await authed(member.token).delete('/calendar/google');
      expect(res.status).toBe(200);
      expect(calls.some((c) => c.url.includes('/revoke') && c.body.includes('token=1%2F%2FREFRESH'))).toBe(true);
      expect((await query(`SELECT 1 FROM calendar_connections WHERE user_id = $1`, [member.id])).rows).toHaveLength(0);
      expect((await authed(member.token).get('/calendar/status')).body.data.connected).toBe(false);
    });
  });
});
