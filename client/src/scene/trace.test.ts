import { describe, expect, it } from 'vitest';
import { compactTrace, rowsFromCompact, traceCsv, traceSummary, type TraceRow } from './trace';

const row = (t: number, metric: number | null, depthMul: number): TraceRow => ({
  t, round: 1, metric, quality: metric === null ? 'none' : 'good', source: 'Simulation, live', depthMul, depth: 0.06 * depthMul, bypass: false, exaggerate: false,
});

describe('the session recorder', () => {
  it('writes a CSV with a header, one row per second, and quotes text with commas', () => {
    const csv = traceCsv([row(1, 0.5, 1), row(2, null, 1.2)], { mode: 'Focus', started: '2026-12-06T10:00:00Z' });
    const lines = csv.trim().split('\n');
    expect(lines[0]).toBe('# mode: Focus');
    expect(lines[2]).toBe('t,round,metric,quality,source,depthMul,depth,bypass,exaggerate');
    expect(lines[3]).toBe('1,1,0.5000,good,"Simulation, live",1,0.0600,0,0');
    expect(lines[4]?.split(',')[2]).toBe('');
  });

  it('summarises the time with a reading and the mean depth', () => {
    const s = traceSummary([row(1, 0.5, 1), row(2, null, 1.5), row(3, 0.4, 2)]);
    expect(s).toEqual({ seconds: 3, withSignal: 2, meanDepthMul: 1.5 });
  });
});

describe('the stored trace', () => {
  it('keeps at most 600 evenly spaced points and comes back as chart rows', () => {
    const rows = Array.from({ length: 1500 }, (_, i) => row(i + 1, i % 2 ? 0.5 : null, 1.25));
    const c = compactTrace(rows);
    expect(c.length).toBeLessThanOrEqual(600);
    expect(c[0]).toEqual([1, null, 1.25]);
    const back = rowsFromCompact(c);
    expect(back[1]?.metric).toBe(0.5);
    expect(back[0]?.quality).toBe('none');
  });
});
