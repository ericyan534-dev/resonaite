import { describe, expect, it } from 'vitest';
import { frameNeed, sceneDrive } from './drive';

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

describe('frameNeed: the place is still when nothing sounds', () => {
  const rest = { moving: true, listen: false, travelling: false, settling: false, changed: false };
  it('sleeps when paused and nothing is changing', () => {
    expect(frameNeed(rest)).toBe('sleep');
  });
  it('animates only while music sounds and Moving scenes is on', () => {
    expect(frameNeed({ ...rest, listen: true })).toBe('animate');
    expect(frameNeed({ ...rest, listen: true, moving: false })).toBe('sleep');
  });
  it('finishes a camera glide or a dying swell, then stops', () => {
    expect(frameNeed({ ...rest, travelling: true })).toBe('animate');
    expect(frameNeed({ ...rest, settling: true })).toBe('animate');
    expect(frameNeed({ ...rest, changed: true })).toBe('draw');
  });
});
