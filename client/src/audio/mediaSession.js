/**
 * The lock screen, the notification shade, keyboard media keys and headphone
 * buttons: what is playing, and play, pause, next and previous. Whichever
 * player is in charge (the main player, or a running session) calls this.
 */
import { useEffect } from 'react';
import { THEMES } from '../theme/themes';
import { plateURL } from '../scene/prints';
import { paintStill } from '../scene/LivingScene';
import { MODE_HOUR, MODE_WORLD } from '../scene/stills';

const artCache = new Map();

/** The place a mode lives in, painted square, as the artwork. */
function artworkFor(mode) {
  const m = ['focus', 'relax', 'sleep'].includes(mode) ? mode : 'focus';
  if (!document.documentElement.dataset.edition) return [{ src: plateURL(MODE_WORLD[m], true), sizes: '512x512', type: 'image/webp' }];
  if (!artCache.has(m)) {
    const url = paintStill(THEMES[MODE_WORLD[m]] || THEMES.forest, { mode: m, hour: MODE_HOUR[m], width: 512, height: 512 });
    const type = url ? url.slice(5, url.indexOf(';')) : '';
    artCache.set(m, url ? [{ src: url, sizes: '512x512', type }] : [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }]);
  }
  return artCache.get(m);
}

const ACTIONS = ['play', 'pause', 'stop', 'previoustrack', 'nexttrack', 'seekto', 'seekbackward', 'seekforward'];

/**
 * @param {boolean} active  whether this player is the one in charge
 * @param {{ title: string, artist?: string, album?: string, mode?: string } | null} track
 * @param {boolean} playing
 * @param {Partial<Record<string, (details: MediaSessionActionDetails) => void>>} handlers
 */
export function useMediaSession(active, track, playing, handlers) {
  const ms = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
  const key = track ? `${track.title}|${track.artist}|${track.album}|${track.mode}` : '';

  useEffect(() => {
    if (!ms || !active) return;
    ms.metadata = track
      ? new window.MediaMetadata({ title: track.title, artist: track.artist || '', album: track.album || 'Resonaite', artwork: artworkFor(track.mode) })
      : null;
  }, [ms, active, key]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!ms || !active) return;
    ms.playbackState = track ? (playing ? 'playing' : 'paused') : 'none';
  }, [ms, active, playing, track]);

  // Handlers change every render; the browser keeps whichever was set last.
  useEffect(() => {
    if (!ms || !active) return undefined;
    for (const a of ACTIONS) {
      try { ms.setActionHandler(a, handlers[a] || null); } catch { /* action not supported here */ }
    }
    return undefined;
  });

  useEffect(() => () => {
    if (!ms || !active) return;
    for (const a of ACTIONS) { try { ms.setActionHandler(a, null); } catch { /* unsupported */ } }
  }, [ms, active]);
}
