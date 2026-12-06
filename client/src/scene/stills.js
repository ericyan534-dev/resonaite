/**
 * Painted stills of the living scene for covers and theme cards. Each album
 * is shown in the light of its mode: Focus in the morning, Relax at dusk,
 * Sleep at night.
 */
import { plateURL } from './prints';
import { paintStill } from './LivingScene';

export const MODE_HOUR = { focus: 8.5, relax: 18.6, sleep: 23 };
/** Each theme card in the light its name gives it. */
export const THEME_HOUR = { forest: 6.9, ocean: 19.3, mountain: 9.5, desert: 18.2 };

/** CSS background for a cover: the still, over the old gradient while it paints or without WebGL. */
export function coverBackground(theme, mode, fallback, size = { width: 360, height: 220 }, hour) {
  if (typeof document !== 'undefined' && !document.documentElement.dataset.edition) {
    return `center / cover no-repeat url(${plateURL(theme.id, true)}), ${fallback}`;
  }
  const m = (mode || 'focus').toLowerCase();
  const url = typeof document === 'undefined' ? '' : paintStill(theme, { mode: m in MODE_HOUR ? m : 'focus', hour: hour ?? MODE_HOUR[m] ?? 9, ...size });
  return url ? `center / cover no-repeat url(${url}), ${fallback}` : fallback;
}

/**
 * Each album lives in a place of its own, so covers can be told apart:
 * Focus by the snow lake in the morning, Relax on the headland at dusk,
 * Sleep among the dunes at night.
 */
export const MODE_WORLD = { focus: 'mountain', relax: 'ocean', sleep: 'desert' };

export function albumCover(themes, mode, fallback, size = { width: 360, height: 360 }) {
  const m = (mode || 'focus').toLowerCase();
  const world = themes[MODE_WORLD[m] || 'forest'];
  return coverBackground(world, m, fallback, size);
}
