/**
 * The end of a session fades instead of cutting off: a minute and a half
 * for sleep, so nothing jolts a listener who has drifted off, and a few
 * seconds otherwise.
 */
export function endFadeSeconds(mode: string): number {
  return mode === 'sleep' ? 90 : 8;
}

/** Volume for `left` seconds before the end: full until the fade starts, then down to nothing. */
export function endVolume(left: number, fade: number): number {
  if (left >= fade) return 1;
  return Math.max(0, left / fade);
}
