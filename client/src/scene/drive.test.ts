import { describe, expect, it } from 'vitest';
import { sceneDrive } from './drive';

const on = { playing: true, sounding: true, active: true, bypass: false, rateHz: 16 };

describe('sceneDrive', () => {
  it('rocks the water at a quarter of the pulse while music sounds', () => {
    expect(sceneDrive(on)).toEqual({ listen: true, pulseHz: 4 });
  });
  it('stops when the music is paused, even with a session open', () => {
    expect(sceneDrive({ ...on, sounding: false })).toEqual({ listen: false, pulseHz: 0 });
  });
  it('stops when the engine is off or bypassed', () => {
    expect(sceneDrive({ ...on, active: false }).pulseHz).toBe(0);
    expect(sceneDrive({ ...on, bypass: true }).pulseHz).toBe(0);
  });
  it('does not listen on a page with nothing loaded', () => {
    expect(sceneDrive({ ...on, playing: false })).toEqual({ listen: false, pulseHz: 0 });
  });
});
