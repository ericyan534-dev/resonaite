/**
 * A session's growth rings: one ring for each minute played, laid down as
 * the session runs. A ring's width is how deep the pulse went that minute;
 * its tone is where the signal sat (lighter for higher). The ring being
 * grown fills around the circle as the minute passes, and a thin arc
 * outside marks the whole round.
 */
import { useEffect, useRef } from 'react';

function hexRgb(h) {
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
}

export function GrowthRings({ theme, rings, current, progress, size = 260 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = size * dpr;
    c.height = size * dpr;
    const g = c.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);
    const cx = size / 2;
    const cy = size / 2;
    const r0 = size * 0.27;
    const rMax = size * 0.44;
    const all = current ? [...rings, current] : rings;
    const span = rMax - r0;
    const unit = span / Math.max(6, all.length + 1.5);
    const lo = hexRgb(theme.colors.accentSoft);
    const hi = hexRgb(theme.colors.accent);

    // Heartwood: dark enough for the clock to read on, with a fine grain and the pith at its centre.
    const heart = g.createRadialGradient(cx, cy, 0, cx, cy, r0);
    heart.addColorStop(0, `${theme.colors.bg3}f2`);
    heart.addColorStop(1, `${theme.colors.bg1}f2`);
    g.fillStyle = heart;
    g.beginPath();
    g.arc(cx, cy, r0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.035)';
    g.lineWidth = 1;
    for (let rr = 6; rr < r0 - 2; rr += 5) {
      g.beginPath();
      g.arc(cx + Math.sin(rr) * 0.6, cy, rr, 0, Math.PI * 2);
      g.stroke();
    }

    let r = r0;
    all.forEach((ring, i) => {
      const w = unit * (0.45 + 1.1 * Math.min(1.6, ring.depth));
      const t = Math.min(1, Math.max(0, ring.signal));
      const col = lo.map((v, k) => Math.round(v + (hi[k] - v) * t));
      const isCurrent = current && i === all.length - 1;
      const end = isCurrent ? Math.max(0.02, ring.fraction) * Math.PI * 2 : Math.PI * 2;
      g.strokeStyle = `rgba(${col.join(',')},${0.35 + 0.5 * t})`;
      g.lineWidth = Math.max(1, w - 0.8);
      g.beginPath();
      // A slight wobble, fixed per ring, so the rings read as grown rather than drawn.
      const steps = Math.max(8, Math.ceil(end / 0.05));
      for (let j = 0; j <= steps; j++) {
        const a = (end * j) / steps;
        const wob = 0.9 * Math.sin(a * 3 + i * 1.7) + 0.6 * Math.sin(a * 7 + i * 0.9);
        const rr = r + w / 2 + wob;
        const px = cx + rr * Math.cos(a - Math.PI / 2);
        const py = cy + rr * Math.sin(a - Math.PI / 2);
        if (j === 0) g.moveTo(px, py); else g.lineTo(px, py);
      }
      if (!isCurrent) g.closePath();
      g.stroke();
      r += w;
    });

    // The whole round.
    g.strokeStyle = theme.colors.glassBorder;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(cx, cy, size * 0.47, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = theme.colors.accent;
    g.lineCap = 'round';
    g.beginPath();
    g.arc(cx, cy, size * 0.47, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
    g.stroke();
  }, [rings, current, progress, size, theme]);

  return <canvas ref={ref} aria-hidden="true" style={{ width: size, height: size, display: 'block' }} />;
}
