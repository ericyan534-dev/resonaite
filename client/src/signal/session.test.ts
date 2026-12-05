import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SESSION_COLUMNS, frameToRow, parseSession, rowToFrame } from './session';
import { EegSimulator } from './simulator';

describe('session files', () => {
  it('round-trips a frame through a row', () => {
    const f = new EegSimulator(9).next();
    expect(rowToFrame(frameToRow(f), f.t)).toEqual(f);
  });

  it('accepts the shipped recording and says what it is', () => {
    const raw = JSON.parse(readFileSync(new URL('../../public/sessions/simulated-01.json', import.meta.url), 'utf8'));
    const s = parseSession(raw);
    expect(s.label).toBe('Simulated session, recorded');
    expect(s.provenance).toMatch(/simulator/);
    expect(s.columns).toEqual(SESSION_COLUMNS);
    expect(s.frames.length).toBe(720);
  });

  it('rejects malformed files', () => {
    expect(() => parseSession(null)).toThrow();
    expect(() => parseSession({ format: 'other' })).toThrow();
    expect(() => parseSession({ format: 'resonaite-session/1', label: 'x', frames: [[1, 2]] })).toThrow();
  });
});
