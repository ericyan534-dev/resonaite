import { describe, expect, it } from 'vitest';
import { EXAGGERATE, appliedValues } from './cim';
import { PRESETS } from './presets';

const base = { preset: PRESETS.focus, targets: { depth: 0.06, bedDb: -14, noiseDb: -26 }, bypass: false, exaggerate: false };

describe('appliedValues', () => {
  it('converts the targets to linear gains', () => {
    const a = appliedValues(base);
    expect(a.depth).toBe(0.06);
    expect(a.bed).toBeCloseTo(0.1995, 4);
    expect(a.noise).toBeCloseTo(0.0501, 4);
  });

  it('removes every added component when bypassed', () => {
    expect(appliedValues({ ...base, bypass: true })).toEqual({ bed: 0, depth: 0, noise: 0 });
    expect(appliedValues({ ...base, bypass: true, exaggerate: true })).toEqual({ bed: 0, depth: 0, noise: 0 });
  });

  it('multiplies depth by four and lifts the bed so the swing never inverts it', () => {
    const a = appliedValues({ ...base, exaggerate: true });
    expect(a.depth).toBeCloseTo(0.06 * EXAGGERATE, 10);
    expect(a.bed).toBeGreaterThanOrEqual(a.depth);
  });
});
