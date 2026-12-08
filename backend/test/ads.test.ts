import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'crypto';
import { AD_RULES, loadAdCandidates, pickAds, slotAds } from '../src/feed/ads';
import { SnapshotItem } from '../src/feed/snapshot';
import { viewer, I } from './fixtures/feed';
import { authed, closeAll, craftIds, createUser, query, redis, resetAll } from './helpers';

const organic = (n: number): SnapshotItem[] =>
  Array.from({ length: n }, (_, i) => ({ type: 'post' as const, id: `p${i}`, reason: { code: 'x', text: 'x' } }));
const adList = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `ad${i}`, score: 1 - i * 0.1 }));
const positions = (items: SnapshotItem[]) => items.map((x, i) => (x.type === 'ad' ? i : -1)).filter((i) => i >= 0);

describe('slotAds (pure)', () => {
  it('never puts an ad in the first 5 and places the first one at position 6', () => {
    const out = slotAds(organic(40), adList(3));
    expect(positions(out)[0]).toBe(5);
    expect(out.slice(0, 5).every((x) => x.type === 'post')).toBe(true);
  });

  it('keeps at least 8 organic items between ads', () => {
    const out = slotAds(organic(60), adList(3));
    const pos = positions(out);
    expect(pos).toEqual([5, 14, 23]);
    for (let i = 1; i < pos.length; i++) expect(pos[i] - pos[i - 1] - 1).toBeGreaterThanOrEqual(AD_RULES.gap);
  });

  it('places at most 3 ads per session even with more candidates', () => {
    expect(positions(slotAds(organic(120), adList(8)))).toHaveLength(3);
  });

  it('places no ad when there are 5 or fewer organic items, or no candidates', () => {
    expect(positions(slotAds(organic(5), adList(3)))).toEqual([]);
    expect(positions(slotAds(organic(50), []))).toEqual([]);
  });

  it('never repeats an ad and labels each one Sponsored', () => {
    const out = slotAds(organic(60), [{ id: 'same', score: 1 }, { id: 'same', score: 1 }, { id: 'other', score: 0.5 }]);
    const ads = out.filter((x) => x.type === 'ad');
    expect(ads.map((a) => a.id)).toEqual(['same', 'other']);
    expect(ads.every((a) => a.reason.text === 'Sponsored')).toBe(true);
  });

  it('is deterministic and keeps the organic order', () => {
    const a = slotAds(organic(30), adList(3));
    expect(slotAds(organic(30), adList(3))).toEqual(a);
    expect(a.filter((x) => x.type !== 'ad').map((x) => x.id)).toEqual(organic(30).map((x) => x.id));
  });
});

describe('ads against Postgres and Redis', () => {
  let drama = 0;
  let gear = 0;
  let lighting = 0;
  beforeAll(async () => {
    await resetAll();
    drama = (await query(`SELECT id FROM interests WHERE slug = 'genre-drama'`)).rows[0].id;
    gear = (await query(`SELECT id FROM interests WHERE slug = 'topic-gear'`)).rows[0].id;
    lighting = (await query(`SELECT id FROM interests WHERE slug = 'topic-lighting'`)).rows[0].id;
  });
  afterAll(closeAll);
  beforeEach(async () => {
    await redis.flushdb();
    await query(`TRUNCATE ad_campaigns, ad_stats CASCADE`);
  });

  async function addAd(extra: { interests?: number[]; city?: string | null; status?: string; endsDays?: number | null; url?: string; name?: string } = {}) {
    const r = await query(
      `INSERT INTO ad_campaigns (advertiser_name, headline, body, cta_label, cta_url, interest_ids, city, status, ends_at)
       VALUES ($1, 'Headline', 'Body', 'Open', $2, $3, $4, $5, CASE WHEN $6::int IS NULL THEN NULL ELSE NOW() + ($6::int || ' days')::interval END)
       RETURNING id`,
      [extra.name ?? 'Sample Co', extra.url ?? 'https://example.com/x', extra.interests ?? [], extra.city ?? null, extra.status ?? 'active', extra.endsDays ?? null]
    );
    return r.rows[0].id as string;
  }

  it('candidates: only active, in-window ads that match the viewer, best match first', async () => {
    const match = await addAd({ interests: [I.lighting, drama], name: 'match' });
    const weaker = await addAd({ interests: [drama, gear + 100], name: 'weaker' }).catch(() => null);
    void weaker;
    const general = await addAd({ name: 'general' });
    await addAd({ interests: [gear + 500], name: 'other-audience' });
    await addAd({ status: 'paused', interests: [I.lighting], name: 'paused' });
    await addAd({ endsDays: -2, interests: [I.lighting], name: 'ended' });
    const v = viewer();
    const got = await loadAdCandidates(v);
    const ids = got.map((g) => g.id);
    expect(ids[0]).toBe(match);
    expect(ids).toContain(general);
    expect(got).toHaveLength(3); // match, weaker (drama overlap) and general; the rest are filtered out
  });

  it('is house ads only: the table refuses any other kind', async () => {
    await expect(query(`INSERT INTO ad_campaigns (advertiser_name, kind, headline, body, cta_label, cta_url) VALUES ('x', 'sponsored_post', 'h', 'b', 'c', 'https://example.com')`)).rejects.toThrow();
  });

  it('pickAds: caps one ad at 2 uses per member per day, max 3 per session', async () => {
    const a = await addAd({ name: 'a' });
    const userId = randomUUID();
    const cands = [{ id: a, score: 1 }];
    expect(await pickAds(userId, cands)).toHaveLength(1);
    expect(await pickAds(userId, cands)).toHaveLength(1);
    expect(await pickAds(userId, cands)).toHaveLength(0);
    // Another member is unaffected.
    expect(await pickAds(randomUUID(), cands)).toHaveLength(1);
    const many = Array.from({ length: 6 }, (_, i) => ({ id: `x${i}`, score: 1 }));
    expect(await pickAds(randomUUID(), many)).toHaveLength(AD_RULES.maxPerSession);
  });

  it('Redis down means no ads', async () => {
    const a = await addAd();
    const status = vi.spyOn(redis, 'status', 'get').mockReturnValue('end');
    try {
      expect(await pickAds(randomUUID(), [{ id: a, score: 1 }])).toEqual([]);
    } finally {
      status.mockRestore();
    }
    const mget = vi.spyOn(redis, 'mget').mockRejectedValue(new Error('down'));
    try {
      expect(await pickAds(randomUUID(), [{ id: a, score: 1 }])).toEqual([]);
    } finally {
      mget.mockRestore();
    }
  });

  it('feed: Sponsored cards appear after the first 5, with at least 8 between them, and are served as house ads', async () => {
    const [craft] = await craftIds(1);
    const author = await createUser({ craftId: craft });
    const viewerUser = await createUser({ craftId: craft });
    for (let i = 0; i < 30; i++) await authed(author.token).post('/posts').send({ body: `Post ${i}`, interest_ids: [lighting] });
    await authed(viewerUser.token).put('/interests/me').send({ interest_ids: [lighting, drama, gear] });
    const ids = [await addAd({ interests: [lighting], name: 'one' }), await addAd({ interests: [gear], name: 'two' }), await addAd({ name: 'three' }), await addAd({ name: 'four' })];
    const res = await authed(viewerUser.token).get('/feed?limit=50');
    expect(res.status).toBe(200);
    const items = res.body.data.items as { type: string; id: string; reason: { text: string }; data: any }[];
    const pos = items.map((x, i) => (x.type === 'ad' ? i : -1)).filter((i) => i >= 0);
    expect(pos.length).toBeGreaterThanOrEqual(1);
    expect(pos.length).toBeLessThanOrEqual(3);
    expect(pos[0]).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < pos.length; i++) expect(pos[i] - pos[i - 1] - 1).toBeGreaterThanOrEqual(8);
    const ad = items[pos[0]];
    expect(ids).toContain(ad.id);
    expect(ad.data).toMatchObject({ label: 'Sponsored', cta_label: 'Open', headline: 'Headline' });
    expect(ad.reason.text).toBe('Sponsored');
    // Following and Rising tabs carry no ads.
    const following = await authed(viewerUser.token).get('/feed?filter=following');
    expect(following.body.data.items.some((x: any) => x.type === 'ad')).toBe(false);
  });

  it('feed: no ads when the per-ad cap lookup fails (Redis trouble) and the feed still loads', async () => {
    const [craft] = await craftIds(1);
    const author = await createUser({ craftId: craft });
    const viewerUser = await createUser({ craftId: craft });
    for (let i = 0; i < 12; i++) await authed(author.token).post('/posts').send({ body: `P ${i}`, interest_ids: [lighting] });
    await addAd({ name: 'x' });
    const mget = vi.spyOn(redis, 'mget').mockRejectedValue(new Error('down'));
    try {
      const res = await authed(viewerUser.token).get('/feed?limit=20');
      expect(res.status).toBe(200);
      expect(res.body.data.items.length).toBeGreaterThan(0);
      expect(res.body.data.items.some((x: any) => x.type === 'ad')).toBe(false);
    } finally {
      mget.mockRestore();
    }
  });

  it('ad clicks are counted per ad per day and rolled up, with no member id', async () => {
    const ad = await addAd({ name: 'click' });
    const user = await createUser();
    const res = await authed(user.token).post('/events').send({ events: [{ id: randomUUID(), type: 'ad_click', target_type: 'ad', target_id: ad }] });
    expect(res.body.data.accepted).toBe(1);
    const { runRollup } = await import('../src/jobs/aggregate');
    await runRollup();
    expect((await query(`SELECT clicks FROM ad_stats WHERE ad_id = $1`, [ad])).rows[0].clicks).toBe(1);
    const cols = await query(`SELECT column_name FROM information_schema.columns WHERE table_name = 'ad_stats'`);
    expect(cols.rows.map((r: any) => r.column_name).sort()).toEqual(['ad_id', 'clicks', 'day', 'impressions']);
  });

  it('ad impressions are counted when served, without tracking consent', async () => {
    const [craft] = await craftIds(1);
    const author = await createUser({ craftId: craft });
    const viewerUser = await createUser({ craftId: craft });
    for (let i = 0; i < 12; i++) await authed(author.token).post('/posts').send({ body: `Q ${i}`, interest_ids: [lighting] });
    const ad = await addAd({ name: 'served' });
    const res = await authed(viewerUser.token).get('/feed?limit=20');
    expect(res.body.data.items.some((x: any) => x.id === ad)).toBe(true);
    const day = new Date().toISOString().split('T')[0];
    expect(await redis.hget(`adstat:${ad}:${day}`, 'impressions')).toBe('1');
  });
});
