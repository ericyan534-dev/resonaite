/**
 * Audio-thread envelope follower for the live display. Input 0 is the
 * music's band before the engine, input 1 the same band after it. Each is
 * rectified, low-passed at 40 Hz and decimated to 200 Hz; blocks of 20
 * samples (100 ms) are posted to the page.
 */
import { EnvelopeFollower } from './analysis';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

const BLOCK = 20;

class EnvelopeProcessor extends AudioWorkletProcessor {
  private readonly followers = [new EnvelopeFollower(sampleRate), new EnvelopeFollower(sampleRate)];
  private readonly out = [new Float32Array(BLOCK), new Float32Array(BLOCK)];
  private readonly fill = [0, 0];

  process(inputs: Float32Array[][]): boolean {
    for (let k = 0; k < 2; k++) {
      const ch = inputs[k]?.[0];
      if (!ch) continue;
      (this.followers[k] as EnvelopeFollower).process(ch, (v) => {
        const buf = this.out[k] as Float32Array;
        buf[this.fill[k] as number] = v;
        this.fill[k] = (this.fill[k] as number) + 1;
        if (this.fill[k] === BLOCK) {
          this.port.postMessage({ k, v: buf.slice() });
          this.fill[k] = 0;
        }
      });
    }
    return true;
  }
}

registerProcessor('resonaite-envelope', EnvelopeProcessor);
