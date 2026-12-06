/**
 * Live views of what the engine is doing, drawn on canvas:
 *   GainScope      the band gain applied over the last 0.68 s, in dB
 *   PulseScope     the pulse measured in the sound (after ÷ before band envelopes)
 *   LawPlot        the control law with the dead band and the live point
 *   BandBars       the eight band powers as shares of the total
 *   Readouts       rate, depth, band swing, bed and noise, with units
 */
import { useEffect, useRef, useState } from 'react';
import { Scope, drawGain, drawSpectrum, drawLaw, drawBands, setPalette } from '../display/scopes';
import { envelopeRatio, modulationAt, modulationSpectrum, swingDbFromIndex } from '../engine/analysis';
import { bandSwingDb } from '../control/law';
import { ENVELOPE_HISTORY } from '../audio/live';
import { useEngine, useControl } from '../audio/EngineContext';
import { usePrefersReducedMotion } from '../ui/hooks';

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Scope colours from the app theme. */
export function paletteFor(theme) {
  const [r, g, b] = hexToRgb(theme.colors.accent);
  const [tr, tg, tb] = hexToRgb(theme.colors.text.startsWith('#') ? theme.colors.text : '#e8f5e9');
  return {
    bg: theme.colors.bg1,
    grid: `rgba(${r},${g},${b},0.10)`,
    axis: `rgba(${r},${g},${b},0.25)`,
    label: `rgba(${tr},${tg},${tb},0.75)`,
    trace: theme.colors.accent,
    traceFill: `rgba(${r},${g},${b},0.16)`,
    dim: `rgba(${tr},${tg},${tb},0.35)`,
    marker: '#f0c674',
    alert: '#ff8a70',
  };
}

function useScope(draw, deps, intervalMs, idle = false) {
  const ref = useRef(null);
  const scope = useRef(null);
  const drawRef = useRef(draw);
  drawRef.current = draw;
  useEffect(() => {
    const sc = new Scope(ref.current, () => drawRef.current(sc));
    scope.current = sc;
    return () => { sc.dispose(); scope.current = null; };
  }, []);
  useEffect(() => {
    let raf = 0;
    let last = -Infinity;
    // While nothing sounds the scope draws its resting frame once and stops asking for frames.
    const loop = (ts) => {
      if (document.hidden) { raf = requestAnimationFrame(loop); return; }
      if (!idle) raf = requestAnimationFrame(loop);
      if (ts - last < intervalMs) return;
      last = ts;
      if (scope.current) drawRef.current(scope.current);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, idle]);
  return ref;
}

const modBuf = new Float32Array(32768);

export function GainScope({ height = 120, playing = false, onReadout }) {
  const engine = useEngine();
  const { applied } = useControl();
  const reduced = usePrefersReducedMotion();
  const appliedRef = useRef(applied);
  appliedRef.current = applied;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const lastReadout = useRef(0);
  const ref = useScope((s) => {
    const live = engine.live.current;
    const on = Boolean(live) && playingRef.current && live.playback.sounding;
    if (on) live.modAnalyser.getFloatTimeDomainData(modBuf); else modBuf.fill(0);
    drawGain(s, modBuf, appliedRef.current.bed, on);
    const now = performance.now();
    if (onReadout && now - lastReadout.current > 250) {
      lastReadout.current = now;
      const playing = on;
      let lo = Infinity;
      let hi = -Infinity;
      for (let i = 0; i < modBuf.length; i += 16) {
        const g = 20 * Math.log10(Math.max(1e-4, 1 + appliedRef.current.bed + (playing ? modBuf[i] : 0)));
        lo = Math.min(lo, g); hi = Math.max(hi, g);
      }
      onReadout(playing ? { lo, hi } : null);
    }
  }, [engine.ready], reduced ? 250 : 33, !engine.sounding);
  return <canvas ref={ref} aria-hidden="true" style={{ width: '100%', height, display: 'block' }} />;
}

const envA = new Float64Array(ENVELOPE_HISTORY);
const envB = new Float64Array(ENVELOPE_HISTORY);
const ratioBuf = new Float64Array(ENVELOPE_HISTORY);

function averaged(prev, next) {
  if (!prev || prev.index.length !== next.index.length) return next;
  for (let k = 0; k < next.index.length; k++) {
    const p = prev.index[k];
    const n = next.index[k];
    next.index[k] = Math.sqrt(0.7 * p * p + 0.3 * n * n);
  }
  return next;
}

export function PulseScope({ height = 120, onReadout }) {
  const engine = useEngine();
  const { applied } = useControl();
  const reduced = usePrefersReducedMotion();
  const specs = useRef({ before: null, after: null, at: 0, key: '' });
  // Read through refs so the drawing loop and the canvas survive every control step.
  const presetRef = useRef(engine.preset);
  presetRef.current = engine.preset;
  const appliedRef = useRef(applied);
  appliedRef.current = applied;
  const ref = useScope((s) => {
    const live = engine.live.current;
    const p = presetRef.current;
    const a = appliedRef.current;
    const key = `${p.id}|${a.depth > 0 ? Math.round(a.depth * 50) : 0}|${a.bed > 0}`;
    if (specs.current.key !== key) { specs.current = { ...specs.current, before: null, after: null, key }; }
    const now = performance.now();
    if (live && live.playback.sounding && live.after.filled >= 512 && now - specs.current.at > (reduced ? 1000 : 250)) {
      specs.current.at = now;
      live.before.read(envA);
      live.after.read(envB);
      specs.current.before = averaged(specs.current.before, modulationSpectrum(envA, live.envelopeRate, 2048));
      specs.current.after = averaged(specs.current.after, modulationSpectrum(envelopeRatio(envB, envA, ratioBuf), live.envelopeRate, 2048));
      const half = Math.max(1, p.rateHz * p.organic.jitter + 0.5);
      onReadout?.({
        engine: modulationAt(specs.current.after, p.rateHz, half),
        music: modulationAt(specs.current.before, p.rateHz, half),
      });
    }
    // At rest the last spectrum stays drawn, but the readout says nothing is being measured.
    if (live && !live.playback.sounding && specs.current.at !== -1) { specs.current.at = -1; onReadout?.(null); }
    drawSpectrum(s, specs.current.before, specs.current.after, p.rateHz);
  }, [engine.ready], reduced ? 250 : 66, !engine.sounding);
  return <canvas ref={ref} aria-hidden="true" style={{ width: '100%', height, display: 'block' }} />;
}

export function LawPlot({ height = 120, hold = false }) {
  const engine = useEngine();
  const { controller } = useControl();
  const c = useRef(controller);
  c.current = controller;
  const presetRef = useRef(engine.preset);
  presetRef.current = engine.preset;
  const holdRef = useRef(hold);
  holdRef.current = hold;
  const ref = useScope((s) => drawLaw(s, presetRef.current.control, c.current.held, c.current.depthMul, holdRef.current), [controller, hold, engine.preset], 200, true);
  return <canvas ref={ref} aria-hidden="true" style={{ width: '100%', height, display: 'block' }} />;
}

const BANDS_FOR = {
  engagement: new Set(['theta', 'lowAlpha', 'highAlpha', 'lowBeta', 'highBeta']),
  alphaShare: new Set(['lowAlpha', 'highAlpha']),
  meditation: new Set(),
};

export function BandBars({ shares, height = 120 }) {
  const engine = useEngine();
  const sh = useRef(shares);
  sh.current = shares;
  const presetRef = useRef(engine.preset);
  presetRef.current = engine.preset;
  const ref = useScope((s) => drawBands(s, sh.current, BANDS_FOR[presetRef.current.control.metric]), [shares, engine.preset], 250, true);
  return <canvas ref={ref} aria-hidden="true" style={{ width: '100%', height, display: 'block' }} />;
}

const fmtDb = (v, unit = 'dB') => `${v.toFixed(1).replace('-', '−')} ${unit}`;

/** Rate, depth, swing, bed and noise as they are set right now. */
export function Readouts({ theme, compact = false }) {
  const engine = useEngine();
  const { applied, targets } = useControl();
  const off = !engine.active || engine.bypass;
  const items = [
    ['Rate', `${engine.preset.rateHz.toFixed(1)} Hz`],
    ['Depth', off ? 'off' : `${(applied.depth * 100).toFixed(1)} %`],
    ['Band swing', off ? '0.0 dB' : `${bandSwingDb(20 * Math.log10(Math.max(applied.bed, 1e-6)), applied.depth).toFixed(1)} dB`],
    ['Bed', off ? 'off' : fmtDb(20 * Math.log10(applied.bed))],
    ['Noise', off ? 'off' : fmtDb(targets.noiseDb, 'dBFS')],
  ];
  return (
    <dl className="r-readouts" style={{ gridTemplateColumns: compact ? 'repeat(3, 1fr)' : 'repeat(5, 1fr)' }}>
      {items.map(([k, v]) => (
        <div key={k}>
          <dt style={{ color: theme.colors.textDim }}>{k}</dt>
          <dd style={{ color: theme.colors.text }}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One-line description of the measured pulse, for a panel header. */
export function usePulseReadout() {
  const [r, setR] = useState(null);
  const text = r ? `engine ${(r.engine * 100).toFixed(1)} % (${swingDbFromIndex(r.engine).toFixed(1)} dB), music ${(r.music * 100).toFixed(1)} %` : 'measured while music plays';
  return [text, setR];
}

export { setPalette };
