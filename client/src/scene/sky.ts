/**
 * Light for the living scenes. The sky follows the listener's clock, each
 * world grades it in its own way (the forest's green-blue air, the coast's
 * sea haze, the mountains' thin cold air, the desert's dust), and the session
 * mode tints it (Focus clear and cool, Relax warm and low, Sleep dim).
 * Pure functions, so the stills, the tests and the animated scene agree.
 */
export type Rgb = [number, number, number];
export type ModeId = 'focus' | 'relax' | 'sleep';
export type WorldId = 'forest' | 'ocean' | 'mountain' | 'desert';

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb;
const scale = (a: Rgb, k: number): Rgb => a.map((v) => v * k) as Rgb;

// The colour script through a day: [hour, sky top, horizon, scattered light].
const DAY: [number, Rgb, Rgb, Rgb][] = [
  [0, hex('#070d1a'), hex('#1b2738'), hex('#26344a')],
  [4.5, hex('#0b1326'), hex('#2a2a40'), hex('#3a3048')],
  [5.6, hex('#1c2a4a'), hex('#7a5a68'), hex('#c07a60')],
  [6.6, hex('#3a5a86'), hex('#e8a878'), hex('#ffb070')],
  [8, hex('#5a8cc0'), hex('#d8e4e4'), hex('#ffe0b0')],
  [12.5, hex('#4a86c0'), hex('#d0e6f0'), hex('#fff4dc')],
  [16.5, hex('#5a82b0'), hex('#e8d8b8'), hex('#ffd8a0')],
  [18.2, hex('#4a5a88'), hex('#f0a070'), hex('#ff9a58')],
  [19.2, hex('#2a2e52'), hex('#c86a58'), hex('#e07050')],
  [20.3, hex('#121a34'), hex('#4a3a50'), hex('#6a4a5a')],
  [24, hex('#070d1a'), hex('#1b2738'), hex('#26344a')],
];

// Each world's air: a tint toward its own colour and how much haze it holds.
const WORLD_GRADE: Record<WorldId, { tint: Rgb; amount: number; glow: number }> = {
  forest: { tint: hex('#7fae9a'), amount: 0.12, glow: 0.9 },
  ocean: { tint: hex('#6fa8c0'), amount: 0.16, glow: 1.0 },
  mountain: { tint: hex('#a8b8d8'), amount: 0.1, glow: 0.8 },
  desert: { tint: hex('#e0a070'), amount: 0.2, glow: 1.15 },
};

/** The moon takes a little of each world's air. */
const MOON: Record<WorldId, string> = { forest: '#e2ecf0', ocean: '#d8e8f4', mountain: '#eef2fa', desert: '#f2e4cc' };

const MODE_TINT: Record<ModeId, { tint: Rgb; amount: number; dim: number }> = {
  focus: { tint: hex('#9fd3e6'), amount: 0.08, dim: 1.0 },
  relax: { tint: hex('#e8a978'), amount: 0.14, dim: 0.9 },
  sleep: { tint: hex('#243052'), amount: 0.35, dim: 0.66 },
};

export interface Light {
  top: Rgb;
  horizon: Rgb;
  /** The colour of light scattered around the sun or moon and along the horizon below it. */
  glow: Rgb;
  /** Sun or moon position in scene units (x 0..1, y 0..1 from the horizon up). */
  body: [number, number];
  bodyColor: Rgb;
  /** 0 at night, 1 at noon. */
  daylight: number;
  /** 1 at sunrise and sunset, 0 at noon and at night: how warm and low the light is. */
  warmth: number;
}

export function lightAt(hour: number, mode: ModeId, world: WorldId = 'forest'): Light {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < DAY.length - 2 && DAY[i + 1]![0] <= h) i++;
  const [h0, t0, z0, g0] = DAY[i]!;
  const [h1, t1, z1, g1] = DAY[i + 1]!;
  const u = (h - h0) / (h1 - h0);
  let top = mix(t0, t1, u);
  let horizon = mix(z0, z1, u);
  let glow = mix(g0, g1, u);

  const w = WORLD_GRADE[world];
  // Each world's air colours the night more than the day, so the four nights differ.
  const sunUpEarly = h >= 6 && h <= 20;
  const nightBoost = sunUpEarly ? 1 : 2.4;
  top = mix(top, scale(w.tint, sunUpEarly ? 1 : 0.32), w.amount * 0.5 * nightBoost);
  horizon = mix(horizon, scale(w.tint, sunUpEarly ? 1 : 0.42), w.amount * nightBoost);
  const m = MODE_TINT[mode];
  top = scale(mix(top, m.tint, m.amount), m.dim);
  horizon = scale(mix(horizon, m.tint, m.amount), m.dim);

  // The sun crosses from 6:00 to 20:00; the moon takes the night.
  const sunUp = h >= 6 && h <= 20;
  const p = sunUp ? (h - 6) / 14 : ((h + 4) % 24) / 10;
  const arc = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
  const daylight = sunUp ? Math.min(1, arc * 1.3) : 0;
  const warmth = sunUp ? Math.pow(1 - arc, 2.2) : 0;
  // Scattered light is strong by day, faint and cool by moonlight.
  glow = scale(glow, (sunUp ? 0.45 + 0.35 * (1 - arc) : 0.18) * w.glow * m.dim);
  return {
    top, horizon, glow,
    body: [0.14 + 0.72 * p, 0.12 + 0.62 * arc],
    bodyColor: sunUp ? mix(hex('#ffc890'), hex('#fffaf0'), arc) : hex(MOON[world]),
    daylight,
    warmth,
  };
}

/** Theme colours for the land rows, from the app's theme object. */
export function landFrom(colors: { bg1: string; bg2: string; bg3: string; bg4: string; accent: string; accentSoft: string }): {
  far: Rgb; mid: Rgb; near: Rgb; accent: Rgb; water: Rgb;
} {
  return {
    far: mix(hex(colors.bg4), hex(colors.accentSoft), 0.4),
    mid: mix(hex(colors.bg4), hex(colors.bg3), 0.3),
    near: scale(hex(colors.bg3), 0.75),
    accent: hex(colors.accent),
    water: mix(hex(colors.bg2), hex(colors.accentSoft), 0.2),
  };
}
