import { EegSimulator } from './simulator';
import type { EegFrame } from './metrics';
import { parseSession, rowToFrame, type SessionFile } from './session';
import type { HeadsetLink, HeadsetStatus, SerialLike, SimulatedSerial } from './headset';

export type SourceId = 'recorded' | 'simulated' | 'manual' | 'headset' | 'headset-sim';

export type SourceEvent =
  | { kind: 'frame'; frame: EegFrame }
  | { kind: 'status'; text: string }
  | { kind: 'headset'; status: HeadsetStatus };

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
  label = 'Sample recording';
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
    window.clearInterval(this.timer);
    this.timer = window.setInterval(tick, 1000);
  }

  stop(): void {
    window.clearInterval(this.timer);
  }
}

/** The simulator, running live in the page with a fresh seed each time. */
export class SimulatedSource implements SignalSource {
  readonly id = 'simulated' as const;
  readonly label = 'Simulation';
  private timer: number | undefined;
  private sim: EegSimulator | null = null;

  /** Resuming after a pause continues the same simulated listener. */
  async start(emit: (e: SourceEvent) => void): Promise<void> {
    window.clearInterval(this.timer);
    const sim = (this.sim ??= new EegSimulator((Math.random() * 2 ** 31) | 0));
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
  readonly label = 'Dial';
  async start(): Promise<void> {}
  stop(): void {}
}

export function webSerialAvailable(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator && window.isSecureContext;
}

/**
 * A NeuroSky MindWave over Web Serial (see headset.ts for the connection's
 * life cycle). The simulated variant reads the same ThinkGear bytes from a
 * stand-in port, for trying the pairing flow without a headset.
 */
export class HeadsetSource implements SignalSource {
  readonly id: SourceId;
  readonly label: string;
  private link: HeadsetLink | null = null;
  private sim: SimulatedSerial | null = null;
  private dropTimer: number | undefined;

  constructor(private readonly simulated = false) {
    this.id = simulated ? 'headset-sim' : 'headset';
    this.label = simulated ? 'Simulated headset, serial stream' : 'MindWave headset, live';
  }

  async start(emit: (e: SourceEvent) => void): Promise<void> {
    // The headset code loads when a headset is first chosen.
    const { HeadsetLink: Link, SimulatedSerial: Sim } = await import('./headset');
    this.sim = this.simulated ? new Sim(1000) : null;
    const serial: SerialLike = this.sim ?? (navigator as unknown as { serial: SerialLike }).serial;
    this.link = new Link(serial, (frame) => emit({ kind: 'frame', frame }), (status) => emit({ kind: 'headset', status }));
    await this.link.choose();
  }

  stop(): void {
    window.clearTimeout(this.dropTimer);
    this.link?.stop();
    this.link = null;
    this.sim = null;
  }

  /**
   * Simulated headset only: switch it off for a while, as if the battery
   * died or it went out of range, then let it come back, so the drop and
   * reconnection can be tried without hardware.
   */
  simulateDrop(seconds = 10): boolean {
    const sim = this.sim;
    if (!sim) return false;
    sim.available = false;
    sim.port.pull();
    window.clearTimeout(this.dropTimer);
    this.dropTimer = window.setTimeout(() => { sim.available = true; sim.port.resetContact(); }, seconds * 1000);
    return true;
  }
}
