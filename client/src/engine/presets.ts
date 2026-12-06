/**
 * One preset spec for the browser engine and its control law.
 *
 * The values live in presets/cim.json at the root of the repository, which
 * the Python renderer reads too; this file holds the types and the check.
 * The control anchors turn the old three-state rules (push, hold, ease off)
 * into one continuous curve.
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

import shared from '../../../presets/cim.json';

/** Check the shared file against the types, so a typo fails loudly at start-up and in the tests. */
export function checkPresets(data: unknown): Record<ModeId, PresetSpec> {
  const modes = (data as { modes?: Record<string, PresetSpec> }).modes;
  if (!modes) throw new Error('presets/cim.json has no "modes".');
  for (const id of ['focus', 'relax', 'sleep'] as const) {
    const p = modes[id];
    if (!p || p.id !== id) throw new Error(`presets/cim.json: mode "${id}" is missing or misnamed.`);
    const nums = [p.rateHz, p.depth, p.bedDb, p.noiseDb, p.haasMs, ...p.band, ...Object.values(p.organic), ...Object.values(p.coupling)];
    if (nums.some((v) => typeof v !== 'number' || !Number.isFinite(v))) throw new Error(`presets/cim.json: mode "${id}" has a value that is not a number.`);
    if (!(p.band[0] < p.band[1])) throw new Error(`presets/cim.json: mode "${id}" has its band edges reversed.`);
    const xs = p.control.anchors.map((a) => a.x);
    if (xs.some((x, i) => i > 0 && x <= (xs[i - 1] as number))) throw new Error(`presets/cim.json: mode "${id}" has control anchors out of order.`);
  }
  return modes as Record<ModeId, PresetSpec>;
}

/** The presets, from the one file both engines read. */
export const PRESETS: Record<ModeId, PresetSpec> = checkPresets(shared);

export const MODE_IDS: ModeId[] = ['focus', 'relax', 'sleep'];
