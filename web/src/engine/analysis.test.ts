import { describe, expect, it } from 'vitest';
import { ENVELOPE_RATE, EnvelopeFollower, envelopeRatio, fft, modulationAt, modulationSpectrum, swingDbFromIndex } from './analysis';

describe('fft', () => {
  it('finds a cosine in the right bin with the right magnitude', () => {
    const n = 64;
    const re = new Float64Array(n);
    const im = new Float64Array(n);
    for (let i = 0; i < n; i++) re[i] = Math.cos((2 * Math.PI * 5 * i) / n);
    fft(re, im);
    expect(Math.hypot(re[5]!, im[5]!)).toBeCloseTo(n / 2, 6);
    expect(Math.hypot(re[6]!, im[6]!)).toBeCloseTo(0, 6);
  });

  it('rejects lengths that are not a power of two', () => {
    expect(() => fft(new Float64Array(6), new Float64Array(6))).toThrow();
  });
});

function amTone(sr: number, seconds: number, carrier: number, fm: number, m: number): Float32Array {
  const x = new Float32Array(Math.round(sr * seconds));
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    x[i] = 0.5 * (1 + m * Math.sin(2 * Math.PI * fm * t)) * Math.sin(2 * Math.PI * carrier * t);
  }
  return x;
}

function envelopeOf(x: Float32Array, sr: number): number[] {
  const env: number[] = [];
  new EnvelopeFollower(sr).process(x, (v) => env.push(v));
  return env;
}

describe('modulation measurement', () => {
  const sr = 48000;

  it.each([
    [18, 0.06],
    [10, 0.2],
    [2, 0.1],
  ])('reads a %i Hz modulation of index %f back within 15 %%', (fm, m) => {
    const env = envelopeOf(amTone(sr, 12, 700, fm, m), sr);
    const spec = modulationSpectrum(env, ENVELOPE_RATE, 4096);
    const got = modulationAt(spec, fm, 1);
    // The 40 Hz envelope low-pass attenuates 18 Hz by about 9 %.
    expect(got).toBeGreaterThan(m * 0.85);
    expect(got).toBeLessThan(m * 1.15);
  });

  it('reads close to zero for an unmodulated tone', () => {
    const env = envelopeOf(amTone(sr, 12, 700, 18, 0), sr);
    expect(modulationAt(modulationSpectrum(env, ENVELOPE_RATE, 4096), 18, 1)).toBeLessThan(0.002);
  });

  it('converts an index to a peak-to-trough level', () => {
    expect(swingDbFromIndex(0)).toBe(0);
    expect(swingDbFromIndex(0.0506)).toBeCloseTo(0.88, 2);
  });
});

describe('envelopeRatio', () => {
  it('cancels the music’s own movement and keeps the applied gain', () => {
    const sr = ENVELOPE_RATE;
    const before: number[] = [];
    const after: number[] = [];
    for (let i = 0; i < 4096; i++) {
      const t = i / sr;
      const music = 1 + 0.4 * Math.sin(2 * Math.PI * 2.3 * t);
      const gain = 1.2 + 0.06 * Math.sin(2 * Math.PI * 18 * t);
      before.push(music);
      after.push(music * gain);
    }
    const spec = modulationSpectrum(envelopeRatio(after, before), sr);
    expect(modulationAt(spec, 18, 1)).toBeCloseTo(0.05, 3);
    expect(modulationAt(spec, 2.3, 0.5)).toBeLessThan(0.001);
  });

  it('holds through silence', () => {
    const r = envelopeRatio([2, 2, 0, 0, 2], [1, 1, 0, 0, 1]);
    expect(Array.from(r)).toEqual([2, 2, 2, 2, 2]);
  });
});
