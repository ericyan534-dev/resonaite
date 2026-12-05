/**
 * One preset spec for the browser engine and its control law.
 *
 * Values are carried over from the CIM v0.5 presets in client/src/App.jsx
 * and server/python/resonaite_modulation/presets. The control anchors turn
 * the old three-state rules (push, hold, ease off) into one continuous curve.
 */

export type ModeId = 'focus' | 'relax' | 'sleep';
export type NoiseColour = 'pink' | 'brown';
export type MetricId = 'engagement' | 'alphaShare' | 'meditation';

export interface ControlAnchor {
  /** Metric value at this anchor. */
  x: number;
  /** Multiplier on the preset's AM depth. */
  depthMul: number;
  /** Offset added to the bed level, dB. */
  bedDb: number;
  /** Offset added to the noise level, dB. */
  noiseDb: number;
}

export interface ControlLawSpec {
  metric: MetricId;
  /** Plain name of the metric for the display. */
  metricLabel: string;
  /** How the metric is computed, in symbols. */
  metricFormula: string;
  /** Range drawn on the control-law plot and offered by the manual dial. */
  range: [number, number];
  /** Anchors in increasing x. Outside them the curve holds the end values. */
  anchors: ControlAnchor[];
  /** Half-width of the dead band, in metric units. */
  hysteresis: number;
  /** Largest change of the depth multiplier per second. */
  maxDepthMulPerSecond: number;
  /** Upper bound on the absolute depth, whatever the curve says. */
  maxDepth: number;
  /** One sentence describing the law, for the display. */
  summary: string;
}

export interface PresetSpec {
  id: ModeId;
  name: string;
  /** AM rate, Hz. */
  rateHz: number;
  /** Peak deviation of the bed gain around its level, linear (0.06 = 6 % of full scale). */
  depth: number;
  /** Level of the band-passed bed added to the dry signal, dB. */
  bedDb: number;
  /** Band fed to the bed, Hz. */
  band: [number, number];
  noise: NoiseColour;
  /** Noise level, dBFS. */
  noiseDb: number;
  /** Haas delay on the bed's right channel, ms. */
  haasMs: number;
  /** Organic layer: relative rate jitter, its speed (Hz), depth breathing amount and speed (Hz), waveform morph speed (Hz). */
  organic: { jitter: number; jitterHz: number; breathe: number; breatheHz: number; morphHz: number };
  /** Music-coupled noise: strength, and dip on transients (dB). */
  coupling: { strength: number; duckDb: number };
  control: ControlLawSpec;
}

export const PRESETS: Record<ModeId, PresetSpec> = {
  focus: {
    id: 'focus',
    name: 'Focus',
    rateHz: 18,
    depth: 0.06,
    bedDb: -14,
    band: [150, 3000],
    noise: 'pink',
    noiseDb: -26,
    haasMs: 0.8,
    organic: { jitter: 0.06, jitterHz: 0.3, breathe: 0.25, breatheHz: 0.08, morphHz: 0.05 },
    coupling: { strength: 0.15, duckDb: -1.5 },
    control: {
      metric: 'engagement',
      metricLabel: 'Engagement',
      metricFormula: 'β ÷ (α + θ)',
      range: [0.2, 0.9],
      anchors: [
        { x: 0.4, depthMul: 1.8, bedDb: 2, noiseDb: -2 },
        { x: 0.55, depthMul: 1, bedDb: 0, noiseDb: 0 },
        { x: 0.7, depthMul: 0.5, bedDb: 0, noiseDb: 2 },
      ],
      hysteresis: 0.03,
      maxDepthMulPerSecond: 0.15,
      maxDepth: 0.12,
      summary: 'Lower engagement deepens the pulse, up to 1.8 times at 0.40 and below; higher engagement eases it, down to half at 0.70 and above.',
    },
  },
  relax: {
    id: 'relax',
    name: 'Relax',
    rateHz: 10,
    depth: 0.04,
    bedDb: -16,
    band: [200, 2500],
    noise: 'pink',
    noiseDb: -28,
    haasMs: 1.0,
    organic: { jitter: 0.05, jitterHz: 0.2, breathe: 0.3, breatheHz: 0.06, morphHz: 0.04 },
    coupling: { strength: 0.15, duckDb: -1.5 },
    control: {
      metric: 'alphaShare',
      metricLabel: 'Alpha share',
      metricFormula: 'α ÷ all bands',
      range: [0.1, 0.45],
      anchors: [
        { x: 0.2, depthMul: 1.5, bedDb: 0, noiseDb: 3 },
        { x: 0.275, depthMul: 1, bedDb: 0, noiseDb: 0 },
        { x: 0.35, depthMul: 0.4, bedDb: 0, noiseDb: 0 },
      ],
      hysteresis: 0.015,
      maxDepthMulPerSecond: 0.15,
      maxDepth: 0.08,
      summary: 'A low alpha share deepens the pulse, up to 1.5 times at 0.20 and below; a high share eases it, down to 0.4 times at 0.35 and above.',
    },
  },
  sleep: {
    id: 'sleep',
    name: 'Sleep',
    rateHz: 2,
    depth: 0.03,
    bedDb: -18,
    band: [200, 2000],
    noise: 'brown',
    noiseDb: -28,
    haasMs: 1.2,
    organic: { jitter: 0.04, jitterHz: 0.15, breathe: 0.2, breatheHz: 0.04, morphHz: 0.03 },
    coupling: { strength: 0.1, duckDb: -1 },
    control: {
      metric: 'meditation',
      metricLabel: 'Meditation',
      metricFormula: 'eSense meditation ÷ 100',
      range: [0.3, 1],
      anchors: [
        { x: 0.7, depthMul: 1, bedDb: 0, noiseDb: 0 },
        { x: 1, depthMul: 0, bedDb: -6, noiseDb: -10 },
      ],
      hysteresis: 0.03,
      maxDepthMulPerSecond: 0.1,
      maxDepth: 0.03,
      summary: 'Below 0.70 the preset holds; above it the pulse, bed and noise taper together and reach zero depth at 1.00.',
    },
  },
};

export const MODE_IDS: ModeId[] = ['focus', 'relax', 'sleep'];
