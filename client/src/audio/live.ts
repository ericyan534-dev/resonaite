import workletUrl from './engine/envelope.worklet.ts?worker&url';
import { CimEngine, type EngineState } from './engine/cim';
import { ENVELOPE_RATE } from './engine/analysis';
import type { PresetSpec } from './engine/presets';

/** Envelope history kept for the modulation spectrum: 1024 samples, 5.1 s. */
export const ENVELOPE_HISTORY = 1024;

class Ring {
  readonly data = new Float32Array(ENVELOPE_HISTORY);
  private i = 0;
  filled = 0;
  push(block: Float32Array): void {
    for (const v of block) {
      this.data[this.i] = v;
      this.i = (this.i + 1) % ENVELOPE_HISTORY;
    }
    this.filled = Math.min(ENVELOPE_HISTORY, this.filled + block.length);
  }
  /** Oldest to newest, into out. */
  read(out: Float64Array): void {
    for (let k = 0; k < ENVELOPE_HISTORY; k++) out[k] = this.data[(this.i + k) % ENVELOPE_HISTORY] as number;
  }
}

function bandChain(ctx: AudioContext, input: AudioNode): BiquadFilterNode[] {
  const fs = (['highpass', 'highpass', 'lowpass', 'lowpass'] as const).map((type) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = Math.SQRT1_2;
    return f;
  });
  let n: AudioNode = input;
  for (const f of fs) { n.connect(f); n = f; }
  return fs;
}

/**
 * The live audio graph: an <audio> element through the CIM engine to the
 * speakers, plus the taps the display reads. Created inside the visitor's
 * first click, because browsers keep audio locked until a gesture.
 */
export class LiveAudio {
  readonly ctx: AudioContext;
  readonly engine: CimEngine;
  /** Applied modulation D·lfo(t), sampled for the band-gain trace. */
  readonly modAnalyser: AnalyserNode;
  readonly before = new Ring();
  readonly after = new Ring();
  readonly envelopeRate = ENVELOPE_RATE;
  private readonly inputAnalyser: AnalyserNode;
  private readonly volume: GainNode;
  private readonly bandBefore: BiquadFilterNode[];
  private readonly bandAfter: BiquadFilterNode[];
  private readonly rmsBuf: Float32Array<ArrayBuffer>;
  private organicTimer: number | undefined;
  private t0 = 0;
  private rmsAvg = 0;
  private rmsCount = 0;
  private prevRms = 0;
  private duck = 1;

  private constructor(ctx: AudioContext, el: HTMLAudioElement, initial: EngineState) {
    this.ctx = ctx;
    const src = ctx.createMediaElementSource(el);
    this.volume = ctx.createGain();
    this.volume.connect(ctx.destination);
    this.engine = new CimEngine(ctx, src, this.volume, initial, 7);

    this.modAnalyser = ctx.createAnalyser();
    this.modAnalyser.fftSize = 32768;
    this.engine.modulationTap.connect(this.modAnalyser);

    this.inputAnalyser = ctx.createAnalyser();
    this.inputAnalyser.fftSize = 2048;
    this.rmsBuf = new Float32Array(this.inputAnalyser.fftSize);
    src.connect(this.inputAnalyser);

    this.bandBefore = bandChain(ctx, src);
    this.bandAfter = bandChain(ctx, this.engine.output);
    this.setBand(initial.preset);
  }

  static async create(el: HTMLAudioElement, initial: EngineState): Promise<LiveAudio> {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: 'playback' });
    // iOS: play through the silent switch, as a music app does.
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = 'playback';
    const live = new LiveAudio(ctx, el, initial);
    await live.attachWorklet();
    live.startOrganic();
    return live;
  }

  private async attachWorklet(): Promise<void> {
    try {
      await this.ctx.audioWorklet.addModule(workletUrl);
    } catch {
      return; // The display falls back to the applied-modulation trace only.
    }
    const node = new AudioWorkletNode(this.ctx, 'resonaite-envelope', {
      numberOfInputs: 2,
      numberOfOutputs: 0,
      channelCount: 1,
      channelCountMode: 'explicit',
      channelInterpretation: 'speakers',
    });
    (this.bandBefore[3] as BiquadFilterNode).connect(node, 0, 0);
    (this.bandAfter[3] as BiquadFilterNode).connect(node, 0, 1);
    node.port.onmessage = (e: MessageEvent<{ k: number; v: Float32Array }>) => {
      (e.data.k === 0 ? this.before : this.after).push(e.data.v);
    };
  }

  setBand(p: PresetSpec): void {
    const now = this.ctx.currentTime;
    for (const chain of [this.bandBefore, this.bandAfter]) {
      chain.forEach((f, i) => f.frequency.setTargetAtTime(i < 2 ? p.band[0] : p.band[1], now, 0.05));
    }
  }

  setVolume(v: number): void {
    this.volume.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  /** 20 Hz main-thread loop for the slow organic changes and music coupling. Allocates nothing. */
  private startOrganic(): void {
    this.t0 = this.ctx.currentTime;
    const tick = (): void => {
      const now = this.ctx.currentTime;
      this.engine.organicAt(now - this.t0, now);
      this.engine.driftAt(now - this.t0, now);
      this.engine.setCoupling(this.couplingFactor());
      this.organicTimer = window.setTimeout(tick, 50);
    };
    tick();
  }

  private couplingFactor(): number {
    const p = this.engine.current.preset.coupling;
    this.inputAnalyser.getFloatTimeDomainData(this.rmsBuf);
    let sum = 0;
    for (const v of this.rmsBuf) sum += v * v;
    const rms = Math.sqrt(sum / this.rmsBuf.length);
    if (rms < 1e-5) return 1;
    this.rmsCount = Math.min(this.rmsCount + 1, 600);
    this.rmsAvg += (rms - this.rmsAvg) / this.rmsCount;
    const avg = Math.max(this.rmsAvg, 0.001);
    const coupled = Math.min(2, Math.max(0.3, 1 + p.strength * (Math.min(rms / avg, 2.5) - 1)));
    if (rms - this.prevRms > 0.005 + avg * 0.05) this.duck = 10 ** (p.duckDb / 20);
    this.duck += (1 - this.duck) * 0.47;
    this.prevRms = rms;
    return coupled * this.duck;
  }

  async resume(): Promise<void> {
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  close(): void {
    window.clearTimeout(this.organicTimer);
    void this.ctx.close();
  }
}
