import { EegSimulator } from './simulator';
import type { EegFrame } from './metrics';
import { parseSession, rowToFrame, type SessionFile } from './session';
import { ThinkGearParser, type BandPowers } from './thinkgear';

export type SourceId = 'recorded' | 'simulated' | 'manual' | 'headset';

export type SourceEvent =
  | { kind: 'frame'; frame: EegFrame }
  | { kind: 'status'; text: string };

export interface SignalSource {
  readonly id: SourceId;
  /** Persistent on-screen name of what is driving the engine. */
  readonly label: string;
  start(emit: (e: SourceEvent) => void): Promise<void>;
  stop(): void;
}

/** Replays a stored band-power recording at one frame per second, looping. */
export class RecordedSource implements SignalSource {
  readonly id = 'recorded' as const;
  label = 'Recorded session';
  private timer: number | undefined;
  private session: SessionFile | null = null;
  private i = 0;

  constructor(private readonly url: string) {}

  get provenance(): string {
    return this.session?.provenance ?? '';
  }

  get length(): number {
    return this.session?.frames.length ?? 0;
  }

  get position(): number {
    return this.i;
  }

  async start(emit: (e: SourceEvent) => void): Promise<void> {
    if (!this.session) {
      const res = await fetch(this.url);
      if (!res.ok) throw new Error(`The recording could not be loaded (HTTP ${res.status}).`);
      this.session = parseSession(await res.json());
      this.label = this.session.label;
    }
    const s = this.session;
    const tick = (): void => {
      const row = s.frames[this.i % s.frames.length] as number[];
      emit({ kind: 'frame', frame: rowToFrame(row, this.i) });
      this.i = (this.i + 1) % s.frames.length;
    };
    tick();
    this.timer = window.setInterval(tick, 1000);
  }

  stop(): void {
    window.clearInterval(this.timer);
  }
}

/** The simulator, running live in the page with a fresh seed each time. */
export class SimulatedSource implements SignalSource {
  readonly id = 'simulated' as const;
  readonly label = 'Simulated, live in this page';
  private timer: number | undefined;

  async start(emit: (e: SourceEvent) => void): Promise<void> {
    const sim = new EegSimulator((Math.random() * 2 ** 31) | 0);
    const tick = (): void => emit({ kind: 'frame', frame: sim.next() });
    tick();
    this.timer = window.setInterval(tick, 1000);
  }

  stop(): void {
    window.clearInterval(this.timer);
  }
}

/** No signal at all: the visitor sets the control input with the dial. */
export class ManualSource implements SignalSource {
  readonly id = 'manual' as const;
  readonly label = 'Manual: you set the input';
  async start(): Promise<void> {}
  stop(): void {}
}

// Minimal Web Serial types: lib.dom does not ship them yet.
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
}
interface SerialLike {
  requestPort(): Promise<SerialPortLike>;
}

export function webSerialAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator && window.isSecureContext;
}

/**
 * A NeuroSky MindWave read directly over Web Serial (Chrome and Edge on the
 * desktop). The dongle or Bluetooth serial port runs at 57600 baud and sends
 * ThinkGear packets; a frame is emitted each time a band-power row arrives,
 * which the headset does once per second.
 */
export class HeadsetSource implements SignalSource {
  readonly id = 'headset' as const;
  readonly label = 'MindWave headset, live';
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private stopped = false;

  async start(emit: (e: SourceEvent) => void): Promise<void> {
    const serial = (navigator as unknown as { serial: SerialLike }).serial;
    this.stopped = false;
    this.port = await serial.requestPort();
    await this.port.open({ baudRate: 57600 });
    emit({ kind: 'status', text: 'Port open. Waiting for the headset’s first band-power reading, which takes a few seconds.' });
    void this.read(emit);
  }

  private async read(emit: (e: SourceEvent) => void): Promise<void> {
    const parser = new ThinkGearParser();
    let attention = 0;
    let meditation = 0;
    let poorSignal = 200;
    let t = 0;
    while (!this.stopped && this.port?.readable) {
      this.reader = this.port.readable.getReader();
      try {
        for (;;) {
          const { value, done } = await this.reader.read();
          if (done) break;
          for (const v of parser.push(value)) {
            if (v.kind === 'attention') attention = v.value;
            else if (v.kind === 'meditation') meditation = v.value;
            else if (v.kind === 'poorSignal') poorSignal = v.value;
            else if (v.kind === 'bands') {
              t += 1;
              emit({ kind: 'frame', frame: { t, bands: v.value as BandPowers, attention, meditation, poorSignal } });
            }
          }
        }
      } catch (e) {
        if (!this.stopped) emit({ kind: 'status', text: `The headset connection dropped: ${e instanceof Error ? e.message : 'unknown error'}.` });
        break;
      } finally {
        this.reader.releaseLock();
      }
    }
  }

  stop(): void {
    this.stopped = true;
    const port = this.port;
    const reader = this.reader;
    this.port = null;
    void (async () => {
      try { await reader?.cancel(); } catch { /* already released */ }
      try { await port?.close(); } catch { /* already closed */ }
    })();
  }
}
