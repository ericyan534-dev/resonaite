import { describe, expect, it } from 'vitest';
import { MORPH_STEPS, morphCoefficients, organicAt, smoothNoise } from './organic';
import { PRESETS } from './presets';

describe('smoothNoise', () => {
  it('stays in [-1, 1], is deterministic and continuous', () => {
    let prev = smoothNoise(3, 0, 0.3);
    for (let t = 0; t < 200; t += 0.05) {
      const v = smoothNoise(3, t, 0.3);
      expect(v).toBeGreaterThanOrEqual(-1);
      expect(v).toBeLessThanOrEqual(1);
      expect(v).toBe(smoothNoise(3, t, 0.3));
      expect(Math.abs(v - prev)).toBeLessThan(0.1);
      prev = v;
    }
  });

  it('differs between seeds', () => {
    expect(smoothNoise(1, 12.3, 0.3)).not.toBe(smoothNoise(2, 12.3, 0.3));
  });
});

describe('organicAt', () => {
  it('keeps rate within the jitter and depth within its clamp', () => {
    const p = PRESETS.focus;
    for (let t = 0; t < 600; t += 0.5) {
      const o = organicAt(p, t, 11);
      expect(Math.abs(o.rateHz / p.rateHz - 1)).toBeLessThanOrEqual(p.organic.jitter + 1e-9);
      expect(o.depthFactor).toBeGreaterThanOrEqual(0.3);
      expect(o.depthFactor).toBeLessThanOrEqual(1.7);
      expect(o.morph).toBeGreaterThanOrEqual(0);
      expect(o.morph).toBeLessThanOrEqual(1);
      expect(o.haasMs).toBeGreaterThan(0);
    }
  });
});

describe('morphCoefficients', () => {
  it('starts at a pure sine', () => {
    const { imag } = morphCoefficients(0);
    expect(Array.from(imag, (v) => v + 0)).toEqual([0, 1, 0, 0, 0, 0, 0, 0]);
  });

  it('ends with the odd harmonics of a softened triangle', () => {
    const { imag } = morphCoefficients(MORPH_STEPS - 1);
    expect(imag[1]).toBeCloseTo(0.81, 6);
    expect(imag[3]).toBeCloseTo(-1 / 9, 6);
  });
});
