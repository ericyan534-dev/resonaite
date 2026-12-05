import { describe, expect, it } from 'vitest';
import { EegSimulator, mulberry32 } from './simulator';
import { Ema, deriveMetrics, signalQuality } from './metrics';
import { PRESETS, MODE_IDS } from '../engine/presets';

function run(seed: number, seconds: number): Record<'engagement' | 'alphaShare' | 'meditation', number[]> {
  const sim = new EegSimulator(seed);
  const emas = { engagement: new Ema(5), alphaShare: new Ema(5), meditation: new Ema(5) };
  const out = { engagement: [] as number[], alphaShare: [] as number[], meditation: [] as number[] };
  for (let i = 0; i < seconds; i++) {
    const f = sim.next();
    if (signalQuality(f.poorSignal) !== 'good') continue;
    const m = deriveMetrics(f);
    for (const k of ['engagement', 'alphaShare', 'meditation'] as const) out[k].push(emas[k].update(m[k], 1));
  }
  return out;
}

describe('mulberry32', () => {
  it('is deterministic for a seed', () => {
    const a = mulberry32(7);
    const b = mulberry32(7);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe('EegSimulator', () => {
  it('produces positive integer band powers and valid eSense values', () => {
    const sim = new EegSimulator(1);
    for (let i = 0; i < 600; i++) {
      const f = sim.next();
      for (const v of Object.values(f.bands)) {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThan(0);
        expect(v).toBeLessThan(2 ** 24);
      }
      expect(f.meditation).toBeGreaterThanOrEqual(1);
      expect(f.meditation).toBeLessThanOrEqual(100);
    }
  });

  // The point of the simulator: every mode's control law must see both of
  // its regions, which the old demo source never achieved for Relax or Sleep.
  it.each([1, 2, 3, 42])('drives every mode across its control range (seed %i)', (seed) => {
    const series = run(seed, 1200);
    for (const id of MODE_IDS) {
      const spec = PRESETS[id].control;
      const xs = series[spec.metric];
      const lo = spec.anchors[0]!.x;
      const hi = spec.anchors[spec.anchors.length - 1]!.x;
      const below = xs.filter((x) => x <= lo).length / xs.length;
      const above = xs.filter((x) => x >= hi).length / xs.length;
      if (id === 'sleep') {
        // Sleep holds below 0.70 and tapers above it: both sides must occur.
        expect(xs.filter((x) => x > lo).length / xs.length).toBeGreaterThan(0.1);
        expect(xs.filter((x) => x <= lo).length / xs.length).toBeGreaterThan(0.1);
      } else {
        expect(below).toBeGreaterThan(0.03);
        expect(above).toBeGreaterThan(0.03);
      }
    }
  });

  it('reports rare, short contact dropouts', () => {
    const sim = new EegSimulator(5);
    let poor = 0;
    for (let i = 0; i < 3600; i++) if (signalQuality(sim.next().poorSignal) !== 'good') poor++;
    expect(poor).toBeGreaterThan(0);
    expect(poor / 3600).toBeLessThan(0.05);
  });
});
