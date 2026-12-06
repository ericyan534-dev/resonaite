import { organicAt } from './organic';
import type { PresetSpec } from './presets';

/**
 * The modulator: the unit-depth pulse lfo(t) times the slow breathing of its
 * depth, written sample by sample. The engine multiplies it by the depth D
 * and adds it to the bed's level W.
 *
 * The organic layer (rate jitter, depth breathing, the morph from sine
 * towards a softened triangle) is evaluated at the edges of each 128-sample
 * block and interpolated across it, and the phase is integrated per sample,
 * so the rate wanders without clicks or steps. The same code runs in the
 * AudioWorklet live, fills a buffer for offline renders, and is mirrored
 * line for line by the Python renderer for the parity test.
 */
export const BLOCK = 128;

/** One period of the waveform at phase φ for morph m in [0, 1]: the CIM v0.5 Fourier series. */
export function waveAt(phase: number, m: number): number {
  return (1 - 0.19 * m) * Math.sin(phase)
    - (m / 9) * Math.sin(3 * phase)
    + (m / 25) * Math.sin(5 * phase)
    - (m / 49) * Math.sin(7 * phase);
}

export interface ModulatorOptions {
  sampleRate: number;
  seed: number;
  /** Off for measurements that need a steady pulse. */
  organic?: boolean;
}

export class Modulator {
  private preset: PresetSpec;
  private readonly sr: number;
  private readonly seed: number;
  private readonly organic: boolean;
  private phase = 0;
  /** Samples written so far: the modulator's own clock, so it stops when the graph stops. */
  private n = 0;

  constructor(preset: PresetSpec, opts: ModulatorOptions) {
    this.preset = preset;
    this.sr = opts.sampleRate;
    this.seed = opts.seed;
    this.organic = opts.organic !== false;
  }

  setPreset(p: PresetSpec): void {
    this.preset = p;
  }

  /** Time in seconds since the modulator started. */
  get time(): number {
    return this.n / this.sr;
  }

  private stateAt(t: number): { rate: number; depth: number; morph: number } {
    if (!this.organic) return { rate: this.preset.rateHz, depth: 1, morph: 0 };
    const o = organicAt(this.preset, t, this.seed);
    return { rate: o.rateHz, depth: o.depthFactor, morph: o.morph };
  }

  /** Fill `out` with the next samples, in blocks of 128 (the last block may be shorter). */
  process(out: Float32Array): void {
    const sr = this.sr;
    for (let start = 0; start < out.length; start += BLOCK) {
      const len = Math.min(BLOCK, out.length - start);
      const a = this.stateAt(this.n / sr);
      const b = this.stateAt((this.n + BLOCK) / sr);
      for (let i = 0; i < len; i++) {
        const f = i / BLOCK;
        const rate = a.rate + (b.rate - a.rate) * f;
        const depth = a.depth + (b.depth - a.depth) * f;
        const morph = a.morph + (b.morph - a.morph) * f;
        out[start + i] = depth * waveAt(this.phase, morph);
        this.phase += (2 * Math.PI * rate) / sr;
        if (this.phase > 2 * Math.PI) this.phase -= 2 * Math.PI;
      }
      this.n += len;
    }
  }
}
