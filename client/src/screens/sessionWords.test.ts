import { describe, expect, it } from 'vitest';
import { restLine, roundsLine } from './sessionWords';

describe('the end of a session in words', () => {
  it('says what happened, and never counts a cut-short round as finished', () => {
    expect(roundsLine({ early: true, rounds: 0, seconds: 24, stoppedIn: 'break', round: 1 }, 4)).toBe('You stopped in the first break, 24 seconds in.');
    expect(roundsLine({ early: true, rounds: 0, seconds: 31, stoppedIn: 'round', round: 1 }, 4)).toBe('You stopped in the first round, 31 seconds in.');
    expect(roundsLine({ early: true, rounds: 2, seconds: 3000, stoppedIn: 'round', round: 3 }, 4)).toBe('2 of 4 rounds ran their full length; you stopped in the third, 50 minutes in.');
    expect(roundsLine({ early: false, rounds: 4, seconds: 6000 }, 4)).toBe('All 4 rounds ran their full length.');
  });
  it('says the time plainly', () => {
    expect(restLine(31)).toBe('31 seconds');
    expect(restLine(70)).toBe('One minute');
    expect(restLine(25 * 60)).toBe('25 minutes');
  });
});
