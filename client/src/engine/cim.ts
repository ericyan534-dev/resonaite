import type { EngineTargets } from '../control/law';
import { MORPH_STEPS, morphCoefficients, organicAt } from './organic';
import { Modulator } from './modulator';
import type { NoiseColour, PresetSpec } from './presets';

/**
 * The CIM engine (Cortical Integration Modulation), extracted from
 * client/src/App.jsx and rebuilt so that nothing is reallocated while it
 * plays.
 *
 *   input ─┬─ dry ──────────────────────────────────────────────┐
 *          └─ HP ─ HP ─ LP ─ LP ─ bed (W + D·lfo) ─ L ─────────┤
 *                                             └ R ─ Haas delay ─┤─ out
 *   noise L/R (looped, decorrelated) ─ gains ─ high shelf ──────┘
 *
 * The bed is the music's mid band, added back on top of the dry signal at
 * level W, and its gain is swung by D around W by an oscillator at the
 * preset rate. The level of the whole band therefore moves between
 * 1 + W - D and 1 + W + D of its original. Stereo is kept: each channel of
 * the bed is filtered separately and the right one is delayed slightly.
 */

export interface EngineState {
  preset: PresetSpec;
  targets: EngineTargets;
  /** Remove every added component: the output is the input. */
  bypass: boolean;
  /** Multiply depth by four, and raise the bed so it can carry it. */
  exaggerate: boolean;
  /**
   * Whether any music is sounding through the engine. When none is, the
   * engine adds nothing at all: no noise, no bed, no swing. Left out, it
   * counts as sounding (offline renders always have music).
   */
  sounding?: boolean;
}

/** Depth multiplier of the exaggerate switch. */
export const EXAGGERATE = 4;

export interface AppliedValues {
  /** Bed level W, linear. */
  bed: number;
  /** Swing D, linear, before the organic breathing. */
  depth: number;
  /** Noise gain, linear. */
  noise: number;
}

/** What the gains are set to for a state: one function, used live and offline. */
export function appliedValues(s: EngineState): AppliedValues {
  if (s.bypass || s.sounding === false) return { bed: 0, depth: 0, noise: 0 };
  const depth = s.targets.depth * (s.exaggerate ? EXAGGERATE : 1);
  let bed = 10 ** (s.targets.bedDb / 20);
  if (s.exaggerate) bed = Math.max(bed, depth);
  return { bed, depth, noise: 10 ** (s.targets.noiseDb / 20) };
}

const noiseCache = new WeakMap<BaseAudioContext, Map<string, AudioBuffer>>();

function noiseBuffer(ctx: BaseAudioContext, colour: NoiseColour, seed: number): AudioBuffer {
  let byKey = noiseCache.get(ctx);
  if (!byKey) { byKey = new Map(); noiseCache.set(ctx, byKey); }
  const key = `${colour}:${seed}`;
  const hit = byKey.get(key);
  if (hit) return hit;
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let s = seed;
  const rand = (): number => { s = (s * 16807) % 2147483647; return (s / 2147483647) * 2 - 1; };
  if (colour === 'pink') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const w = rand();
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.969 * b2 + w * 0.153852; b3 = 0.8665 * b3 + w * 0.3104856;
      b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }
  } else {
    let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * rand()) / 1.02; d[i] = last * 3.5; }
  }
  byKey.set(key, buf);
  return buf;
}

const RAMP = 0.08;

/**
 * Where the pulse comes from. Live, an AudioWorklet runs the modulator
 * (engine/modulator.ts) with the organic layer inside it; offline renders
 * play the same modulator's output from a buffer. Either way the node
 * outputs lfo(t) times the depth breathing, at unit depth.
 */
export interface ModulationSource {
  node: AudioNode;
  setPreset(p: PresetSpec): void;
}

/** The modulator's output for `seconds`, as a buffer source: for OfflineAudioContext renders. */
export function bufferModulation(ctx: BaseAudioContext, preset: PresetSpec, seed: number, seconds: number, organic = true): ModulationSource {
  const length = Math.ceil(seconds * ctx.sampleRate);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = new Float32Array(length);
  new Modulator(preset, { sampleRate: ctx.sampleRate, seed, organic }).process(data);
  buf.copyToChannel(data, 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.start(0);
  return { node: src, setPreset: () => { /* one preset per render */ } };
}

export class CimEngine {
  readonly ctx: BaseAudioContext;
  /** Final output, before the destination. Analysis taps hang off this. */
  readonly output: GainNode;
  /** The applied modulation D·lfo(t), at audio rate, for the display. */
  readonly modulationTap: GainNode;

  private readonly dry: GainNode;
  private readonly filters: BiquadFilterNode[];
  private readonly bed: GainNode;
  /** The fallback pulse when no modulator is given: an oscillator stepped by the main thread. */
  private readonly lfo: OscillatorNode | null;
  private readonly source: ModulationSource | null;
  private readonly lfoGain: GainNode;
  private readonly haas: DelayNode;
  private readonly noiseL: GainNode;
  private readonly noiseR: GainNode;
  private readonly shelf: BiquadFilterNode;
  private readonly waves: PeriodicWave[] = [];
  private readonly seed: number;
  private noiseSrc: AudioBufferSourceNode[] = [];
  private noiseColour: NoiseColour | null = null;
  private waveIndex = -1;
  private state: EngineState;
  private coupling = 1;

  constructor(ctx: BaseAudioContext, input: AudioNode, destination: AudioNode, initial: EngineState, seed = 1, source: ModulationSource | null = null) {
    this.ctx = ctx;
    this.state = initial;
    this.seed = seed;
    const now = ctx.currentTime;

    this.output = ctx.createGain();
    this.output.connect(destination);

    this.dry = ctx.createGain();
    input.connect(this.dry).connect(this.output);

    // Bed: two high-pass and two low-pass sections (24 dB/octave edges),
    // processed per channel so the bed keeps the input's stereo image.
    this.filters = (['highpass', 'highpass', 'lowpass', 'lowpass'] as const).map((type) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.Q.value = Math.SQRT1_2;
      return f;
    });
    let node: AudioNode = input;
    for (const f of this.filters) { node.connect(f); node = f; }
    this.bed = ctx.createGain();
    this.bed.gain.setValueAtTime(0, now);
    node.connect(this.bed);

    const split = ctx.createChannelSplitter(2);
    const merge = ctx.createChannelMerger(2);
    this.haas = ctx.createDelay(0.02);
    this.bed.connect(split);
    split.connect(merge, 0, 0);
    split.connect(this.haas, 1).connect(merge, 0, 1);
    merge.connect(this.output);

    this.lfoGain = ctx.createGain();
    this.lfoGain.gain.setValueAtTime(0, now);
    this.lfoGain.connect(this.bed.gain);
    this.modulationTap = this.lfoGain;
    this.source = source;
    if (source) {
      this.lfo = null;
      source.node.connect(this.lfoGain);
    } else {
      this.lfo = ctx.createOscillator();
      this.lfo.connect(this.lfoGain);
      this.waves = Array.from({ length: MORPH_STEPS }, (_, i) => {
        const { real, imag } = morphCoefficients(i);
        return ctx.createPeriodicWave(real, imag, { disableNormalization: true });
      });
      this.lfo.start(now);
    }

    this.noiseL = ctx.createGain();
    this.noiseR = ctx.createGain();
    this.noiseL.gain.setValueAtTime(0, now);
    this.noiseR.gain.setValueAtTime(0, now);
    const noiseMerge = ctx.createChannelMerger(2);
    this.noiseL.connect(noiseMerge, 0, 0);
    this.noiseR.connect(noiseMerge, 0, 1);
    this.shelf = ctx.createBiquadFilter();
    this.shelf.type = 'highshelf';
    this.shelf.frequency.value = 2000;
    noiseMerge.connect(this.shelf).connect(this.output);

    this.applyPreset(now);
    this.applyLevels(now, 1.5);
    this.organicAt(0, now, true);
  }

  get current(): EngineState {
    return this.state;
  }

  /** Change any part of the state; only the affected parameters move. */
  set(next: Partial<EngineState>): void {
    const prev = this.state;
    this.state = { ...prev, ...next };
    const now = this.ctx.currentTime;
    if (next.preset && next.preset !== prev.preset) this.applyPreset(now);
    this.applyLevels(now, RAMP);
  }

  /** The current values on the gains, for the readouts. */
  applied(): AppliedValues {
    return appliedValues(this.state);
  }

  /**
   * Music coupling: the noise follows the music's short-term level relative
   * to its running average, and dips briefly on onsets. Called by the live
   * loop with a factor computed from an analyser; offline renders leave it at 1.
   */
  setCoupling(factor: number): void {
    this.coupling = factor;
    const v = appliedValues(this.state).noise * factor;
    const now = this.ctx.currentTime;
    this.noiseL.gain.setTargetAtTime(v, now, 0.03);
    this.noiseR.gain.setTargetAtTime(v, now, 0.03);
  }

  /**
   * Apply the organic layer for session time t at context time `when`. With
   * a modulator the pulse's own variation runs in the audio thread, and only
   * the slow Haas wander is set from here.
   */
  organicAt(t: number, when: number, immediate = false): void {
    const p = this.state.preset;
    const o = organicAt(p, t, this.seed);
    this.haas.delayTime.setTargetAtTime(Math.max(0.0003, o.haasMs / 1000), when, immediate ? 0.001 : 0.1);
    if (!this.lfo) return;
    const a = appliedValues(this.state);
    const tc = immediate ? 0.001 : 0.05;
    this.lfo.frequency.setTargetAtTime(o.rateHz, when, tc);
    this.lfoGain.gain.setTargetAtTime(a.depth * o.depthFactor, when, immediate ? 0.001 : 0.08);
    const idx = Math.round(o.morph * (MORPH_STEPS - 1));
    if (idx !== this.waveIndex) {
      this.waveIndex = idx;
      this.lfo.setPeriodicWave(this.waves[idx] as PeriodicWave);
    }
  }

  /**
   * Schedule the slow Haas wander ahead of time, for OfflineAudioContext
   * renders where no timer runs. (The pulse's own variation comes from the
   * modulator buffer; see bufferModulation.)
   */
  scheduleOrganic(fromSeconds: number, toSeconds: number, stepSeconds = 0.05): void {
    for (let t = fromSeconds; t < toSeconds; t += stepSeconds) {
      const o = organicAt(this.state.preset, t, this.seed);
      this.haas.delayTime.setTargetAtTime(Math.max(0.0003, o.haasMs / 1000), t, 0.1);
    }
  }

  /** Spectral drift of the noise shelf, as in CIM v0.5 (Relax and Sleep only). */
  driftAt(t: number, when: number): void {
    if (this.state.preset.id === 'focus') return;
    const v = Math.sin(t * 0.0189) * 0.6 + Math.sin(t * 0.0071 + 1.3) * 0.4;
    this.shelf.frequency.setTargetAtTime(2000 + v * 500, when, 0.5);
    this.shelf.gain.setTargetAtTime(v * 2, when, 0.5);
  }

  private applyPreset(now: number): void {
    const p = this.state.preset;
    const [lo, hi] = p.band;
    this.filters.forEach((f, i) => f.frequency.setTargetAtTime(i < 2 ? lo : hi, now, 0.05));
    if (this.lfo) this.lfo.frequency.setTargetAtTime(p.rateHz, now, 0.05);
    else this.source?.setPreset(p);
    if (p.noise !== this.noiseColour) this.swapNoise(p.noise, now);
  }

  private swapNoise(colour: NoiseColour, now: number): void {
    // Buffers are generated once per colour and reused; only the two cheap
    // source nodes are replaced.
    for (const s of this.noiseSrc) { try { s.stop(now + 0.1); } catch { /* already stopped */ } }
    this.noiseSrc = [this.noiseL, this.noiseR].map((g, i) => {
      const s = this.ctx.createBufferSource();
      s.buffer = noiseBuffer(this.ctx, colour, i === 0 ? 12345 : 67890);
      s.loop = true;
      s.connect(g);
      s.start(now, i * 1.3);
      return s;
    });
    this.noiseColour = colour;
  }

  private applyLevels(now: number, ramp: number): void {
    const a = appliedValues(this.state);
    const tc = ramp / 3;
    this.bed.gain.setTargetAtTime(a.bed, now, tc);
    this.lfoGain.gain.setTargetAtTime(a.depth, now, tc);
    this.noiseL.gain.setTargetAtTime(a.noise * this.coupling, now, tc);
    this.noiseR.gain.setTargetAtTime(a.noise * this.coupling, now, tc);
  }
}
