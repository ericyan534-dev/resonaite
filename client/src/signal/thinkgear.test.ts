import { describe, expect, it } from 'vitest';
import { ThinkGearParser, checksum, encodePacket, parsePayload } from './thinkgear';

const bandsRow = (values: number[]): number[] => [
  0x83, 24, ...values.flatMap((v) => [(v >> 16) & 0xff, (v >> 8) & 0xff, v & 0xff]),
];

describe('checksum', () => {
  it('is the inverted low byte of the payload sum', () => {
    // Worked example from the NeuroSky protocol document: payload 02 20 01 7E 04 12 05 60 -> 0xE3
    expect(checksum(Uint8Array.from([0x02, 0x20, 0x01, 0x7e, 0x04, 0x12, 0x05, 0x60]))).toBe(0xe3);
  });
});

describe('parsePayload', () => {
  it('reads single-byte rows', () => {
    const v = parsePayload(Uint8Array.from([0x02, 0x00, 0x04, 0x37, 0x05, 0x50, 0x16, 0x40]));
    expect(v).toEqual([
      { kind: 'poorSignal', value: 0 },
      { kind: 'attention', value: 55 },
      { kind: 'meditation', value: 80 },
      { kind: 'blink', value: 64 },
    ]);
  });

  it('reads eight 24-bit band powers, big-endian', () => {
    const vals = [1, 256, 65536, 0xffffff, 12345, 678901, 42, 7];
    const [row] = parsePayload(Uint8Array.from(bandsRow(vals)));
    expect(row).toEqual({
      kind: 'bands',
      value: {
        delta: 1, theta: 256, lowAlpha: 65536, highAlpha: 0xffffff,
        lowBeta: 12345, highBeta: 678901, lowGamma: 42, highGamma: 7,
      },
    });
  });

  it('decodes a raw sample as signed 16-bit', () => {
    expect(parsePayload(Uint8Array.from([0x80, 2, 0xff, 0xfe]))).toEqual([{ kind: 'raw', value: -2 }]);
    expect(parsePayload(Uint8Array.from([0x80, 2, 0x01, 0x00]))).toEqual([{ kind: 'raw', value: 256 }]);
  });

  it('skips unknown extended rows by their length and stops on a truncated row', () => {
    const v = parsePayload(Uint8Array.from([0x90, 3, 1, 2, 3, 0x04, 10, 0x83, 24, 1, 2]));
    expect(v).toEqual([{ kind: 'attention', value: 10 }]);
  });
});

describe('ThinkGearParser', () => {
  const packet = encodePacket([0x02, 0x00, 0x04, 60, ...bandsRow([10, 20, 30, 40, 50, 60, 70, 80])]);

  it('parses a whole packet', () => {
    const v = new ThinkGearParser().push(packet);
    expect(v.map((x) => x.kind)).toEqual(['poorSignal', 'attention', 'bands']);
  });

  it('handles a packet split across every possible boundary', () => {
    for (let cut = 1; cut < packet.length; cut++) {
      const p = new ThinkGearParser();
      const a = p.push(packet.slice(0, cut));
      const b = p.push(packet.slice(cut));
      expect([...a, ...b].map((x) => x.kind)).toEqual(['poorSignal', 'attention', 'bands']);
    }
  });

  it('resynchronises after garbage and extra sync bytes', () => {
    const noisy = Uint8Array.from([0x12, 0xaa, 0x00, 0xaa, ...packet, 0x33]);
    const v = new ThinkGearParser().push(noisy);
    expect(v.map((x) => x.kind)).toEqual(['poorSignal', 'attention', 'bands']);
  });

  it('drops a packet with a bad checksum and keeps going', () => {
    const bad = packet.slice();
    bad[bad.length - 1] = (bad[bad.length - 1] as number) ^ 0xff;
    const small = encodePacket([0x05, 77]);
    const p = new ThinkGearParser();
    expect(p.push(Uint8Array.from([...bad, ...small]))).toEqual([{ kind: 'meditation', value: 77 }]);
    expect(p.rejected).toBe(1);
  });

  it('rejects an impossible length byte', () => {
    const p = new ThinkGearParser();
    const v = p.push(Uint8Array.from([0xaa, 0xaa, 200, 1, 2, 3, ...encodePacket([0x04, 5])]));
    expect(v).toEqual([{ kind: 'attention', value: 5 }]);
    expect(p.rejected).toBe(1);
  });
});
