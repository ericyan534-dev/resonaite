import { describe, expect, it } from 'vitest';
import { parseRange, sliceStream } from './range';

describe('parseRange', () => {
  it('reads open, closed and suffix ranges', () => {
    expect(parseRange('bytes=0-', 100)).toEqual({ start: 0, end: 99 });
    expect(parseRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 });
    expect(parseRange('bytes=90-500', 100)).toEqual({ start: 90, end: 99 });
    expect(parseRange('bytes=-10', 100)).toEqual({ start: 90, end: 99 });
  });

  it('serves the whole file for no header, malformed or multi-range headers', () => {
    expect(parseRange(null, 100)).toBeNull();
    expect(parseRange('bytes=-', 100)).toBeNull();
    expect(parseRange('bytes=0-1,5-6', 100)).toBeNull();
    expect(parseRange('items=0-1', 100)).toBeNull();
  });

  it('flags ranges outside the file', () => {
    expect(parseRange('bytes=100-', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=20-10', 100)).toBe('unsatisfiable');
    expect(parseRange('bytes=-0', 100)).toBe('unsatisfiable');
  });
});

describe('sliceStream', () => {
  async function collect(s: ReadableStream<Uint8Array>): Promise<number[]> {
    const out: number[] = [];
    const r = s.getReader();
    for (;;) {
      const { value, done } = await r.read();
      if (done) return out;
      out.push(...value);
    }
  }
  function chunks(sizes: number[]): ReadableStream<Uint8Array> {
    let n = 0;
    const parts = sizes.map((len) => Uint8Array.from({ length: len }, () => n++));
    return new ReadableStream({ start(c) { parts.forEach((p) => c.enqueue(p)); c.close(); } });
  }

  it('returns exactly the requested bytes across chunk boundaries', async () => {
    expect(await collect(sliceStream(chunks([4, 4, 4]), 3, 9))).toEqual([3, 4, 5, 6, 7, 8, 9]);
    expect(await collect(sliceStream(chunks([10]), 0, 0))).toEqual([0]);
    expect(await collect(sliceStream(chunks([3, 3]), 5, 5))).toEqual([5]);
  });
});
