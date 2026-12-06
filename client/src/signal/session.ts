import { BAND_NAMES, type BandPowers } from './thinkgear';
import type { EegFrame } from './metrics';

/**
 * A band-power recording at one frame per second. Each row is
 * [poorSignal, attention, meditation, delta, theta, lowAlpha, highAlpha,
 *  lowBeta, highBeta, lowGamma, highGamma], the fields a MindWave reports.
 */
export interface SessionFile {
  format: 'resonaite-session/1';
  /** Shown on screen whenever this recording drives the engine. */
  label: string;
  /** How the recording was made, in one sentence. */
  provenance: string;
  createdAt: string;
  rateHz: 1;
  columns: string[];
  frames: number[][];
}

export const SESSION_COLUMNS = ['poorSignal', 'attention', 'meditation', ...BAND_NAMES];

export function frameToRow(f: EegFrame): number[] {
  return [f.poorSignal, f.attention, f.meditation, ...BAND_NAMES.map((n) => f.bands[n])];
}

export function parseSession(raw: unknown): SessionFile {
  if (typeof raw !== 'object' || raw === null) throw new Error('Session file is not an object');
  const s = raw as Partial<SessionFile>;
  if (s.format !== 'resonaite-session/1') throw new Error('Unknown session format');
  if (typeof s.label !== 'string' || !s.label) throw new Error('Session has no label');
  if (!Array.isArray(s.frames) || s.frames.length === 0) throw new Error('Session has no frames');
  for (const row of s.frames) {
    if (!Array.isArray(row) || row.length !== SESSION_COLUMNS.length || row.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
      throw new Error('Session frame has the wrong shape');
    }
  }
  return s as SessionFile;
}

export function rowToFrame(row: number[], t: number): EegFrame {
  const bands = {} as BandPowers;
  BAND_NAMES.forEach((n, i) => { bands[n] = row[3 + i] as number; });
  return { t, poorSignal: row[0] as number, attention: row[1] as number, meditation: row[2] as number, bands };
}
