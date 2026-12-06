/**
 * A NeuroSky MindWave over Web Serial, as a connection with a life cycle:
 * choose a port, open it, wait for packets, wait for skin contact, stream,
 * notice a drop, reconnect. Checked against the Web Serial documentation on
 * MDN (2026-12-06): requestPort() needs a user gesture; Bluetooth Serial Port
 * Profile devices appear as serial ports once paired in the system;
 * SerialPort fires "disconnect" when the device goes away; getPorts() returns
 * ports the site may reopen without asking again.
 */
import { ThinkGearParser, encodePacket, type BandPowers } from './thinkgear';
import type { EegFrame } from './metrics';
import { EegSimulator } from './simulator';

export interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readonly readable: ReadableStream<Uint8Array> | null;
  addEventListener(type: 'disconnect', fn: () => void): void;
  removeEventListener(type: 'disconnect', fn: () => void): void;
}

export interface SerialLike {
  requestPort(options?: { allowedBluetoothServiceClassIds?: string[] }): Promise<SerialPortLike>;
  getPorts(): Promise<SerialPortLike[]>;
}

/** Bluetooth Serial Port Profile, the service a paired MindWave Mobile offers. */
export const SPP_UUID = '00001101-0000-1000-8000-00805f9b34fb';
export const BAUD = 57600;

export type HeadsetStage =
  | 'idle' | 'opening' | 'waiting' | 'settling' | 'streaming' | 'lost' | 'reconnecting' | 'failed';

export interface HeadsetStatus {
  stage: HeadsetStage;
  /** NeuroSky poor-signal level: 0 is full contact, 200 is off the head. */
  poorSignal: number | null;
  packets: number;
  rejected: number;
  message: string;
}

export interface HeadsetOptions {
  /** Milliseconds without a packet before the link counts as lost. */
  silenceMs?: number;
  /** Delay between reconnection attempts. */
  retryMs?: number;
  maxRetries?: number;
  now?: () => number;
}

const MESSAGES: Record<HeadsetStage, string> = {
  idle: 'Not connected.',
  opening: 'Opening the port.',
  waiting: 'Port open. Waiting for the first packets from the headset.',
  settling: 'Packets are arriving. Settle the sensor on your forehead and the clip on your ear.',
  streaming: 'Connected. The headset reports good contact.',
  lost: 'The headset stopped sending. Trying to reconnect.',
  reconnecting: 'Reconnecting to the headset.',
  failed: 'The headset could not be reached. Check that it is on and paired, then connect again.',
};

export class HeadsetLink {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private stopped = true;
  private watchdog: ReturnType<typeof setInterval> | undefined;
  private lastPacketAt = 0;
  private retries = 0;
  private t = 0;
  private status: HeadsetStatus = { stage: 'idle', poorSignal: null, packets: 0, rejected: 0, message: MESSAGES.idle };
  private readonly opts: Required<HeadsetOptions>;
  private readonly onDisconnect = (): void => { void this.lose(); };

  constructor(
    private readonly serial: SerialLike,
    private readonly onFrame: (f: EegFrame) => void,
    private readonly onStatus: (s: HeadsetStatus) => void,
    options: HeadsetOptions = {},
  ) {
    this.opts = { silenceMs: 6000, retryMs: 2000, maxRetries: 15, now: () => Date.now(), ...options };
  }

  get current(): HeadsetStatus {
    return this.status;
  }

  private set(patch: Partial<HeadsetStatus>): void {
    const stage = patch.stage ?? this.status.stage;
    this.status = { ...this.status, ...patch, message: patch.message ?? MESSAGES[stage] };
    this.onStatus(this.status);
  }

  /** Ask the browser for a port (shows its chooser; call from a click), then open it. */
  async choose(): Promise<void> {
    const port = await this.serial.requestPort({ allowedBluetoothServiceClassIds: [SPP_UUID] });
    await this.open(port);
  }

  async open(port: SerialPortLike): Promise<void> {
    this.stopped = false;
    this.set({ stage: 'opening', poorSignal: null });
    await port.open({ baudRate: BAUD });
    this.port = port;
    port.addEventListener('disconnect', this.onDisconnect);
    this.lastPacketAt = this.opts.now();
    this.retries = 0;
    this.set({ stage: 'waiting' });
    clearInterval(this.watchdog);
    this.watchdog = setInterval(() => {
      if (!this.stopped && ['waiting', 'settling', 'streaming'].includes(this.status.stage)
        && this.opts.now() - this.lastPacketAt > this.opts.silenceMs) {
        void this.lose();
      }
    }, Math.min(1000, this.opts.silenceMs / 2));
    void this.read(port);
  }

  private async read(port: SerialPortLike): Promise<void> {
    const parser = new ThinkGearParser();
    let attention = 0;
    let meditation = 0;
    let poorSignal = 200;
    if (!port.readable) return;
    const reader = port.readable.getReader();
    this.reader = reader;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done || this.stopped) break;
        const values = parser.push(value);
        if (values.length) this.lastPacketAt = this.opts.now();
        for (const v of values) {
          if (v.kind === 'attention') attention = v.value;
          else if (v.kind === 'meditation') meditation = v.value;
          else if (v.kind === 'poorSignal') {
            poorSignal = v.value;
            const stage = poorSignal === 0 ? 'streaming' : 'settling';
            if (stage !== this.status.stage || poorSignal !== this.status.poorSignal) this.set({ stage, poorSignal });
          } else if (v.kind === 'bands') {
            this.t += 1;
            this.set({ packets: this.status.packets + 1, rejected: parser.rejected });
            this.onFrame({ t: this.t, bands: v.value as BandPowers, attention, meditation, poorSignal });
          }
        }
      }
    } catch {
      if (!this.stopped) void this.lose();
    } finally {
      try { reader.releaseLock(); } catch { /* already released */ }
    }
  }

  /** The device went quiet or away: close what is left and try to reopen it. */
  private async lose(): Promise<void> {
    if (this.stopped || this.status.stage === 'lost' || this.status.stage === 'reconnecting') return;
    this.set({ stage: 'lost', poorSignal: null });
    const old = this.port;
    await this.release();
    this.retries = 0;
    while (!this.stopped && this.retries < this.opts.maxRetries) {
      this.retries += 1;
      await new Promise((r) => setTimeout(r, this.opts.retryMs));
      if (this.stopped) return;
      this.set({ stage: 'reconnecting', message: `Reconnecting to the headset, attempt ${this.retries} of ${this.opts.maxRetries}.` });
      try {
        const ports = await this.serial.getPorts();
        const again = ports.find((p) => p === old) ?? ports[0];
        if (again) { await this.open(again); return; }
      } catch {
        // Try again after the delay.
      }
    }
    if (!this.stopped) this.set({ stage: 'failed' });
  }

  private async release(): Promise<void> {
    clearInterval(this.watchdog);
    const port = this.port;
    const reader = this.reader;
    this.port = null;
    this.reader = null;
    port?.removeEventListener('disconnect', this.onDisconnect);
    try { await reader?.cancel(); } catch { /* already gone */ }
    try { await port?.close(); } catch { /* already closed */ }
  }

  stop(): void {
    this.stopped = true;
    void this.release();
    this.set({ stage: 'idle', poorSignal: null });
  }
}

/**
 * A stand-in for a paired MindWave: a serial port whose stream carries real
 * ThinkGear packets built from the simulator, cut into uneven chunks the way
 * a serial line delivers them. The first seconds walk the contact value from
 * 200 (off the head) to 0, as a headset does while it is put on. Used by the
 * app's "simulated headset" path and by the tests.
 */
export class SimulatedSerialPort extends EventTarget implements SerialPortLike {
  readable: ReadableStream<Uint8Array> | null = null;
  private timer: ReturnType<typeof setInterval> | undefined;
  private controller: ReadableStreamDefaultController<Uint8Array> | null = null;
  private second = 0;
  private readonly sim: EegSimulator;

  constructor(private readonly intervalMs = 1000, seed = 7, private readonly contact = [200, 200, 150, 80, 51, 26]) {
    super();
    this.sim = new EegSimulator(seed);
  }

  async open(): Promise<void> {
    if (this.readable) throw new DOMException('The port is already open.', 'InvalidStateError');
    this.readable = new ReadableStream<Uint8Array>({
      start: (c) => { this.controller = c; },
      cancel: () => { this.halt(); },
    });
    this.timer = setInterval(() => this.tick(), this.intervalMs);
  }

  private tick(): void {
    const f = this.sim.next();
    const poor = this.second < this.contact.length ? (this.contact[this.second] as number) : f.poorSignal;
    this.second += 1;
    const b = f.bands;
    const bands = [b.delta, b.theta, b.lowAlpha, b.highAlpha, b.lowBeta, b.highBeta, b.lowGamma, b.highGamma]
      .flatMap((v) => [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]);
    const raw = Array.from({ length: 8 }, (_, i) => encodePacket([0x80, 2, 0, (i * 37) & 0xff]));
    const main = encodePacket([0x02, poor, 0x04, f.attention, 0x05, f.meditation, 0x83, 24, ...bands]);
    const bytes = Uint8Array.from([...raw.flatMap((p) => [...p]), 0x00, ...main]);
    // Deliver in uneven pieces.
    for (let i = 0; i < bytes.length;) {
      const n = 3 + ((i * 7 + this.second) % 23);
      this.controller?.enqueue(bytes.slice(i, i + n));
      i += n;
    }
  }

  private halt(): void {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  async close(): Promise<void> {
    this.halt();
    try { this.controller?.close(); } catch { /* already closed */ }
    this.controller = null;
    this.readable = null;
  }

  /** Simulate the headset switching off: the stream errors and the port fires disconnect. */
  pull(): void {
    this.halt();
    try { this.controller?.error(new DOMException('The device has been lost.', 'NetworkError')); } catch { /* closed */ }
    this.controller = null;
    this.readable = null;
    this.dispatchEvent(new Event('disconnect'));
  }

  /** The contact sequence starts again after a reconnect. */
  resetContact(): void {
    this.second = 0;
  }
}

/** A navigator.serial stand-in that offers one simulated headset. */
export class SimulatedSerial implements SerialLike {
  readonly port: SimulatedSerialPort;
  private granted = false;
  available = true;

  constructor(intervalMs = 1000, seed = 7) {
    this.port = new SimulatedSerialPort(intervalMs, seed);
  }

  async requestPort(): Promise<SerialPortLike> {
    this.granted = true;
    return this.port;
  }

  async getPorts(): Promise<SerialPortLike[]> {
    return this.granted && this.available ? [this.port] : [];
  }
}
