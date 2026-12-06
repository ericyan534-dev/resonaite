import { curveAt } from '../control/law';
import type { ControlLawSpec } from '../engine/presets';
import type { ModulationSpectrum } from '../engine/analysis';
import { BAND_NAMES, type BandPowers } from '../signal/thinkgear';

/** Colours of the display; the app sets them from the current theme. */
export interface Palette {
  bg: string;
  grid: string;
  axis: string;
  label: string;
  trace: string;
  traceFill: string;
  dim: string;
  marker: string;
  alert: string;
}

let palette: Palette = {
  bg: '#060f08', grid: 'rgba(149,213,178,0.10)', axis: 'rgba(149,213,178,0.25)', label: 'rgba(232,245,233,0.72)',
  trace: '#95D5B2', traceFill: 'rgba(149,213,178,0.16)', dim: 'rgba(232,245,233,0.38)', marker: '#f0c674', alert: '#ff8a70',
};

export function setPalette(p: Palette): void {
  palette = p;
}

const colours = (): Palette => palette;

// 14 px: the app's floor for reading text holds on the charts too.
const FONT = '500 14px "IBM Plex Sans", system-ui, sans-serif';


/** A canvas that tracks its CSS size and device pixel ratio. */
export class Scope {
  readonly el: HTMLCanvasElement;
  readonly g: CanvasRenderingContext2D;
  w = 0;
  h = 0;

  private readonly observer: ResizeObserver;

  /** onResize runs after a resize has cleared the canvas, so a still scope can redraw. */
  constructor(el: HTMLCanvasElement, onResize?: () => void) {
    this.el = el;
    const g = el.getContext('2d');
    if (!g) throw new Error('Canvas 2D is not available');
    this.g = g;
    this.observer = new ResizeObserver(() => { this.fit(); onResize?.(); });
    this.observer.observe(el);
    this.fit();
  }

  dispose(): void {
    this.observer.disconnect();
  }

  private fit(): void {
    const r = this.el.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(1, Math.round(r.width));
    this.h = Math.max(1, Math.round(r.height));
    this.el.width = this.w * dpr;
    this.el.height = this.h * dpr;
    this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** The scopes are drawn straight onto the landscape: no panel behind them. */
  clear(): void {
    this.g.clearRect(0, 0, this.w, this.h);
  }
}

/** Plot area inside a scope, leaving room for axis labels. */
interface Frame { x0: number; y0: number; x1: number; y1: number }
const inset = (s: Scope, left = 52, bottom = 26, top = 10, right = 12): Frame =>
  ({ x0: left, y0: top, x1: s.w - right, y1: s.h - bottom });

function gridY(s: Scope, f: Frame, values: number[], toY: (v: number) => number, fmt: (v: number) => string): void {
  const g = s.g;
  const c = colours();
  g.font = FONT;
  g.textAlign = 'right';
  g.textBaseline = 'middle';
  for (const v of values) {
    const y = Math.round(toY(v)) + 0.5;
    g.strokeStyle = c.grid;
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(f.x0, y); g.lineTo(f.x1, y); g.stroke();
    g.fillStyle = c.label;
    shadowed(g); g.fillText(fmt(v), f.x0 - 6, y); g.shadowBlur = 0;
  }
}

function gridX(s: Scope, f: Frame, values: number[], toX: (v: number) => number, fmt: (v: number) => string): void {
  const g = s.g;
  const c = colours();
  g.font = FONT;
  g.textAlign = 'center';
  g.textBaseline = 'top';
  for (const v of values) {
    const x = Math.round(toX(v)) + 0.5;
    g.strokeStyle = c.grid;
    g.beginPath(); g.moveTo(x, f.y0); g.lineTo(x, f.y1); g.stroke();
    g.fillStyle = c.label;
    shadowed(g); g.fillText(fmt(v), x, f.y1 + 6); g.shadowBlur = 0;
  }
}

/** A text label with the landscape's own dark behind it, so it reads over water or sky. */
function shadowed(g: CanvasRenderingContext2D): void {
  g.shadowColor = 'rgba(2,6,4,0.9)';
  g.shadowBlur = 4;
}

/**
 * Band gain the engine applies over the last 0.68 s, in dB relative to the
 * original music: 20·log10(1 + W + D·lfo(t)).
 */
export function drawGain(s: Scope, mod: Float32Array, bed: number, live: boolean): void {
  s.clear();
  const f = inset(s);
  // The scale grows with ×4 so the trace is never clipped.
  let peak = 0;
  for (let i = 0; i < mod.length; i += 32) peak = Math.max(peak, 1 + bed + (live ? (mod[i] as number) : 0));
  const top = Math.max(4, Math.ceil(20 * Math.log10(Math.max(peak, 1e-4))));
  const toY = (db: number): number => f.y1 - (db / top) * (f.y1 - f.y0);
  gridY(s, f, top > 4 ? [0, 2, 4, 6, 8].filter((v) => v <= top) : [0, 1, 2, 3, 4], toY, (v) => `${v} dB`);
  const g = s.g;
  const c = colours();
  g.strokeStyle = live ? c.trace : c.dim;
  g.lineWidth = 1.5;
  g.beginPath();
  const n = mod.length;
  const cols = Math.max(2, Math.floor(f.x1 - f.x0));
  for (let i = 0; i <= cols; i++) {
    const k = Math.min(n - 1, Math.floor((i / cols) * (n - 1)));
    const gain = Math.max(1e-4, 1 + bed + (live ? (mod[k] as number) : 0));
    const y = toY(Math.min(top, Math.max(0, 20 * Math.log10(gain))));
    if (i === 0) g.moveTo(f.x0 + i, y); else g.lineTo(f.x0 + i, y);
  }
  g.stroke();
  g.fillStyle = c.label;
  g.font = FONT;
  g.textAlign = 'left';
  g.textBaseline = 'top';
  g.fillText('0.68 s window', f.x0 + 4, f.y1 + 6);
}

/** Modulation spectrum of the band, music alone against the engine's output. */
export function drawSpectrum(s: Scope, before: ModulationSpectrum | null, after: ModulationSpectrum | null, rateHz: number): void {
  s.clear();
  const f = inset(s, 58, 26, 10, 30);
  const fMax = 30;
  const toX = (hz: number): number => f.x0 + (hz / fMax) * (f.x1 - f.x0);
  // Scale to the engine's line; the music's own movement is clipped at the top.
  let peak = 0.02;
  if (after) {
    for (let k = Math.ceil(1 / after.binHz); k * after.binHz <= fMax && k < after.index.length; k++) peak = Math.max(peak, after.index[k] as number);
  }
  const top = Math.ceil(peak * 1.3 * 100) / 100;
  const toY = (m: number): number => f.y1 - (Math.min(m, top) / top) * (f.y1 - f.y0);
  const steps = [0, top / 2, top];
  gridY(s, f, steps, toY, (v) => `${(v * 100).toFixed(v * 100 < 10 && v > 0 ? 1 : 0)} %`);
  gridX(s, f, [0, 5, 10, 15, 20, 25, 30], toX, (v) => (v === 30 ? '30 Hz' : `${v}`));

  const g = s.g;
  const c = colours();
  const x = Math.round(toX(rateHz)) + 0.5;
  g.strokeStyle = c.marker;
  g.setLineDash([3, 3]);
  g.beginPath(); g.moveTo(x, f.y0); g.lineTo(x, f.y1); g.stroke();
  g.setLineDash([]);

  const line = (sp: ModulationSpectrum, stroke: string, fill: string | null): void => {
    g.beginPath();
    const k0 = Math.ceil(0.5 / sp.binHz);
    g.moveTo(toX(k0 * sp.binHz), f.y1);
    for (let k = k0; k * sp.binHz <= fMax && k < sp.index.length; k++) g.lineTo(toX(k * sp.binHz), toY(sp.index[k] as number));
    if (fill) {
      g.lineTo(toX(fMax), f.y1);
      g.closePath();
      g.fillStyle = fill;
      g.fill();
    }
    g.strokeStyle = stroke;
    g.lineWidth = 1.5;
    g.stroke();
  };
  if (after) line(after, c.trace, c.traceFill);
  if (before) { g.globalAlpha = 0.7; line(before, c.dim, null); g.globalAlpha = 1; }
}

const BAND_SYMBOLS: Record<(typeof BAND_NAMES)[number], string> = {
  delta: 'δ', theta: 'θ', lowAlpha: 'α low', highAlpha: 'α high', lowBeta: 'β low', highBeta: 'β high', lowGamma: 'γ low', highGamma: 'γ high',
};

/** The eight NeuroSky bands, each as a share of the total. */
export function drawBands(s: Scope, shares: BandPowers | null, highlight: Set<string>): void {
  s.clear();
  const f = inset(s, 52, 42, 10, 8);
  const top = 0.6;
  const toY = (v: number): number => f.y1 - (Math.min(v, top) / top) * (f.y1 - f.y0);
  gridY(s, f, [0, 0.2, 0.4, 0.6], toY, (v) => `${Math.round(v * 100)} %`);
  const g = s.g;
  const c = colours();
  const slot = (f.x1 - f.x0) / BAND_NAMES.length;
  g.font = FONT;
  g.textAlign = 'center';
  BAND_NAMES.forEach((name: (typeof BAND_NAMES)[number], i: number) => {
    const cx = f.x0 + slot * (i + 0.5);
    const bw = Math.min(28, slot * 0.6);
    if (shares) {
      const v = shares[name];
      g.fillStyle = highlight.has(name) ? c.trace : c.dim;
      g.fillRect(cx - bw / 2, toY(v), bw, f.y1 - toY(v));
    }
    g.fillStyle = c.label;
    g.textBaseline = 'top';
    const [a, b] = BAND_SYMBOLS[name].split(' ');
    g.fillText(a ?? '', cx, f.y1 + 5);
    if (b) g.fillText(b, cx, f.y1 + 21);
  });
}

/** The control law: metric in, depth multiplier out, with the dead band and the live point. */
export function drawLaw(s: Scope, spec: ControlLawSpec, held: number | null, depthMul: number, hold: boolean): void {
  s.clear();
  const f = inset(s, 52, 26, 10, 16);
  const [lo, hi] = spec.range;
  const toX = (x: number): number => f.x0 + ((x - lo) / (hi - lo)) * (f.x1 - f.x0);
  const toY = (m: number): number => f.y1 - (m / 2) * (f.y1 - f.y0);
  gridY(s, f, [0, 0.5, 1, 1.5, 2], toY, (v) => `×${v}`);
  const ticks: number[] = [];
  const step = (hi - lo) / 5;
  for (let k = 0; k <= 5; k++) ticks.push(lo + step * k);
  gridX(s, f, ticks, toX, (v) => v.toFixed(2));

  const g = s.g;
  const c = colours();
  if (held !== null) {
    g.fillStyle = c.grid;
    const a = toX(Math.max(lo, held - spec.hysteresis));
    const b = toX(Math.min(hi, held + spec.hysteresis));
    g.fillRect(a, f.y0, b - a, f.y1 - f.y0);
  }
  g.strokeStyle = c.trace;
  g.lineWidth = 2;
  g.beginPath();
  const cols = Math.floor(f.x1 - f.x0);
  for (let i = 0; i <= cols; i++) {
    const x = lo + ((hi - lo) * i) / cols;
    const y = toY(curveAt(spec, x).depthMul);
    if (i === 0) g.moveTo(f.x0 + i, y); else g.lineTo(f.x0 + i, y);
  }
  g.stroke();
  if (held !== null) {
    const x = toX(Math.min(hi, Math.max(lo, held)));
    g.strokeStyle = hold ? c.alert : c.marker;
    g.lineWidth = 2;
    g.beginPath(); g.arc(x, toY(depthMul), 6, 0, Math.PI * 2); g.stroke();
    g.fillStyle = hold ? c.alert : c.marker;
    g.beginPath(); g.arc(x, toY(curveAt(spec, held).depthMul), 3, 0, Math.PI * 2); g.fill();
  }
}
