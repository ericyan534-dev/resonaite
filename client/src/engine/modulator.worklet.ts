/**
 * The pulse in the audio thread: the modulator (modulator.ts) writes
 * lfo(t) times the depth breathing for every sample, with its organic
 * variation, and the engine scales it by the depth and adds it to the bed.
 * A new preset arrives as a message when the mode changes.
 */
import { Modulator } from './modulator';
import type { PresetSpec } from './presets';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}

interface Options { processorOptions: { preset: PresetSpec; seed: number } }

class ModulatorProcessor extends AudioWorkletProcessor {
  private readonly mod: Modulator;

  constructor(options: Options) {
    super(options);
    this.mod = new Modulator(options.processorOptions.preset, { sampleRate, seed: options.processorOptions.seed });
    this.port.onmessage = (e: MessageEvent<{ preset?: PresetSpec }>) => {
      if (e.data.preset) this.mod.setPreset(e.data.preset);
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const ch = outputs[0]?.[0];
    if (ch) this.mod.process(ch);
    return true;
  }
}

registerProcessor('resonaite-modulator', ModulatorProcessor);
