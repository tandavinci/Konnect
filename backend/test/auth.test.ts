import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawnSync } from 'child_process';
import os from 'os';
import path from 'path';
import request from 'supertest';
import { API, app, closeAll, query, resetAll } from './helpers';

const creds = { email: 'asha@test.local', password: 'correct-horse-9', full_name: 'Asha Rao' };

describe('auth', () => {
  beforeAll(resetAll);
  afterAll(closeAll);

  let access: string;
  let refresh: string;

  it('registers and returns a token pair', async () => {
    const res = await request(app).post(`${API}/auth/register`).send(creds);
    expect(res.status).toBe(201);
    expect(res.body.data.user.email).toBe(creds.email);
    expect(res.body.data.user.password_hash).toBeUndefined();
    expect(res.body.data.access_token).toBeTruthy();
    expect(res.body.data.refresh_token).toBeTruthy();
  });

  it('rejects a duplicate email', async () => {
    const res = await request(app).post(`${API}/auth/register`).send(creds);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_EXISTS');
  });

  it('logs in, and refuses a wrong password', async () => {
    const bad = await request(app).post(`${API}/auth/login`).send({ email: creds.email, password: 'nope-nope-1' });
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('INVALID_CREDENTIALS');

    const ok = await request(app).post(`${API}/auth/login`).send({ email: creds.email, password: creds.password });
    expect(ok.status).toBe(200);
    access = ok.body.data.access_token;
    refresh = ok.body.data.refresh_token;

    const me = await request(app).get(`${API}/auth/me`).set('Authorization', `Bearer ${access}`);
    expect(me.status).toBe(200);
    expect(me.body.data.email).toBe(creds.email);
  });

  it('rejects requests without a valid token', async () => {
    expect((await request(app).get(`${API}/auth/me`)).status).toBe(401);
    const res = await request(app).get(`${API}/auth/me`).set('Authorization', 'Bearer not.a.token');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('rotates refresh tokens, and a replayed token revokes the whole family', async () => {
    const first = await request(app).post(`${API}/auth/refresh`).send({ refresh_token: refresh });
    expect(first.status).toBe(200);
    const next = first.body.data.refresh_token;
    expect(next).toBeTruthy();
    expect(next).not.toBe(refresh);

    const replay = await request(app).post(`${API}/auth/refresh`).send({ refresh_token: refresh });
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // The newer token from the same family is dead too
    const newer = await request(app).post(`${API}/auth/refresh`).send({ refresh_token: next });
    expect(newer.status).toBe(401);

    const rows = await query(`SELECT revoked_at, used_at FROM refresh_tokens WHERE family_id IN (SELECT family_id FROM refresh_tokens WHERE used_at IS NOT NULL)`);
    expect(rows.rows.every((r: any) => r.revoked_at || r.used_at)).toBe(true);
  });

  it('fails closed at startup when JWT_SECRET is missing', () => {
    const backend = path.resolve(__dirname, '..');
    const env: NodeJS.ProcessEnv = {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL,
      REDIS_URL: process.env.REDIS_URL,
      CORS_ORIGIN: 'http://localhost:3000',
      TS_NODE_PROJECT: path.join(backend, 'tsconfig.json'),
    };
    const result = spawnSync(
      process.execPath,
      ['-r', require.resolve('ts-node/register/transpile-only'), '-e', `require(${JSON.stringify(path.join(backend, 'src/config'))})`],
      { cwd: os.tmpdir(), env, encoding: 'utf-8' }
    );
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain('Missing required environment variable: JWT_SECRET');
  });
});
