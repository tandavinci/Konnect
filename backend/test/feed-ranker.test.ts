import { describe, expect, it } from 'vitest';
import { rankFeed, scoreAll } from '../src/feed/ranker';
import {
  EXPLORE_EVERY, FRESH_HOURS, MIX, OWNER_GAP, PAGE_SIZE, PAID_BOOST_ENABLED, WEIGHTS,
} from '../src/feed/weights';
import { Candidate, ItemType } from '../src/feed/types';
import { call, cand, hoursAgo, I, INTENTS, NOW, person, pool, post, viewer } from './fixtures/feed';

const rank = (cands: Candidate[], v = viewer(), extra: Partial<Parameters<typeof rankFeed>[0]> = {}) =>
  rankFeed({ viewer: v, candidates: cands, now: NOW, ...extra });
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe('weights', () => {
  it('sum to 1.0 for every item type', () => {
    for (const type of ['post', 'person', 'call'] as ItemType[]) {
      const sum = Object.values(WEIGHTS[type]).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1.0, 10);
    }
  });

  it('mix shares sum to 1.0 for every intent', () => {
    for (const intent of INTENTS) expect(Object.values(MIX[intent]).reduce((a, b) => a + b, 0)).toBeCloseTo(1.0, 10);
  });

  it('keeps the paid boost off', () => {
    expect(PAID_BOOST_ENABLED).toBe(false);
    const paid = post({ id: 'paid', ownerId: 'a', tier: 2, interestIds: [I.lighting], createdAt: hoursAgo(5) });
    const free = post({ id: 'free', ownerId: 'b', tier: 0, interestIds: [I.lighting], createdAt: hoursAgo(5) });
    const [a, b] = scoreAll(viewer(), [paid, free], NOW);
    expect(a.score).toBe(b.score);
  });
});

describe('scoring', () => {
  it('interest overlap outranks plain recency', () => {
    const tagged = post({ id: 'tagged', ownerId: 'a', createdAt: hoursAgo(100), interestIds: [I.lighting, I.drama] });
    const fresh = post({ id: 'fresh-untagged', ownerId: 'b', createdAt: hoursAgo(1) });
    expect(ids(rank([fresh, tagged]))[0]).toBe('tagged');
  });

  it('a same-craft call near the viewer outranks a far call in another craft', () => {
    const near = call({ id: 'near', ownerId: 'a', craftId: 3, department: 'Camera', distanceKm: 4, radiusKm: 40, city: 'Mumbai', skillOverlap: 0.5 });
    const far = call({ id: 'far', ownerId: 'b', craftId: 8, department: 'Sound', distanceKm: 900, radiusKm: 40, city: 'Delhi', state: 'Delhi' });
    expect(ids(rank([far, near]))[0]).toBe('near');
  });

  it('secondary craft scores below the primary and above the same department', () => {
    const v = viewer();
    const mk = (id: string, craftId: number, dept: string) => call({ id, ownerId: id, craftId, department: dept, city: 'X', urgency: 'normal', startsInDays: 10 });
    const [primary, secondary, dept, other] = scoreAll(v, [mk('p', 3, 'Camera'), mk('s', 4, 'Camera'), mk('d', 5, 'Camera'), mk('o', 9, 'Art')], NOW);
    expect(primary.features.craft_skill).toBeGreaterThan(secondary.features.craft_skill);
    expect(secondary.features.craft_skill).toBeGreaterThan(dept.features.craft_skill);
    expect(dept.features.craft_skill).toBeGreaterThan(other.features.craft_skill);
  });

  it('velocity: more reactions rank higher, and the same reactions decay with age', () => {
    const hot = post({ id: 'hot', ownerId: 'a', createdAt: hoursAgo(3), engagement: 30 });
    const mild = post({ id: 'mild', ownerId: 'b', createdAt: hoursAgo(3), engagement: 3 });
    const stale = post({ id: 'stale', ownerId: 'c', createdAt: hoursAgo(120), engagement: 30 });
    const by = Object.fromEntries(scoreAll(viewer(), [hot, mild, stale], NOW).map((s) => [s.c.id, s.features.velocity]));
    expect(by.hot).toBeGreaterThan(by.mild);
    expect(by.hot).toBeGreaterThan(by.stale);
    expect(by.hot).toBeLessThanOrEqual(1);
  });

  it('a followed author outranks an otherwise identical stranger (follow = 0.8 proximity)', () => {
    const v = viewer({ following: ['friend'] });
    const a = post({ id: 'friend-post', ownerId: 'friend', createdAt: hoursAgo(6) });
    const b = post({ id: 'stranger-post', ownerId: 'stranger', createdAt: hoursAgo(6) });
    const [sa, sb] = scoreAll(v, [a, b], NOW);
    expect(sa.features.proximity).toBe(0.8);
    expect(sb.features.proximity).toBe(0);
    expect(ids(rank([b, a], v))[0]).toBe('friend-post');
  });

  it('proximity order: teammate 1.0, follow 0.8, Rave 0.7, same call 0.5', () => {
    const v = viewer({ teammates: ['t'], following: ['f'], raveLinks: ['r'], callPeers: ['c'] });
    const s = scoreAll(v, ['t', 'f', 'r', 'c', 'x'].map((o) => post({ id: `p-${o}`, ownerId: o })), NOW);
    expect(s.map((x) => x.features.proximity)).toEqual([1.0, 0.8, 0.7, 0.5, 0]);
  });

  it('onboarding interest weight decays with age, profile-sourced weight does not', () => {
    const mkViewer = (ageDays: number, source: 'onboarding' | 'profile') =>
      viewer({ interests: [{ id: I.lighting, label: 'Lighting', weight: 1, source, ageDays }] });
    const c = post({ interestIds: [I.lighting] });
    const fresh = scoreAll(mkViewer(0, 'onboarding'), [c], NOW)[0].features.interest;
    const old = scoreAll(mkViewer(60, 'onboarding'), [c], NOW)[0].features.interest;
    const profile = scoreAll(mkViewer(60, 'profile'), [c], NOW)[0].features.interest;
    expect(old).toBeCloseTo(fresh / 2, 5);
    expect(profile).toBeCloseTo(fresh, 5);
  });

  it('a removed candidate scores 0 and never ranks', () => {
    const gone = post({ id: 'gone', ownerId: 'a', interestIds: [I.lighting], removed: true });
    expect(rank([gone])).toEqual([]);
  });
});

describe('selection rules', () => {
  it('drops hidden, seen and the viewer\'s own items', () => {
    const a = post({ id: 'a', ownerId: 'x', interestIds: [I.lighting] });
    const b = post({ id: 'b', ownerId: 'y', interestIds: [I.lighting] });
    const c = post({ id: 'c', ownerId: 'z', interestIds: [I.lighting] });
    const own = post({ id: 'own', ownerId: 'viewer', interestIds: [I.lighting] });
    const out = rank([a, b, c, own], viewer(), { hidden: new Set(['post:a']), seen: new Set(['post:b']) });
    expect(ids(out)).toEqual(['c']);
  });

  it('never shows the same owner twice within 10 positions when other owners exist', () => {
    const items = pool();
    const out = rank(items);
    const owners = out.map((o) => o.ownerId);
    for (let i = 0; i < owners.length; i++) {
      for (let j = i + 1; j < Math.min(owners.length, i + OWNER_GAP); j++) {
        // The first page has plenty of distinct owners to choose from; the thin tail of this 40-item pool may reuse one.
        if (j < PAGE_SIZE + 5) expect(owners[j], `positions ${i} and ${j}`).not.toBe(owners[i]);
      }
    }
  });

  it('follows the type mix for each intent on the first 20 items (within 2 either way)', () => {
    for (const intent of INTENTS) {
      const out = rank(pool(), viewer({ intent })).slice(0, PAGE_SIZE);
      for (const type of ['post', 'call', 'person'] as ItemType[]) {
        const n = out.filter((o) => o.type === type).length;
        expect(Math.abs(n - MIX[intent][type] * PAGE_SIZE), `${intent}/${type}: got ${n}`).toBeLessThanOrEqual(2);
      }
    }
  });

  it('never runs more than 3 items of one type in a row while another type is available', () => {
    const out = rank(pool());
    let run = 1;
    for (let i = 1; i < 30; i++) {
      run = out[i].type === out[i - 1].type ? run + 1 : 1;
      expect(run).toBeLessThanOrEqual(3);
    }
  });

  it('puts at least 20 percent fresh (< 24h) items in the first page when enough exist', () => {
    const out = rank(pool()).slice(0, PAGE_SIZE);
    expect(out.filter((o) => o.fresh).length).toBeGreaterThanOrEqual(Math.ceil(0.2 * PAGE_SIZE));
    // The pool really does hold more fresh items than the quota, so this is not vacuous.
    expect(pool().filter((c) => (NOW - Date.parse(c.createdAt)) / 3_600_000 < FRESH_HOURS).length).toBeGreaterThan(4);
  });

  it('gives every 10th slot to an adjacent-interest post the viewer did not pick', () => {
    const out = rank(pool());
    const slot = out[EXPLORE_EVERY - 1];
    expect(slot.explore).toBe(true);
    expect(slot.reason.code).toBe('explore');
    // Explore items carry only unpicked interests.
    const picked = new Set(viewer().interests.map((i) => i.id));
    const source = pool().find((c) => c.id === slot.id)!;
    expect(source.interestIds.some((id) => picked.has(id))).toBe(false);
  });

  it('is deterministic: the same input, and the same input shuffled, give the same order', () => {
    const items = pool();
    const first = rank(items);
    const second = rank(items);
    expect(second).toEqual(first);
    const shuffled = [...items].reverse();
    expect(ids(rank(shuffled))).toEqual(ids(first));
  });

  it('gives every item a reason code and text', () => {
    for (const o of rank(pool())) {
      expect(o.reason.code.length).toBeGreaterThan(0);
      expect(o.reason.text.length).toBeGreaterThan(0);
    }
  });

  it('names the matched interest in the reason line', () => {
    const [top] = rank([post({ id: 'a', ownerId: 'x', interestIds: [I.lighting], createdAt: hoursAgo(60) })]);
    expect(top.reason).toEqual({ code: 'interest', text: 'Matches your interest: Lighting' });
  });

  it('returns at most the snapshot limit', () => {
    const many = Array.from({ length: 300 }, (_, i) => post({ id: `m${i}`, ownerId: `own${i}`, interestIds: [I.lighting] }));
    expect(rank(many).length).toBe(120);
    expect(rank(many, viewer(), { limit: 25 }).length).toBe(25);
  });
});

describe('filters', () => {
  it('following keeps only posts by people the viewer follows', () => {
    const v = viewer({ following: ['friend'] });
    const out = rank([
      post({ id: 'f1', ownerId: 'friend' }), post({ id: 's1', ownerId: 'stranger' }),
      call({ id: 'c1', ownerId: 'friend', craftId: 3 }),
    ], v, { mode: 'following' });
    expect(ids(out)).toEqual(['f1']);
  });

  it('rising orders posts by velocity and skips posts with no engagement', () => {
    const out = rank([
      post({ id: 'quiet', ownerId: 'a', engagement: 0, interestIds: [I.lighting] }),
      post({ id: 'mid', ownerId: 'b', engagement: 5, createdAt: hoursAgo(10) }),
      post({ id: 'hot', ownerId: 'c', engagement: 40, createdAt: hoursAgo(10) }),
    ], viewer(), { mode: 'rising' });
    expect(ids(out)).toEqual(['hot', 'mid']);
  });

  it('nearby keeps only items with a location signal, closest first', () => {
    const out = rank([
      post({ id: 'far', ownerId: 'a', city: 'Delhi', state: 'Delhi' }),
      post({ id: 'city', ownerId: 'b', city: 'Mumbai' }),
      post({ id: 'close', ownerId: 'c', distanceKm: 2, city: 'Mumbai' }),
    ], viewer(), { mode: 'nearby' });
    expect(ids(out)).toEqual(['close', 'city']);
  });
});

describe('cold start', () => {
  it('a viewer with no interests still gets craft, location and rising items', () => {
    const v = viewer({ interests: [], adjacentInterestIds: [] });
    const out = rank(pool(), v);
    expect(out.length).toBeGreaterThan(20);
    expect(out.every((o) => o.reason.code !== 'interest')).toBe(true);
  });

  it('returns nothing for an empty candidate set', () => {
    expect(rank([])).toEqual([]);
    void cand;
    void person;
  });
});
