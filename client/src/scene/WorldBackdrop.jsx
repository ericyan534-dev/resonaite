/**
 * The world behind every screen: the app's background takes the colour of
 * the current sky (darkened so text keeps its contrast), and a still of the
 * theme's place at this hour lies low across the bottom, fading upward.
 * Both follow the clock, checked every five minutes.
 */
import { useEffect, useState } from 'react';
import { lightAt } from './sky';
import { hourNow, paintStill } from './LivingScene';

const toCss = (c, k = 1) => `rgb(${c.map((v) => Math.round(Math.min(1, v * k) * 255)).join(',')})`;
const mixHex = (rgb, hex, t) => {
  const h = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return rgb.map((v, i) => v * t + h[i] * (1 - t));
};

function useHour() {
  const [hour, setHour] = useState(() => hourNow());
  useEffect(() => {
    const id = window.setInterval(() => setHour(hourNow()), 5 * 60 * 1000);
    return () => window.clearInterval(id);
  }, []);
  return hour;
}

/** CSS custom properties and the page background for the current sky. */
export function useSky(theme) {
  const hour = useHour();
  const l = lightAt(hour, 'focus', theme.id);
  const top = mixHex(l.top, theme.colors.bg1, 0.28);
  const low = mixHex(l.horizon, theme.colors.bg1, 0.12);
  return {
    '--sky-top': toCss(l.top),
    '--sky-horizon': toCss(l.horizon),
    '--sky-glow': toCss(l.glow, 1.4),
    background: `linear-gradient(180deg, ${toCss(top)} 0%, ${theme.colors.bg1} 46%, ${toCss(low)} 100%)`,
  };
}

export function WorldBackdrop({ theme }) {
  const hour = useHour();
  const [url, setUrl] = useState('');
  useEffect(() => {
    // Painted after first paint, so it never delays the page.
    const id = window.setTimeout(() => setUrl(paintStill(theme, { mode: 'focus', hour: Math.round(hour * 4) / 4, width: 1280, height: 520, horizon: 0.42 })), 60);
    return () => window.clearTimeout(id);
  }, [theme, hour]);
  return <div className="r-world" aria-hidden="true" style={url ? { backgroundImage: `url(${url})` } : undefined} />;
}
