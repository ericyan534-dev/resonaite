import { describe, expect, it } from 'vitest';
import { PRESETS, MODE_IDS } from '../engine/presets';
import { applyDeadBand, bandSwingDb, curveAt, direction, easeToPreset, initialState, step, targetsFor, type ControllerState } from './law';

const focus = PRESETS.focus.control;

describe('curveAt', () => {
  it('passes through every anchor of every preset', () => {
    for (const id of MODE_IDS) {
      const spec = PRESETS[id].control;
      for (const a of spec.anchors) {
        expect(curveAt(spec, a.x)).toEqual({ depthMul: a.depthMul, bedDb: a.bedDb, noiseDb: a.noiseDb });
      }
    }
  });

  it('holds the end values outside the anchors', () => {
    expect(curveAt(focus, 0).depthMul).toBe(1.8);
    expect(curveAt(focus, 5).depthMul).toBe(0.5);
  });

  it('interpolates linearly between anchors', () => {
    const mid = curveAt(focus, 0.475);
    expect(mid.depthMul).toBeCloseTo(1.4, 10);
    expect(mid.bedDb).toBeCloseTo(1, 10);
    expect(mid.noiseDb).toBeCloseTo(-1, 10);
  });

  it('is continuous and never increases depth as the metric rises', () => {
    for (const id of MODE_IDS) {
      const spec = PRESETS[id].control;
      let prev = curveAt(spec, spec.range[0]).depthMul;
      for (let x = spec.range[0]; x <= spec.range[1]; x += 0.001) {
        const d = curveAt(spec, x).depthMul;
        expect(d).toBeLessThanOrEqual(prev + 1e-12);
        expect(Math.abs(d - prev)).toBeLessThan(0.1);
        prev = d;
      }
    }
  });
});

describe('applyDeadBand', () => {
  it('takes the first input as is', () => {
    expect(applyDeadBand(null, 0.5, 0.03)).toBe(0.5);
  });

  it('ignores movement inside the band', () => {
    expect(applyDeadBand(0.5, 0.52, 0.03)).toBe(0.5);
    expect(applyDeadBand(0.5, 0.48, 0.03)).toBe(0.5);
  });

  it('trails the input by the half-width once it leaves the band', () => {
    expect(applyDeadBand(0.5, 0.6, 0.03)).toBeCloseTo(0.57, 10);
    expect(applyDeadBand(0.5, 0.4, 0.03)).toBeCloseTo(0.43, 10);
  });

  it('gives different outputs for the same input depending on direction (hysteresis)', () => {
    let up = applyDeadBand(null, 0.3, 0.03);
    for (let x = 0.3; x <= 0.55; x += 0.01) up = applyDeadBand(up, x, 0.03);
    let down = applyDeadBand(null, 0.8, 0.03);
    for (let x = 0.8; x >= 0.55; x -= 0.01) down = applyDeadBand(down, x, 0.03);
    expect(down - up).toBeGreaterThan(0.05);
  });
});

describe('step', () => {
  it('limits how fast depth can change', () => {
    let s = step(focus, initialState(), 0.55, 1);
    s = step(focus, s, 0.1, 1);
    expect(s.depthMul).toBeCloseTo(1 + focus.maxDepthMulPerSecond, 10);
  });

  it('converges on the curve value for a steady input', () => {
    let s = initialState();
    for (let i = 0; i < 30; i++) s = step(focus, s, 0.2, 1);
    expect(s.depthMul).toBeCloseTo(1.8, 10);
    expect(s.bedDb).toBeCloseTo(2, 10);
    expect(s.noiseDb).toBeCloseTo(-2, 10);
    expect(direction(s)).toBe('deepening');
  });

  it('does not chatter when the input wobbles inside the dead band', () => {
    let s = initialState();
    for (let i = 0; i < 20; i++) s = step(focus, s, 0.62, 1);
    const settled = s.depthMul;
    for (let i = 0; i < 50; i++) s = step(focus, s, 0.62 + (i % 2 ? 0.025 : -0.025), 1);
    expect(s.depthMul).toBe(settled);
  });

  it('scales the slew with the time step', () => {
    const s = step(focus, { held: 0.55, depthMul: 1, bedDb: 0, noiseDb: 0 }, 0.1, 0.5);
    expect(s.depthMul).toBeCloseTo(1 + focus.maxDepthMulPerSecond * 0.5, 10);
  });
});

describe('targetsFor', () => {
  it('caps depth at the preset maximum', () => {
    const t = targetsFor(PRESETS.focus, { held: 0, depthMul: 5, bedDb: 0, noiseDb: 0 });
    expect(t.depth).toBe(PRESETS.focus.control.maxDepth);
  });

  it('adds the offsets to the preset levels', () => {
    const t = targetsFor(PRESETS.relax, { held: 0, depthMul: 1, bedDb: 1.5, noiseDb: -2 });
    expect(t).toEqual({ depth: 0.04, bedDb: -14.5, noiseDb: -30 });
  });

  it('reaches zero depth at full meditation in Sleep', () => {
    let s = initialState();
    for (let i = 0; i < 40; i++) s = step(PRESETS.sleep.control, s, 1, 1);
    expect(targetsFor(PRESETS.sleep, s).depth).toBeCloseTo(0, 10);
  });
});

describe('bandSwingDb', () => {
  it('matches the audit figure for the Focus preset (about 0.9 dB)', () => {
    expect(bandSwingDb(-14, 0.06)).toBeCloseTo(0.88, 1);
  });

  it('is zero without depth and grows with depth', () => {
    expect(bandSwingDb(-14, 0)).toBe(0);
    expect(bandSwingDb(-14, 0.24)).toBeGreaterThan(bandSwingDb(-14, 0.06) * 3);
  });
});

describe('easeToPreset: no reading', () => {
  it('moves back to the preset at the law\'s own rate, never past it', () => {
    const spec = PRESETS.focus.control;
    let s: ControllerState = { held: 0.3, depthMul: 1.8, bedDb: 2, noiseDb: -2 };
    s = easeToPreset(spec, s, 1);
    expect(s.depthMul).toBeCloseTo(1.8 - spec.maxDepthMulPerSecond, 10);
    for (let i = 0; i < 60; i++) s = easeToPreset(spec, s, 1);
    expect(s).toEqual({ held: 0.3, depthMul: 1, bedDb: 0, noiseDb: 0 });
  });
});
