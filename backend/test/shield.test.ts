import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { authed, closeAll, craftIds, createUser, crewCallBody, query, resetAll, tokenFor } from './helpers';

const job = (craftId: number) => ({
  title: 'Need a gaffer for a short film',
  description: 'Three shoot days in Mumbai, lighting for night interiors.',
  target_craft_id: craftId,
});

describe('Shield Check reads live data, not the JWT', () => {
  let craftId: number;

  beforeAll(async () => {
    await resetAll();
    [craftId] = await craftIds(1);
  });
  afterAll(closeAll);

  it('blocks at 4 Raves and allows the 5th with the same token', async () => {
    const poster = await createUser({ name: 'Newcomer' });
    const givers = await Promise.all([1, 2, 3, 4, 5].map((n) => createUser({ name: `Giver ${n}` })));

    for (const giver of givers.slice(0, 4)) {
      const rave = await authed(giver.token).post(`/raves/${poster.id}`).send({});
      expect(rave.status).toBe(201);
    }
    const blocked = await authed(poster.token).post('/jobs').send(job(craftId));
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('INSUFFICIENT_RAVES');

    const fifth = await authed(givers[4].token).post(`/raves/${poster.id}`).send({});
    expect(fifth.status).toBe(201);

    // poster.token was signed with totalRaves 0 and is unchanged
    const allowed = await authed(poster.token).post('/jobs').send(job(craftId));
    expect(allowed.status).toBe(201);
  });

  it('does not trust a JWT that claims Raves or a Pro tier the database does not have', async () => {
    const user = await createUser({ name: 'Forged claims' });
    const forged = tokenFor(user, { tier: 2, raves: 99 });

    const jobRes = await authed(forged).post('/jobs').send(job(craftId));
    expect(jobRes.status).toBe(403);
    const callRes = await authed(forged).post('/crew-calls').send(crewCallBody(craftId));
    expect(callRes.status).toBe(403);
    expect(callRes.body.error.code).toBe('INSUFFICIENT_RAVES');
  });

  it('lets Pro and Studio post with zero Raves', async () => {
    for (const tier of [1, 2]) {
      const user = await createUser({ name: `Tier ${tier}`, tier });
      expect((await authed(user.token).post('/jobs').send(job(craftId))).status).toBe(201);
      expect((await authed(user.token).post('/crew-calls').send(crewCallBody(craftId))).status).toBe(201);
    }
  });

  it('blocks a downgraded account even though its token still says Pro', async () => {
    const user = await createUser({ name: 'Downgraded', tier: 1 });
    expect((await authed(user.token).post('/jobs').send(job(craftId))).status).toBe(201);

    await query(`UPDATE users SET account_tier = 0 WHERE id = $1`, [user.id]);
    const after = await authed(user.token).post('/jobs').send(job(craftId));
    expect(after.status).toBe(403);
    expect(after.body.error.code).toBe('INSUFFICIENT_RAVES');
  });
});
