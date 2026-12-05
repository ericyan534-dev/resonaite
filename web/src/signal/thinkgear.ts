/**
 * ThinkGear serial protocol parser (NeuroSky MindWave, TGAM).
 *
 * A packet is [0xAA][0xAA][pLength][payload x pLength][checksum], where
 * checksum = ~(sum of payload bytes) & 0xFF and pLength is at most 169.
 * Payload rows are [code][value] for codes below 0x80 and
 * [code][vLength][value x vLength] for codes 0x80 and above.
 *
 * Ported from server/eeg-bridge.js, with the raw-sample row decoded
 * instead of skipped.
 */

export const BAND_NAMES = [
  'delta', 'theta', 'lowAlpha', 'highAlpha', 'lowBeta', 'highBeta', 'lowGamma', 'highGamma',
] as const;
export type BandName = (typeof BAND_NAMES)[number];
export type BandPowers = Record<BandName, number>;

export type ThinkGearValue =
  | { kind: 'poorSignal'; value: number }
  | { kind: 'attention'; value: number }
  | { kind: 'meditation'; value: number }
  | { kind: 'blink'; value: number }
  | { kind: 'raw'; value: number }
  | { kind: 'bands'; value: BandPowers };

const SYNC = 0xaa;
const MAX_PAYLOAD = 169;

/** Decode one verified payload into its values. Unknown codes are skipped. */
export function parsePayload(data: Uint8Array): ThinkGearValue[] {
  const out: ThinkGearValue[] = [];
  let i = 0;
  while (i < data.length) {
    const code = data[i++] as number;
    if (code === 0x55) continue; // EXCODE prefix byte
    if (code < 0x80) {
      if (i >= data.length) break;
      const v = data[i++] as number;
      if (code === 0x02) out.push({ kind: 'poorSignal', value: v });
      else if (code === 0x04) out.push({ kind: 'attention', value: v });
      else if (code === 0x05) out.push({ kind: 'meditation', value: v });
      else if (code === 0x16) out.push({ kind: 'blink', value: v });
      continue;
    }
    if (i >= data.length) break;
    const len = data[i++] as number;
    if (i + len > data.length) break;
    if (code === 0x80 && len === 2) {
      const hi = data[i] as number;
      const lo = data[i + 1] as number;
      let raw = (hi << 8) | lo;
      if (raw >= 0x8000) raw -= 0x10000;
      out.push({ kind: 'raw', value: raw });
    } else if (code === 0x83 && len === 24) {
      const bands = {} as BandPowers;
      BAND_NAMES.forEach((name, j) => {
        const o = i + j * 3;
        bands[name] = ((data[o] as number) << 16) | ((data[o + 1] as number) << 8) | (data[o + 2] as number);
      });
      out.push({ kind: 'bands', value: bands });
    }
    i += len;
  }
  return out;
}

export function checksum(payload: Uint8Array): number {
  let sum = 0;
  for (const b of payload) sum += b;
  return ~sum & 0xff;
}

/**
 * Streaming parser: feed it chunks as they arrive from the serial port, in
 * any split, and it returns the values of every complete, valid packet.
 */
export class ThinkGearParser {
  private buf: Uint8Array = new Uint8Array(0);
  /** Packets dropped for a bad checksum or length, for the connection readout. */
  public rejected = 0;

  push(chunk: Uint8Array): ThinkGearValue[] {
    const merged = new Uint8Array(this.buf.length + chunk.length);
    merged.set(this.buf);
    merged.set(chunk, this.buf.length);
    let b = merged;
    const out: ThinkGearValue[] = [];

    for (;;) {
      let sync = -1;
      for (let i = 0; i + 1 < b.length; i++) {
        if (b[i] === SYNC && b[i + 1] === SYNC) { sync = i; break; }
      }
      if (sync === -1) {
        // Keep a trailing 0xAA: it may be the first half of the next sync pair.
        b = b.length > 0 && b[b.length - 1] === SYNC ? b.slice(b.length - 1) : new Uint8Array(0);
        break;
      }
      b = b.slice(sync);
      // Several 0xAA in a row: the last two before a length byte are the sync.
      let p = 2;
      while (p < b.length && b[p] === SYNC) p++;
      if (p >= b.length) break;
      const len = b[p] as number;
      if (len > MAX_PAYLOAD) { this.rejected++; b = b.slice(p); continue; }
      if (b.length < p + 1 + len + 1) break;
      const payload = b.slice(p + 1, p + 1 + len);
      const sum = b[p + 1 + len] as number;
      if (checksum(payload) === sum) out.push(...parsePayload(payload));
      else this.rejected++;
      b = b.slice(p + 2 + len);
    }
    this.buf = b;
    return out;
  }
}

/** Build a valid packet around a payload. Used by tests and the recorder. */
export function encodePacket(payload: number[]): Uint8Array {
  const p = Uint8Array.from(payload);
  return Uint8Array.from([SYNC, SYNC, p.length, ...p, checksum(p)]);
}
