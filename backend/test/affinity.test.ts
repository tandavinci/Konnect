import { describe, expect, it } from 'vitest';
import { applyAffinity, affinityDelta, AFFINITY_TO_WEIGHT } from '../src/feed/affinity';
import { scoreAll } from '../src/feed/ranker';
import { I, NOW, hoursAgo, post, viewer } from './fixtures/feed';

describe('learned affinity in the ranker', () => {
  const base = viewer().interests;

  it('adds an inferred interest for a positive score and nothing for a negative one', () => {
    const out = applyAffinity(base, [
      { interest_id: I.sound, label: 'Sound design', score: 3 },
      { interest_id: I.gear, label: 'Gear', score: -1.5 },
    ]);
    const sound = out.find((i) => i.id === I.sound)!;
    expect(sound).toMatchObject({ source: 'inferred', label: 'Sound design' });
    expect(sound.weight).toBeCloseTo(3 * AFFINITY_TO_WEIGHT, 5);
    expect(out.find((i) => i.id === I.gear)).toBeUndefined();
  });

  it('clamps: a huge score cannot push a weight past 1.5, a huge negative is limited to -2 points and never goes below 0', () => {
    const up = applyAffinity(base, [{ interest_id: I.lighting, label: 'Lighting', score: 99 }]);
    expect(up.find((i) => i.id === I.lighting)!.weight).toBe(1.5);
    const down = applyAffinity(base, [{ interest_id: I.lighting, label: 'Lighting', score: -99 }]);
    // Affinity floors at -2 points: 1.0 - 2 * 0.3 = 0.4.
    expect(down.find((i) => i.id === I.lighting)!.weight).toBeCloseTo(0.4, 5);
    const gone = applyAffinity([{ ...base[0], weight: 0.2 }], [{ interest_id: base[0].id, label: 'x', score: -2 }]);
    expect(gone[0].weight).toBe(0);
  });

  it('does not change the input array', () => {
    const copy = JSON.stringify(base);
    applyAffinity(base, [{ interest_id: I.lighting, label: 'Lighting', score: 2 }]);
    expect(JSON.stringify(base)).toBe(copy);
  });

  it('an inferred interest lifts posts with that tag above an otherwise equal post', () => {
    const tagged = post({ id: 'tagged', ownerId: 'a', createdAt: hoursAgo(10), interestIds: [I.sound] });
    const plain = post({ id: 'plain', ownerId: 'b', createdAt: hoursAgo(10), interestIds: [] });
    const without = scoreAll(viewer(), [tagged, plain], NOW);
    expect(without[0].features.interest).toBe(0);
    const learned = viewer({ interests: applyAffinity(base, [{ interest_id: I.sound, label: 'Sound design', score: 4 }]) as any });
    const [t, p] = scoreAll(learned, [tagged, plain], NOW);
    expect(t.features.interest).toBeGreaterThan(0);
    expect(t.score).toBeGreaterThan(p.score);
  });

  it('a negative affinity (hides) lowers a picked interest', () => {
    const tagged = post({ id: 'tagged', ownerId: 'a', createdAt: hoursAgo(10), interestIds: [I.lighting] });
    const [before] = scoreAll(viewer(), [tagged], NOW);
    const down = viewer({ interests: applyAffinity(base, [{ interest_id: I.lighting, label: 'Lighting', score: -2 }]) as any });
    const [after] = scoreAll(down, [tagged], NOW);
    expect(after.features.interest).toBeLessThan(before.features.interest);
  });

  it('signal weights follow the plan: react +1, comment +2, apply +3, hide -2, dwell over 5 s +0.5, skip -0.2', () => {
    expect(affinityDelta({ type: 'react' })).toBe(1);
    expect(affinityDelta({ type: 'comment' })).toBe(2);
    expect(affinityDelta({ type: 'apply' })).toBe(3);
    expect(affinityDelta({ type: 'hide' })).toBe(-2);
    expect(affinityDelta({ type: 'dwell', value: 4000 })).toBe(0);
    expect(affinityDelta({ type: 'dwell', value: 6000 })).toBe(0.5);
    expect(affinityDelta({ type: 'skip' })).toBe(-0.2);
    expect(affinityDelta({ type: 'impression' })).toBe(0);
  });
});
