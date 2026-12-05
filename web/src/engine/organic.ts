import type { PresetSpec } from './presets';

/** Integer hash to [-1, 1]. */
function hash(seed: number, k: number): number {
  let h = (Math.imul(k, 0x9e3779b1) ^ Math.imul(seed, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h ^= h >>> 16;
  return (h >>> 0) / 2147483647.5 - 1;
}

/**
 * Smooth value noise in [-1, 1]: random values at knots spaced 1 / rateHz
 * seconds apart, joined with a smoothstep. Evaluating it at any time costs
 * a few multiplications and allocates nothing, which replaces the five
 * 60-second noise arrays the old engine rebuilt on every slider event.
 */
export function smoothNoise(seed: number, t: number, rateHz: number): number {
  const u = t * rateHz;
  const k = Math.floor(u);
  const f = u - k;
  const s = f * f * (3 - 2 * f);
  const a = hash(seed, k);
  const b = hash(seed, k + 1);
  return a + (b - a) * s;
}

export interface OrganicState {
  /** Modulation rate after jitter, Hz. */
  rateHz: number;
  /** Factor on depth from the breathing, 0.3 to 1.7. */
  depthFactor: number;
  /** Morph between sine (0) and a softened triangle (1). */
  morph: number;
  /** Haas delay after its slow wander, ms. */
  haasMs: number;
}

/** The slow "organic" variation of the modulation at time t (seconds). */
export function organicAt(p: PresetSpec, t: number, seed: number): OrganicState {
  const o = p.organic;
  const jitter = smoothNoise(seed, t, o.jitterHz);
  const breath = 0.7 * smoothNoise(seed + 1, t, o.breatheHz) + 0.3 * smoothNoise(seed + 2, t, o.breatheHz * 0.3);
  const morph = 0.5 * (1 + smoothNoise(seed + 3, t, o.morphHz));
  const wander = smoothNoise(seed + 4, t, 0.01);
  return {
    rateHz: p.rateHz * (1 + o.jitter * jitter),
    depthFactor: Math.min(1.7, Math.max(0.3, 1 + o.breathe * breath)),
    morph,
    haasMs: p.haasMs * (0.7 + 0.09 * wander),
  };
}

/** Number of precomputed waveforms between sine and softened triangle. */
export const MORPH_STEPS = 8;

/** Fourier coefficients for morph step i, as in CIM v0.5. */
export function morphCoefficients(i: number): { real: Float32Array; imag: Float32Array } {
  const blend = i / (MORPH_STEPS - 1);
  const real = new Float32Array(8);
  const imag = new Float32Array(8);
  imag[1] = 1 - blend * 0.19;
  imag[3] = blend * (-1 / 9);
  imag[5] = blend * (1 / 25);
  imag[7] = blend * (-1 / 49);
  return { real, imag };
}
