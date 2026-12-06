import { describe, expect, it } from 'vitest';
import { restLine, roundsLine } from './sessionWords';

describe('the end of a session in words', () => {
  it('never reads as a failed score', () => {
    expect(roundsLine({ early: true, rounds: 0 }, 4)).toBe('Stopped during the first of 4 rounds.');
    expect(roundsLine({ early: true, rounds: 2 }, 4)).toBe('2 of 4 rounds finished before you stopped.');
    expect(roundsLine({ early: false, rounds: 4 }, 4)).toBe('All 4 rounds finished.');
  });
  it('says the time plainly', () => {
    expect(restLine(31)).toBe('31 seconds');
    expect(restLine(70)).toBe('One minute');
    expect(restLine(25 * 60)).toBe('25 minutes');
  });
});
