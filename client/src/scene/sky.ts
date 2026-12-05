/**
 * Light for the living scenes: the sky follows the listener's clock and is
 * tinted by the session mode (Focus clear and cool, Relax warm and low,
 * Sleep dim). Pure functions, so the stills and the tests agree with the
 * animated scene.
 */
export type Rgb = [number, number, number];
export type ModeId = 'focus' | 'relax' | 'sleep';

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as Rgb;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb;

// Sky colours through a day: [top, horizon] at each anchor hour.
const DAY: [number, Rgb, Rgb][] = [
  [0, hex('#0a1220'), hex('#1e2c3c')],
  [5, hex('#111a2e'), hex('#43334a')],
  [6.5, hex('#2b3f5c'), hex('#e0a072')],
  [9, hex('#5d8fb8'), hex('#cfe3e6')],
  [13, hex('#4f86b6'), hex('#d6e8ea')],
  [17, hex('#5a7aa0'), hex('#e8c08a')],
  [19, hex('#2e3554'), hex('#d27c5a')],
  [20.5, hex('#16203a'), hex('#4c3e52')],
  [24, hex('#0a1220'), hex('#1e2c3c')],
];

const MODE_TINT: Record<ModeId, { tint: Rgb; amount: number; dim: number }> = {
  focus: { tint: hex('#9fd3e6'), amount: 0.12, dim: 1.0 },
  relax: { tint: hex('#e8a978'), amount: 0.2, dim: 0.85 },
  sleep: { tint: hex('#243052'), amount: 0.4, dim: 0.62 },
};

export interface Light {
  top: Rgb;
  horizon: Rgb;
  /** Sun or moon position in scene units (x 0..1, y 0..1 from the bottom). */
  body: [number, number];
  bodyColor: Rgb;
  /** 0 at night, 1 at noon. */
  daylight: number;
}

export function lightAt(hour: number, mode: ModeId): Light {
  const h = ((hour % 24) + 24) % 24;
  let i = 0;
  while (i < DAY.length - 2 && DAY[i + 1]![0] <= h) i++;
  const [h0, t0, z0] = DAY[i]!;
  const [h1, t1, z1] = DAY[i + 1]!;
  const u = (h - h0) / (h1 - h0);
  let top = mix(t0, t1, u);
  let horizon = mix(z0, z1, u);
  const m = MODE_TINT[mode];
  top = mix(top, m.tint, m.amount).map((v) => v * m.dim) as Rgb;
  horizon = mix(horizon, m.tint, m.amount).map((v) => v * m.dim) as Rgb;

  // The sun crosses from 6:00 to 20:00; the moon takes the night.
  const sunUp = h >= 6 && h <= 20;
  const p = sunUp ? (h - 6) / 14 : ((h + 4) % 24) / 10;
  const arc = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI);
  const daylight = sunUp ? arc : 0;
  return {
    top, horizon,
    body: [0.12 + 0.76 * p, 0.42 + 0.45 * arc],
    bodyColor: sunUp ? mix(hex('#ffd9a0'), hex('#fff6e0'), arc) : hex('#dfe7f2'),
    daylight,
  };
}

/** Theme colours for the land layers, from the app's theme object. */
export function landFrom(colors: { bg1: string; bg2: string; bg3: string; bg4: string; accent: string; accentSoft: string }): {
  far: Rgb; mid: Rgb; near: Rgb; accent: Rgb; water: Rgb;
} {
  return {
    far: mix(hex(colors.bg4), hex(colors.accentSoft), 0.35),
    mid: hex(colors.bg4),
    near: hex(colors.bg3),
    accent: hex(colors.accent),
    water: mix(hex(colors.bg2), hex(colors.accentSoft), 0.25),
  };
}
