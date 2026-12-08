import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createHmac } from 'crypto';
import { API, app, authed, closeAll, createUser, query, resetAll } from './helpers';
import { StubIdentityProvider } from '../src/verification/stub';
import { getIdentityProvider } from '../src/verification';

const SECRET = 'test-webhook-secret-not-real';

function sign(body: string, secret = SECRET): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}

afterAll(closeAll);

describe('identity verification (stub provider)', () => {
  beforeAll(resetAll);

  it('requires a login', async () => {
    expect((await request(app).get(`${API}/verification/status`)).status).toBe(401);
    expect((await request(app).post(`${API}/verification/start`).send({ consent: true })).status).toBe(401);
  });

  it('reports "none" and the test-mode flag before anything starts', async () => {
    const user = await createUser();
    const res = await authed(user.token).get('/verification/status');
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'none', verified: false, is_stub: true });
    expect(res.body.data.purpose).toMatch(/do not keep your ID or face images/);
  });

  it('refuses to start without consent', async () => {
    const user = await createUser();
    expect((await authed(user.token).post('/verification/start').send({})).status).toBe(400);
    expect((await authed(user.token).post('/verification/start').send({ consent: false })).status).toBe(400);
    const rows = await query(`SELECT 1 FROM identity_verifications WHERE user_id = $1`, [user.id]);
    expect(rows.rows).toHaveLength(0);
  });

  it('start then stub complete marks the user verified, shown on /auth/me and the profile', async () => {
    const user = await createUser();
    const started = await authed(user.token).post('/verification/start').send({ consent: true });
    expect(started.status).toBe(201);
    expect(started.body.data).toMatchObject({ status: 'pending', is_stub: true, provider: 'stub' });
    const row = (await query(`SELECT consent_at, status FROM identity_verifications WHERE user_id = $1`, [user.id])).rows[0];
    expect(row.consent_at).not.toBeNull();

    const done = await authed(user.token).post('/verification/stub/complete').send({});
    expect(done.status).toBe(200);
    expect(done.body.data).toMatchObject({ status: 'verified', verified: true });

    const me = await authed(user.token).get('/auth/me');
    expect(me.body.data.verified).toBe(true);
    const profile = await request(app).get(`${API}/profiles/${user.id}`);
    expect(profile.body.data.verified).toBe(true);
    // Same token as before verification: the answer comes from the database, not the JWT.
    expect((await authed(user.token).post('/verification/start').send({ consent: true })).status).toBe(409);
  });

  it('a rejected stub result does not verify', async () => {
    const user = await createUser();
    await authed(user.token).post('/verification/start').send({ consent: true });
    const done = await authed(user.token).post('/verification/stub/complete').send({ outcome: 'rejected' });
    expect(done.body.data).toMatchObject({ status: 'rejected', verified: false });
    // A fresh attempt is allowed after a rejection.
    expect((await authed(user.token).post('/verification/start').send({ consent: true })).status).toBe(201);
  });

  it('stub complete needs a pending session', async () => {
    const user = await createUser();
    expect((await authed(user.token).post('/verification/stub/complete').send({})).status).toBe(409);
  });

  it('DELETE withdraws and removes every record', async () => {
    const user = await createUser();
    await authed(user.token).post('/verification/start').send({ consent: true });
    await authed(user.token).post('/verification/stub/complete').send({});
    const res = await authed(user.token).delete('/verification');
    expect(res.status).toBe(200);
    expect(res.body.data.deleted).toBe(1);
    expect((await authed(user.token).get('/verification/status')).body.data.status).toBe('none');
    expect((await authed(user.token).get('/auth/me')).body.data.verified).toBe(false);
  });

  it('stores no image or document fields in the table', async () => {
    const cols = await query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'identity_verifications' ORDER BY column_name`
    );
    expect(cols.rows.map((c: { column_name: string }) => c.column_name)).toEqual([
      'consent_at', 'created_at', 'id', 'meta', 'provider', 'provider_ref', 'reason_code', 'status', 'updated_at', 'user_id', 'verified_at',
    ]);
  });
});

describe('stub provider in production', () => {
  const saved = process.env.NODE_ENV;
  afterEach(() => { process.env.NODE_ENV = saved; });

  it('throws when constructed with NODE_ENV=production', () => {
    process.env.NODE_ENV = 'production';
    expect(() => new StubIdentityProvider()).toThrow(/NODE_ENV=production/);
  });

  it('the provider lookup refuses to fall back to the stub in production', () => {
    process.env.NODE_ENV = 'production';
    const savedProvider = process.env.IDENTITY_PROVIDER;
    delete process.env.IDENTITY_PROVIDER;
    expect(() => getIdentityProvider()).toThrow();
    process.env.IDENTITY_PROVIDER = 'stub';
    expect(() => getIdentityProvider()).toThrow();
    if (savedProvider === undefined) delete process.env.IDENTITY_PROVIDER; else process.env.IDENTITY_PROVIDER = savedProvider;
  });
});

describe('verification webhook (hyperverge adapter)', () => {
  const saved = { p: process.env.IDENTITY_PROVIDER, s: process.env.HYPERVERGE_WEBHOOK_SECRET, l: process.env.HYPERVERGE_WORKFLOW_LINK };
  beforeAll(async () => {
    await resetAll();
    process.env.IDENTITY_PROVIDER = 'hyperverge';
    process.env.HYPERVERGE_WEBHOOK_SECRET = SECRET;
    process.env.HYPERVERGE_WORKFLOW_LINK = 'https://example.invalid/hosted/workflow';
  });
  afterAll(async () => {
    for (const [k, v] of [['IDENTITY_PROVIDER', saved.p], ['HYPERVERGE_WEBHOOK_SECRET', saved.s], ['HYPERVERGE_WORKFLOW_LINK', saved.l]] as const) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  });

  async function pendingFor() {
    const user = await createUser();
    const started = await authed(user.token).post('/verification/start').send({ consent: true });
    expect(started.status).toBe(201);
    expect(started.body.data.is_stub).toBe(false);
    const url = new URL(started.body.data.url);
    const ref = url.searchParams.get('transactionId')!;
    expect(ref).toMatch(/^hv-/);
    return { user, ref };
  }

  function post(body: string, signature?: string) {
    const r = request(app).post(`${API}/verification/webhook/hyperverge`).set('Content-Type', 'application/json');
    return (signature ? r.set('x-hyperverge-signature', signature) : r).send(body);
  }

  it('stub completion route is hidden when the real provider is active', async () => {
    const user = await createUser();
    expect((await authed(user.token).post('/verification/stub/complete').send({})).status).toBe(404);
  });

  it('accepts a correctly signed approval and verifies the user', async () => {
    const { user, ref } = await pendingFor();
    const body = JSON.stringify({ transactionId: ref, status: 'auto_approved', country: 'in', docType: 'driving_licence', liveness: true, docNumber: 'SHOULD-NOT-BE-KEPT' });
    const res = await post(body, sign(body));
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({ received: true, updated: true });
    expect((await authed(user.token).get('/verification/status')).body.data.verified).toBe(true);
    const meta = (await query(`SELECT meta FROM identity_verifications WHERE user_id = $1`, [user.id])).rows[0].meta;
    expect(meta).toEqual({ country: 'IN', doc_type: 'driving_licence', liveness: true });
  });

  it('rejects a bad signature, a missing signature and a signature made with another secret', async () => {
    const { user, ref } = await pendingFor();
    const body = JSON.stringify({ transactionId: ref, status: 'auto_approved' });
    expect((await post(body, 'deadbeef')).status).toBe(401);
    expect((await post(body)).status).toBe(401);
    expect((await post(body, sign(body, 'other-secret'))).status).toBe(401);
    expect((await authed(user.token).get('/verification/status')).body.data.verified).toBe(false);
  });

  it('refuses everything when the secret is not configured (fail closed)', async () => {
    const { ref } = await pendingFor();
    const body = JSON.stringify({ transactionId: ref, status: 'auto_approved' });
    const keep = process.env.HYPERVERGE_WEBHOOK_SECRET;
    delete process.env.HYPERVERGE_WEBHOOK_SECRET;
    const res = await post(body, sign(body));
    process.env.HYPERVERGE_WEBHOOK_SECRET = keep;
    expect(res.status).toBe(503);
  });

  it('a decline marks rejected, and a replayed approval cannot change a finished row', async () => {
    const { user, ref } = await pendingFor();
    const decline = JSON.stringify({ transactionId: ref, status: 'auto_declined', reason: 'face_mismatch' });
    expect((await post(decline, sign(decline))).status).toBe(200);
    const status = (await authed(user.token).get('/verification/status')).body.data;
    expect(status).toMatchObject({ status: 'rejected', verified: false, reason_code: 'face_mismatch' });
    const approve = JSON.stringify({ transactionId: ref, status: 'auto_approved' });
    const replay = await post(approve, sign(approve));
    expect(replay.body.data.updated).toBe(false);
    expect((await authed(user.token).get('/verification/status')).body.data.verified).toBe(false);
  });

  it('an unknown or unparseable status never verifies', async () => {
    const { user, ref } = await pendingFor();
    const body = JSON.stringify({ transactionId: ref, status: 'needs_review' });
    const res = await post(body, sign(body));
    expect(res.body.data.updated).toBe(false);
    expect((await authed(user.token).get('/verification/status')).body.data.status).toBe('pending');
  });
});
