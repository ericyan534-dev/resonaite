/**
 * The last minute of signal as a meadow: one blade of grass per reading,
 * oldest on the left. A blade's height is the number the control law reads
 * (engagement, alpha share or meditation); its colour is what the law asked
 * of the pulse at that reading (brighter: deeper). Two marks on the left edge
 * show where the law is deepest and lightest. Readings taken with poor contact
 * are drawn as bare stalks in mist. The newest blades bend with the wind of
 * the current reading. Numbers stay in the line below.
 */
import { useEffect, useRef } from 'react';
import { useSignal } from '../signal/SignalContext';
import { useEngine } from '../audio/EngineContext';
import { deriveMetrics } from '../signal/metrics';
import { curveAt } from '../control/law';
import { PRESETS } from '../engine/presets';
import { usePrefersReducedMotion } from '../ui/hooks';
import { fit, vizStats } from '../scene/vizStats';

const record = vizStats('meadow');
const SLOTS = 60;

function hexRgb(h) {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}

/** Readings as { x, depthMul, poor } for a mode; exported for tests. */
export function bladesFor(history, mode, manualValue) {
  const spec = PRESETS[mode].control;
  return history.map((h) => {
    const x = manualValue ?? deriveMetrics({ bands: h.bands, meditation: h.meditation ?? 50 })[spec.metric];
    return { x, depthMul: curveAt(spec, x).depthMul, poor: (h.poor ?? 0) >= 51 };
  });
}

export function Meadow({ theme, height = 120 }) {
  const ref = useRef(null);
  const signal = useSignal();
  const engine = useEngine();
  const reduced = usePrefersReducedMotion();
  const mode = engine.mode;
  const spec = PRESETS[mode].control;
  const manual = signal.sourceId === 'manual' ? signal.manual[mode] : undefined;
  const history = manual !== undefined
    ? Array.from({ length: SLOTS }, () => ({ bands: null }))
    : signal.history;
  const blades = manual !== undefined
    ? history.map(() => ({ x: manual, depthMul: curveAt(spec, manual).depthMul, poor: false }))
    : bladesFor(history, mode);
  const live = useRef({});
  live.current = { blades, spec, poorNow: signal.quality !== 'good', colors: theme.colors };

  useEffect(() => {
    const c = ref.current;
    let raf = 0;
    let t = 0;
    let last = performance.now();
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || (!reduced && now - last < 40)) return;
      t += reduced ? 0 : (now - last) / 1000;
      last = now;
      const t0 = performance.now();
      const L = live.current;
      const { g, w, h } = fit(c);
      const [lo, hi] = L.spec.range;
      const yOf = (x) => h - 6 - ((Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * (h - 18);
      g.clearRect(0, 0, w, h);
      // Ground.
      g.fillStyle = `${L.colors.bg1}`;
      g.fillRect(0, h - 6, w, 6);
      // The law's two ends: deepest at or below the first anchor, lightest at or above the last.
      const a = L.spec.anchors;
      for (const x of [a[0].x, a[a.length - 1].x]) {
        const y = yOf(x);
        g.strokeStyle = L.colors.glassBorder;
        g.setLineDash([3, 4]);
        g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
        g.setLineDash([]);
      }
      const n = L.blades.length;
      const step = w / SLOTS;
      const dimC = hexRgb(L.colors.accentSoft);
      const brightC = hexRgb(L.colors.accent);
      const maxMul = Math.max(...a.map((p) => p.depthMul));
      const minMul = Math.min(...a.map((p) => p.depthMul));
      L.blades.forEach((b, i) => {
        const slot = SLOTS - n + i;
        const x0 = slot * step + step / 2;
        const top = yOf(b.x);
        const age = (n - 1 - i) / SLOTS;
        // Newer blades bend more with the wind; the newest carries the current reading's sway.
        const bend = reduced ? 0 : Math.sin(t * 1.6 + i * 0.5) * (3 + 5 * (1 - age));
        const u = maxMul > minMul ? (b.depthMul - minMul) / (maxMul - minMul) : 0.5;
        const col = dimC.map((v, k) => Math.round(v + (brightC[k] - v) * u));
        g.strokeStyle = b.poor ? L.colors.textDim : `rgb(${col.join(',')})`;
        g.globalAlpha = b.poor ? 0.35 : 0.55 + 0.45 * (1 - age);
        g.lineWidth = Math.max(1.5, step * 0.45);
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x0, h - 6);
        g.quadraticCurveTo(x0, (top + h) / 2, x0 + bend, top);
        g.stroke();
      });
      g.globalAlpha = 1;
      // Labels for the two marks, on a chip so the blades never hide them.
      g.font = '14px "IBM Plex Sans", system-ui, sans-serif';
      for (const [x, text] of [[a[0].x, `pulse deepens below ${a[0].x.toFixed(2)}`], [a[a.length - 1].x, `eases above ${a[a.length - 1].x.toFixed(2)}`]]) {
        const y = yOf(x);
        const tw = g.measureText(text).width + 10;
        g.fillStyle = L.colors.bg2;
        g.globalAlpha = 0.85;
        g.fillRect(w - tw - 4, y - 10, tw, 20);
        g.globalAlpha = 1;
        g.fillStyle = L.colors.text;
        g.fillText(text, w - tw + 1, y + 5);
      }
      if (L.poorNow) {
        const m = g.createLinearGradient(0, 0, 0, h);
        m.addColorStop(0, 'rgba(200,210,220,0.0)');
        m.addColorStop(1, 'rgba(200,210,220,0.28)');
        g.fillStyle = m;
        g.fillRect(0, 0, w, h);
      }
      record(performance.now() - t0);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [reduced]);

  const latest = blades.length ? blades[blades.length - 1] : null;
  return (
    <figure className="r-meadow">
      <canvas ref={ref} style={{ height }} aria-hidden="true" />
      <figcaption className="r-note">
        The last minute, one blade per reading: taller is higher {spec.metricLabel.toLowerCase()}, brighter asked for a deeper pulse.
        {latest ? ` Now ${latest.x.toFixed(2)}, depth ×${latest.depthMul.toFixed(2)} on the curve.` : ' Waiting for the first reading.'}
      </figcaption>
    </figure>
  );
}
