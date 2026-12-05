/**
 * Painted stills of the living scene for covers and theme cards. Each album
 * is shown in the light of its mode: Focus in the morning, Relax at dusk,
 * Sleep at night.
 */
import { paintStill } from './LivingScene';

export const MODE_HOUR = { focus: 8.5, relax: 18.6, sleep: 23 };
/** Each theme card in the light its name gives it. */
export const THEME_HOUR = { forest: 6.9, ocean: 19.3, mountain: 9.5, desert: 18.2 };

/** CSS background for a cover: the still, over the old gradient while it paints or without WebGL. */
export function coverBackground(theme, mode, fallback, size = { width: 360, height: 220 }, hour) {
  const m = (mode || 'focus').toLowerCase();
  const url = typeof document === 'undefined' ? '' : paintStill(theme, { mode: m in MODE_HOUR ? m : 'focus', hour: hour ?? MODE_HOUR[m] ?? 9, ...size });
  return url ? `center / cover no-repeat url(${url}), ${fallback}` : fallback;
}
