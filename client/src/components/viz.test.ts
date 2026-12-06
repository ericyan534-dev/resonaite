import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS module
import { layoutGrove } from './Grove.jsx';
// @ts-expect-error plain JS module
import { bladesFor } from './Meadow.jsx';

const track = (id: string, mood: string, secs: number, source = 'library') => ({ id, moodCategory: mood, durationSeconds: secs, source, title: id });

describe('grove layout', () => {
  it('groups by mode, keeps made pieces apart, and makes longer pieces taller', () => {
    const tracks = [track('a', 'Focus', 120), track('b', 'Focus', 360), track('c', 'Sleep', 200), track('d', 'Focus', 200, 'generated')];
    const stands = layoutGrove(tracks, 600, 190);
    expect(stands.map((s: { id: string }) => s.id)).toEqual(['Focus', 'Sleep', 'made']);
    const [a, b] = stands[0].trees;
    expect(b.h).toBeGreaterThan(a.h);
    const xs = stands.flatMap((s: { trees: { x: number }[] }) => s.trees.map((t) => t.x));
    expect([...xs].sort((p, q) => p - q)).toEqual(xs);
    expect(Math.max(...xs)).toBeLessThan(600);
  });
});

describe('meadow blades', () => {
  it('reads the mode metric and the law for each reading', () => {
    const bands = { delta: 1, theta: 1, lowAlpha: 1, highAlpha: 1, lowBeta: 1, highBeta: 1, lowGamma: 1, midGamma: 1 };
    const sleep = bladesFor([{ bands, meditation: 90, poor: 0 }, { bands, meditation: 20, poor: 200 }], 'sleep');
    expect(sleep[0].x).toBeCloseTo(0.9);
    expect(sleep[1].poor).toBe(true);
    expect(sleep[0].depthMul).not.toBe(sleep[1].depthMul);
  });
});
