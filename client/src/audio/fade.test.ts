import { describe, expect, it } from 'vitest';
import { endFadeSeconds, endVolume } from './fade';

describe('the end of a session', () => {
  it('fades for a minute and a half in sleep, a few seconds otherwise', () => {
    expect(endFadeSeconds('sleep')).toBe(90);
    expect(endFadeSeconds('focus')).toBe(8);
  });
  it('holds full volume until the fade, then falls to nothing at the end', () => {
    expect(endVolume(120, 90)).toBe(1);
    expect(endVolume(45, 90)).toBeCloseTo(0.5);
    expect(endVolume(0, 90)).toBe(0);
  });
});
