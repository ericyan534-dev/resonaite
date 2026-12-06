import type { ControlLawSpec, PresetSpec } from '../engine/presets';

export interface CurvePoint {
  depthMul: number;
  bedDb: number;
  noiseDb: number;
}

/** The control curve: piecewise linear between anchors, flat outside them. */
export function curveAt(spec: ControlLawSpec, x: number): CurvePoint {
  const a = spec.anchors;
  const first = a[0];
  const last = a[a.length - 1];
  if (!first || !last) throw new Error('A control law needs at least one anchor');
  if (x <= first.x) return { depthMul: first.depthMul, bedDb: first.bedDb, noiseDb: first.noiseDb };
  if (x >= last.x) return { depthMul: last.depthMul, bedDb: last.bedDb, noiseDb: last.noiseDb };
  for (let i = 1; i < a.length; i++) {
    const lo = a[i - 1] as (typeof a)[number];
    const hi = a[i] as (typeof a)[number];
    if (x <= hi.x) {
      const u = (x - lo.x) / (hi.x - lo.x);
      return {
        depthMul: lo.depthMul + u * (hi.depthMul - lo.depthMul),
        bedDb: lo.bedDb + u * (hi.bedDb - lo.bedDb),
        noiseDb: lo.noiseDb + u * (hi.noiseDb - lo.noiseDb),
      };
    }
  }
  return { depthMul: last.depthMul, bedDb: last.bedDb, noiseDb: last.noiseDb };
}

export interface ControllerState {
  /** Metric value after the dead band (the "held" input). Null before the first frame. */
  held: number | null;
  depthMul: number;
  bedDb: number;
  noiseDb: number;
}

export interface EngineTargets {
  /** Absolute AM depth, linear. */
  depth: number;
  /** Absolute bed level, dB. */
  bedDb: number;
  /** Absolute noise level, dBFS. */
  noiseDb: number;
}

export type Direction = 'deepening' | 'holding' | 'easing';

/** Largest change of the bed and noise offsets per second, dB. */
const LEVEL_SLEW_DB_PER_SECOND = 1;

export function initialState(): ControllerState {
  return { held: null, depthMul: 1, bedDb: 0, noiseDb: 0 };
}

/**
 * Backlash (play) hysteresis: the held value only moves once the input has
 * left a band of +/- h around it, and then trails the input by h. Small
 * wobbles of the metric therefore change nothing.
 */
export function applyDeadBand(held: number | null, x: number, h: number): number {
  if (held === null) return x;
  if (x > held + h) return x - h;
  if (x < held - h) return x + h;
  return held;
}

function slew(from: number, to: number, maxStep: number): number {
  if (to > from + maxStep) return from + maxStep;
  if (to < from - maxStep) return from - maxStep;
  return to;
}

/** Advance the controller by one input sample taken dtSeconds after the last. */
export function step(spec: ControlLawSpec, s: ControllerState, x: number, dtSeconds: number): ControllerState {
  const held = applyDeadBand(s.held, x, spec.hysteresis);
  const target = curveAt(spec, held);
  return {
    held,
    depthMul: slew(s.depthMul, target.depthMul, spec.maxDepthMulPerSecond * dtSeconds),
    bedDb: slew(s.bedDb, target.bedDb, LEVEL_SLEW_DB_PER_SECOND * dtSeconds),
    noiseDb: slew(s.noiseDb, target.noiseDb, LEVEL_SLEW_DB_PER_SECOND * dtSeconds),
  };
}

export function targetsFor(preset: PresetSpec, s: ControllerState): EngineTargets {
  return {
    depth: Math.min(preset.depth * s.depthMul, preset.control.maxDepth),
    bedDb: preset.bedDb + s.bedDb,
    noiseDb: preset.noiseDb + s.noiseDb,
  };
}

export function direction(s: ControllerState): Direction {
  if (s.depthMul > 1.03) return 'deepening';
  if (s.depthMul < 0.97) return 'easing';
  return 'holding';
}

/**
 * Peak-to-trough level change of the modulated band, in dB, for a bed at
 * bedDb swinging by depth around its level, added to the unmodified dry
 * signal. This is the coherent upper bound; filter phase lowers it slightly.
 */
export function bandSwingDb(bedDb: number, depth: number): number {
  const w = 10 ** (bedDb / 20);
  const lo = Math.max(1 + w - depth, 1e-6);
  return 20 * Math.log10((1 + w + depth) / lo);
}

/** How long the last good setting is held after the signal goes before it eases back to the preset. */
export const HOLD_SECONDS = 20;

/**
 * With no reading (contact lost, headset gone), the controller first holds
 * its last setting, then eases back to the preset at the law's own rates.
 * It never steers from a stale value.
 */
export function easeToPreset(spec: ControlLawSpec, s: ControllerState, dtSeconds: number): ControllerState {
  return {
    held: s.held,
    depthMul: slew(s.depthMul, 1, spec.maxDepthMulPerSecond * dtSeconds),
    bedDb: slew(s.bedDb, 0, LEVEL_SLEW_DB_PER_SECOND * dtSeconds),
    noiseDb: slew(s.noiseDb, 0, LEVEL_SLEW_DB_PER_SECOND * dtSeconds),
  };
}
