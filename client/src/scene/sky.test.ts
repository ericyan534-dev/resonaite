import { describe, expect, it } from 'vitest';
import { lightAt } from './sky';
import { ringOf } from './rings';

describe('scene light', () => {
  it('is bright at noon and dark at midnight', () => {
    const noon = lightAt(13, 'focus');
    const night = lightAt(0.5, 'focus');
    const lum = (c: number[]) => c[0]! + c[1]! + c[2]!;
    expect(noon.daylight).toBeGreaterThan(0.8);
    expect(night.daylight).toBe(0);
    expect(lum(noon.top)).toBeGreaterThan(lum(night.top) * 2);
  });

  it('dims Sleep and warms Relax', () => {
    const f = lightAt(16, 'focus');
    const r = lightAt(16, 'relax');
    const s = lightAt(16, 'sleep');
    expect(s.top.reduce((a, b) => a + b)).toBeLessThan(f.top.reduce((a, b) => a + b));
    expect(r.horizon[0]! - r.horizon[2]!).toBeGreaterThan(f.horizon[0]! - f.horizon[2]!);
  });

  it('wraps hours and keeps colours in range', () => {
    for (let h = -3; h < 30; h += 0.5) {
      const l = lightAt(h, 'relax');
      for (const v of [...l.top, ...l.horizon, ...l.bodyColor]) expect(v).toBeGreaterThanOrEqual(0);
      for (const v of [...l.top, ...l.horizon]) expect(v).toBeLessThanOrEqual(1);
    }
  });
});

describe('growth rings', () => {
  it('averages a minute of samples into one ring', () => {
    const samples = Array.from({ length: 60 }, (_, i) => ({ depth: i < 30 ? 1 : 2, signal: 0.5 }));
    expect(ringOf(samples)).toEqual({ depth: 1.5, signal: 0.5, fraction: 1 });
    expect(ringOf(samples.slice(0, 15)).fraction).toBe(0.25);
    expect(ringOf([])).toEqual({ depth: 0, signal: 0, fraction: 0 });
  });
});
