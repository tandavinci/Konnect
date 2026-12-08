import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { API, app, authed, closeAll, craftIds, createUser, crewCallBody, redis, resetAll } from './helpers';

describe('rate limits', () => {
  let craftId: number;

  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
  });
  afterAll(closeAll);

  it('limits sign-in attempts per IP to 10 per window', async () => {
    const attempt = () => request(app).post(`${API}/auth/login`).send({ email: 'nobody@test.local', password: 'whatever-1' });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(401);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(blocked.headers['x-ratelimit-limit']).toBe('10');
    expect(blocked.headers['x-ratelimit-remaining']).toBe('0');
  });

  it('caps free users with 5+ Raves at 10 crew calls a day, Pro unlimited', async () => {
    const free = await createUser({ name: 'Free with Raves', raves: 5 });
    for (let i = 0; i < 10; i++) {
      expect((await authed(free.token).post('/crew-calls').send(crewCallBody(craftId))).status).toBe(201);
    }
    const over = await authed(free.token).post('/crew-calls').send(crewCallBody(craftId));
    expect(over.status).toBe(429);
    expect(over.body.error.code).toBe('DAILY_LIMIT_REACHED');

    const pro = await createUser({ name: 'Pro', tier: 1 });
    for (let i = 0; i < 11; i++) {
      expect((await authed(pro.token).post('/crew-calls').send(crewCallBody(craftId))).status).toBe(201);
    }
  });

  it('answers 503, not a silent pass, when Redis is down', async () => {
    const user = await createUser({ name: 'Poster', tier: 1 });
    redis.disconnect(); // stops reconnecting, like a stopped Redis container
    const start = Date.now();
    while (redis.status !== 'end' && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 50));

    const jobs = await request(app).get(`${API}/jobs`);
    expect(jobs.status).toBe(503);
    expect(jobs.body.error.code).toBe('RATE_LIMIT_UNAVAILABLE');

    const post = await authed(user.token).post('/crew-calls').send(crewCallBody(craftId));
    expect(post.status).toBe(503);

    const health = await request(app).get('/health');
    expect(health.status).toBe(503);
    expect(health.body.redis).toBe('down');
  });
});
