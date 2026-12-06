import { describe, expect, it } from 'vitest';
import { frameNeed, placeBody, sceneDrive } from './drive';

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

describe('placeBody: the disc keeps out of the words', () => {
  it('leaves the sky alone off the session screens', () => {
    expect(placeBody([0.5, 0.6], false, false)).toEqual([0.5, 0.6]);
  });
  it('moves the disc to the far side on a wide session screen', () => {
    expect(placeBody([0.55, 0.6], false, true)).toEqual([0.88, 0.6]);
    expect(placeBody([0.3, 0.2], false, true)).toEqual([0.12, 0.2]);
  });
  it('sets it on the horizon at the edge on a phone', () => {
    const [x, y] = placeBody([0.6, 0.7], true, true);
    expect(x).toBe(0.92);
    expect(y).toBeLessThanOrEqual(0.03);
  });
});
