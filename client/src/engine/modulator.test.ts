import { describe, expect, it } from 'vitest';
import { Modulator, waveAt } from './modulator';
import { PRESETS } from './presets';

const SR = 48000;

describe('the modulator', () => {
  it('writes a plain sine at the preset rate when the organic layer is off', () => {
    const m = new Modulator(PRESETS.focus, { sampleRate: SR, seed: 7, organic: false });
    const out = new Float32Array(SR);
    m.process(out);
    let crossings = 0;
    for (let i = 1; i < out.length; i++) if (out[i - 1]! < 0 && out[i]! >= 0) crossings++;
    expect(crossings).toBeGreaterThanOrEqual(17);
    expect(crossings).toBeLessThanOrEqual(18);
    expect(Math.max(...out)).toBeCloseTo(1, 3);
    expect(out[1]).toBeCloseTo(Math.sin((2 * Math.PI * 18) / SR), 6);
  });

  it('gives the same samples whether it runs in one call or in 128-sample worklet blocks', () => {
    const a = new Modulator(PRESETS.relax, { sampleRate: SR, seed: 7 });
    const b = new Modulator(PRESETS.relax, { sampleRate: SR, seed: 7 });
    const whole = new Float32Array(128 * 400);
    a.process(whole);
    const parts = new Float32Array(whole.length);
    for (let i = 0; i < parts.length; i += 128) {
      const block = new Float32Array(128);
      b.process(block);
      parts.set(block, i);
    }
    expect(Array.from(parts)).toEqual(Array.from(whole));
  });

  it('keeps the organic variation inside its bounds and never jumps', () => {
    const p = PRESETS.focus;
    const m = new Modulator(p, { sampleRate: SR, seed: 3 });
    const out = new Float32Array(SR * 20);
    m.process(out);
    let peak = 0;
    let step = 0;
    for (let i = 1; i < out.length; i++) {
      peak = Math.max(peak, Math.abs(out[i]!));
      step = Math.max(step, Math.abs(out[i]! - out[i - 1]!));
    }
    // Depth breathing tops out at 1.7; one sample at 18 Hz (plus jitter) moves the sine by at most 2π·f/sr.
    expect(peak).toBeLessThanOrEqual(1.7);
    expect(step).toBeLessThan(1.7 * 2 * Math.PI * p.rateHz * (1 + p.organic.jitter) / SR * 1.2);
  });

  it('morphs from a sine towards a softened triangle', () => {
    expect(waveAt(Math.PI / 2, 0)).toBeCloseTo(1, 10);
    // The triangle's peak is a little lower and its shoulders fuller than the sine's.
    expect(waveAt(Math.PI / 2, 1)).toBeLessThan(1);
    expect(waveAt(Math.PI / 6, 1)).toBeGreaterThan(waveAt(Math.PI / 6, 0) - 0.2);
  });
});
