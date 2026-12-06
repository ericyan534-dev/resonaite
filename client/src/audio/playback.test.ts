import { describe, expect, it, vi } from 'vitest';
import { IdleController, PlaybackMonitor } from './playback';

class FakeMedia extends EventTarget {
  paused = true;
  ended = false;
  play(): void { this.paused = false; this.ended = false; this.dispatchEvent(new Event('playing')); }
  pause(): void { this.paused = true; this.dispatchEvent(new Event('pause')); }
  end(): void { this.paused = true; this.ended = true; this.dispatchEvent(new Event('ended')); }
}

describe('PlaybackMonitor', () => {
  it('is sounding while any watched element plays, and says so once per change', () => {
    const m = new PlaybackMonitor();
    const a = new FakeMedia();
    const b = new FakeMedia();
    m.watch(a); m.watch(b);
    const seen: boolean[] = [];
    m.subscribe((s) => seen.push(s));
    a.play(); b.play();
    expect(m.sounding).toBe(true);
    a.pause();
    expect(m.sounding).toBe(true);
    b.end();
    expect(m.sounding).toBe(false);
    expect(seen).toEqual([true, false]);
  });

  it('counts an element that is already playing when it is watched', () => {
    const m = new PlaybackMonitor();
    const a = new FakeMedia();
    a.paused = false;
    m.watch(a);
    expect(m.sounding).toBe(true);
  });

  it('ignores a late "playing" from an element that has since paused', () => {
    const m = new PlaybackMonitor();
    const a = new FakeMedia();
    m.watch(a);
    a.dispatchEvent(new Event('playing'));
    expect(m.sounding).toBe(false);
  });
});

describe('IdleController', () => {
  const hooks = () => ({ silence: vi.fn(), wake: vi.fn(), stopLoop: vi.fn(), startLoop: vi.fn(), suspend: vi.fn(), resume: vi.fn() });

  it('silences at once and suspends after the grace', () => {
    vi.useFakeTimers();
    const h = hooks();
    const c = new IdleController(h, 1500);
    c.set(false);
    expect(h.silence).toHaveBeenCalledTimes(1);
    expect(h.suspend).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(h.stopLoop).toHaveBeenCalledTimes(1);
    expect(h.suspend).toHaveBeenCalledTimes(1);
    expect(c.isIdle).toBe(true);
    c.set(true);
    expect(h.resume).toHaveBeenCalledTimes(1);
    expect(h.startLoop).toHaveBeenCalledTimes(1);
    expect(h.wake).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it('does not suspend when the next piece starts within the grace', () => {
    vi.useFakeTimers();
    const h = hooks();
    const c = new IdleController(h, 1500);
    c.set(false);
    vi.advanceTimersByTime(800);
    c.set(true);
    vi.advanceTimersByTime(5000);
    expect(h.suspend).not.toHaveBeenCalled();
    expect(h.resume).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
