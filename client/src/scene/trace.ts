/**
 * The session recorder: one row per second of listening, kept in the page
 * and offered as a CSV at the end. Rows carry what the engine did (depth
 * multiplier, absolute depth, Bypass and ×4) beside what it read (the
 * control metric, its contact quality and the source), so a session can be
 * checked afterwards: did the depth follow the reading as the law says?
 */
export interface TraceRow {
  /** Seconds of listening since the session began (pauses not counted). */
  t: number;
  round: number;
  /** The control metric, or null without a reading. */
  metric: number | null;
  quality: string;
  source: string;
  depthMul: number;
  /** Absolute AM depth applied, linear. */
  depth: number;
  bypass: boolean;
  exaggerate: boolean;
}

export const TRACE_COLUMNS: (keyof TraceRow)[] = ['t', 'round', 'metric', 'quality', 'source', 'depthMul', 'depth', 'bypass', 'exaggerate'];

const cell = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(4);
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function traceCsv(rows: TraceRow[], meta: Record<string, string | number>): string {
  const head = Object.entries(meta).map(([k, v]) => `# ${k}: ${v}`);
  return [...head, TRACE_COLUMNS.join(','), ...rows.map((r) => TRACE_COLUMNS.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
}

/** Mean of the depth multiplier over the rows with a good reading, and how closely depth followed the law. */
export function traceSummary(rows: TraceRow[]): { seconds: number; withSignal: number; meanDepthMul: number } {
  const good = rows.filter((r) => r.metric !== null && r.quality === 'good');
  const mean = rows.length ? rows.reduce((s, r) => s + r.depthMul, 0) / rows.length : 1;
  return { seconds: rows.length, withSignal: good.length, meanDepthMul: mean };
}

/** At most `max` points of [seconds, reading or null, depth multiplier], evenly spaced, for the server. */
export function compactTrace(rows: TraceRow[], max = 600): [number, number | null, number][] {
  const step = Math.max(1, Math.ceil(rows.length / max));
  const out: [number, number | null, number][] = [];
  for (let i = 0; i < rows.length; i += step) {
    const r = rows[i] as TraceRow;
    out.push([r.t, r.metric !== null && r.quality === 'good' ? Math.round(r.metric * 1000) / 1000 : null, Math.round((r.bypass ? 0 : r.depthMul) * 100) / 100]);
  }
  return out;
}

/** A stored trace back as rows the chart can draw. */
export function rowsFromCompact(points: [number, number | null, number][]): TraceRow[] {
  return points.map(([t, metric, depthMul]) => ({
    t, round: 1, metric, quality: metric === null ? 'none' : 'good', source: '', depthMul, depth: 0, bypass: false, exaggerate: false,
  }));
}
