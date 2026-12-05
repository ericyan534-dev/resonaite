/**
 * The player's tide: a strip of water whose level rises and falls with the
 * swing the engine is applying (slowed to a quarter of the pulse rate, as in
 * the scenes), with a surface that roughens as the music gets louder. Flat
 * when the engine is off, bypassed or paused; drawn once under reduced motion.
 */
import { useEffect, useRef } from 'react';
import { useEngine, useControl } from '../audio/EngineContext';
import { usePrefersReducedMotion } from '../ui/hooks';
import { readAudio } from '../scene/signals';
import { fit, vizStats } from '../scene/vizStats';

const record = vizStats('tide');

export function TideLine({ theme, playing, className = 'r-tide', title }) {
  const ref = useRef(null);
  const engine = useEngine();
  const { applied } = useControl();
  const reduced = usePrefersReducedMotion();
  const live = useRef({});
  live.current = {
    playing,
    on: engine.active && !engine.bypass,
    pulseHz: engine.preset.rateHz / 4,
    bed: applied.bed,
    accent: theme.colors.accent,
    soft: theme.colors.accentSoft,
    line: theme.colors.glassBorder,
  };

  useEffect(() => {
    const c = ref.current;
    const buf = new Float32Array(4096);
    const lvl = new Float32Array(1024);
    const s = { phase: 0, swell: 0, level: 0, last: performance.now(), key: '' };
    let raf = 0;
    const frame = (now) => {
      raf = requestAnimationFrame(frame);
      const L = live.current;
      const active = L.playing && L.on;
      if (document.hidden) { s.last = now; return; }
      // Moving only while music plays; otherwise one frame per change of state.
      const key = `${L.playing}|${L.on}|${c.clientWidth}`;
      if ((!L.playing || reduced) && s.key === key) { s.last = now; return; }
      const dt = Math.min(0.1, (now - s.last) / 1000);
      if (L.playing && !reduced && now - s.last < 33) return;
      s.last = now;
      const t0 = performance.now();
      let target = 0;
      let levelTarget = 0;
      if (L.playing) {
        const a = readAudio(engine.live.current, L.bed, buf, lvl);
        target = L.on ? Math.min(1.4, a.swingDb / 2.5) : 0;
        levelTarget = a.level;
      }
      const k = reduced ? 1 : 1 - Math.exp(-dt / 0.3);
      s.swell += (target - s.swell) * k;
      s.level += (levelTarget - s.level) * k;
      if (active && !reduced) s.phase += 2 * Math.PI * L.pulseHz * dt;

      const { g, w, h } = fit(c);
      g.clearRect(0, 0, w, h);
      const rest = h * 0.55;
      // The rest line: where the water sits with no swing.
      g.strokeStyle = L.line;
      g.lineWidth = 1;
      g.setLineDash([2, 3]);
      g.beginPath(); g.moveTo(0, rest); g.lineTo(w, rest); g.stroke();
      g.setLineDash([]);
      const lift = Math.sin(s.phase) * s.swell * h * 0.28;
      const rough = 0.6 + s.level * 2.4;
      g.beginPath();
      g.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) {
        const y = rest - lift + Math.sin(x * 0.35 - s.phase * 1.7) * rough * (0.4 + s.swell) + Math.sin(x * 0.13 + s.phase * 0.6) * rough * 0.5;
        g.lineTo(x, y);
      }
      g.lineTo(w, h);
      g.closePath();
      const grad = g.createLinearGradient(0, rest - h * 0.3, 0, h);
      grad.addColorStop(0, L.accent);
      grad.addColorStop(1, `${L.soft}22`);
      g.globalAlpha = L.playing ? 0.85 : 0.35;
      g.fillStyle = grad;
      g.fill();
      g.globalAlpha = 1;
      record(performance.now() - t0);
      s.key = key;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [engine.live, reduced]);

  return <canvas ref={ref} className={className} aria-hidden="true" title={title} />;
}
