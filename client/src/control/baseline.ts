import type { ControlLawSpec } from '../engine/presets';

/**
 * Baseline calibration. The presets' anchors are absolute values that suit
 * an average reading; one person's engagement or alpha share can sit well
 * above or below them, so the law would push or ease all session long. A
 * minute of readings at the start of listening gives the person's own
 * middle and spread, and the anchors move to them: the middle anchor goes
 * to the person's median and the curve's width follows their spread
 * (between 0.4 and 1.5 times the preset's), keeping its shape.
 */

export const BASELINE_SECONDS = 60;
/** Fewer good readings than this and the calibration is not used. */
export const MIN_SAMPLES = 30;

export interface Baseline {
  median: number;
  /** 20th and 80th percentiles. */
  p20: number;
  p80: number;
  samples: number;
}

function quantile(sorted: number[], q: number): number {
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const a = sorted[lo] as number;
  const b = sorted[hi] as number;
  return a + (b - a) * (pos - lo);
}

export function baselineOf(values: number[]): Baseline | null {
  const v = values.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (v.length < MIN_SAMPLES) return null;
  return { median: quantile(v, 0.5), p20: quantile(v, 0.2), p80: quantile(v, 0.8), samples: v.length };
}

/** The preset's middle: its middle anchor, or the midpoint of two. */
function middleOf(spec: ControlLawSpec): number {
  const a = spec.anchors;
  if (a.length % 2 === 1) return (a[(a.length - 1) / 2] as { x: number }).x;
  return ((a[a.length / 2 - 1] as { x: number }).x + (a[a.length / 2] as { x: number }).x) / 2;
}

/** The law moved to a person's baseline. Anchors stay in order and inside the metric's range. */
export function calibrate(spec: ControlLawSpec, b: Baseline): ControlLawSpec {
  const xs = spec.anchors.map((a) => a.x);
  const width = (xs[xs.length - 1] as number) - (xs[0] as number);
  const spread = b.p80 - b.p20;
  const scale = width > 0 ? Math.min(1.5, Math.max(0.4, spread / (width * 0.5))) : 1;
  const mid = middleOf(spec);
  const [lo, hi] = spec.range;
  let prev = -Infinity;
  const anchors = spec.anchors.map((a) => {
    let x = b.median + (a.x - mid) * scale;
    x = Math.min(hi, Math.max(lo, x));
    if (x <= prev) x = prev + 1e-3;
    prev = x;
    return { ...a, x: Math.round(x * 1000) / 1000 };
  });
  return { ...spec, anchors, hysteresis: spec.hysteresis * scale };
}
