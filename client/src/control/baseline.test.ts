import { describe, expect, it } from 'vitest';
import { baselineOf, calibrate, MIN_SAMPLES } from './baseline';
import { PRESETS } from '../engine/presets';
import { curveAt } from './law';

const focus = PRESETS.focus.control;

describe('baseline calibration', () => {
  it('needs enough good readings', () => {
    expect(baselineOf(Array(MIN_SAMPLES - 1).fill(0.5))).toBeNull();
    expect(baselineOf(Array(MIN_SAMPLES).fill(0.5))?.median).toBe(0.5);
  });

  it('moves the middle anchor to the person\'s median, so their usual reading holds the preset', () => {
    const readings = Array.from({ length: 60 }, (_, i) => 0.7 + 0.002 * (i - 30));
    const b = baselineOf(readings)!;
    const spec = calibrate(focus, b);
    expect(spec.anchors[1]!.x).toBeCloseTo(b.median, 2);
    expect(curveAt(spec, b.median).depthMul).toBeCloseTo(1, 2);
    // Uncalibrated, the same reading would ease the pulse to about half.
    expect(curveAt(focus, b.median).depthMul).toBeLessThan(0.6);
  });

  it('keeps the curve in order, inside the range, and within 0.4 to 1.5 times its width', () => {
    for (const spread of [0, 0.01, 0.5, 2]) {
      const readings = Array.from({ length: 60 }, (_, i) => 0.5 + spread * ((i % 10) / 10 - 0.45));
      const spec = calibrate(focus, baselineOf(readings)!);
      const xs = spec.anchors.map((a) => a.x);
      for (let i = 1; i < xs.length; i++) expect(xs[i]!).toBeGreaterThan(xs[i - 1]!);
      for (const x of xs) { expect(x).toBeGreaterThanOrEqual(focus.range[0]); expect(x).toBeLessThanOrEqual(focus.range[1]); }
      const w = xs[xs.length - 1]! - xs[0]!;
      const w0 = focus.anchors[2]!.x - focus.anchors[0]!.x;
      expect(w / w0).toBeGreaterThanOrEqual(0.399);
      expect(w / w0).toBeLessThanOrEqual(1.501);
    }
  });
});
