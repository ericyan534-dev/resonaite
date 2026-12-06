/**
 * The end-of-session chart, drawn as a shore: the reading runs along the top
 * as a thin line (with the band where the law holds the preset shaded), and
 * the depth of the pulse fills the bottom as water, ×1 at the dashed mark.
 * Each second the session played is one step; rounds are marked.
 */
import { useEffect, useRef } from 'react';
import { fit } from '../scene/vizStats';

const FONT = '14px "IBM Plex Sans", system-ui, sans-serif';

export function SessionTrace({ rows, spec, theme, height = 180 }) {
  const ref = useRef(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return undefined;
    const draw = () => {
      const { g, w, h } = fit(c);
      g.clearRect(0, 0, w, h);
      if (!rows.length) return;
      const [lo, hi] = spec.range;
      const n = rows.length;
      const left = 4;
      const right = w - 4;
      const xOf = (i) => left + ((right - left) * i) / Math.max(1, n - 1);
      const top = 8;
      const mid = h * 0.46;
      const bottom = h - 24;
      const yMetric = (x) => mid - ((Math.min(hi, Math.max(lo, x)) - lo) / (hi - lo)) * (mid - top);
      const maxMul = Math.max(2, ...rows.map((r) => r.depthMul));
      const yDepth = (m) => bottom - (m / maxMul) * (bottom - mid - 10);

      // Where the law holds the preset: between the first and last anchors.
      const a = spec.anchors;
      const y1 = yMetric(a[a.length - 1].x);
      const y0 = yMetric(a[0].x);
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(left, y1, right - left, y0 - y1);

      // Rounds.
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.lineWidth = 1;
      for (let i = 1; i < n; i++) {
        if (rows[i].round !== rows[i - 1].round) {
          g.beginPath(); g.moveTo(xOf(i), top); g.lineTo(xOf(i), bottom); g.stroke();
        }
      }

      // The water: depth multiplier.
      const grad = g.createLinearGradient(0, mid, 0, bottom);
      grad.addColorStop(0, theme.colors.accent);
      grad.addColorStop(1, `${theme.colors.accentSoft}10`);
      g.beginPath();
      g.moveTo(xOf(0), bottom);
      rows.forEach((r, i) => g.lineTo(xOf(i), yDepth(r.bypass ? 0 : r.depthMul)));
      g.lineTo(xOf(n - 1), bottom);
      g.closePath();
      g.globalAlpha = 0.55;
      g.fillStyle = grad;
      g.fill();
      g.globalAlpha = 1;
      g.setLineDash([3, 4]);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.beginPath(); g.moveTo(left, yDepth(1)); g.lineTo(right, yDepth(1)); g.stroke();
      g.setLineDash([]);

      // The reading, with gaps where there was none.
      g.strokeStyle = theme.colors.text;
      g.lineWidth = 1.5;
      g.beginPath();
      let pen = false;
      rows.forEach((r, i) => {
        if (r.metric === null || r.quality !== 'good') { pen = false; return; }
        const y = yMetric(r.metric);
        if (pen) g.lineTo(xOf(i), y); else g.moveTo(xOf(i), y);
        pen = true;
      });
      g.stroke();

      // Minutes along the bottom.
      g.font = FONT;
      g.fillStyle = theme.colors.textDim;
      g.textBaseline = 'alphabetic';
      const minutes = rows[n - 1].t / 60;
      const step = minutes > 40 ? 10 : minutes > 12 ? 5 : minutes > 4 ? 1 : 0.5;
      for (let m = 0; m <= minutes + 1e-6; m += step) {
        const i = rows.findIndex((r) => r.t >= m * 60);
        if (i < 0) break;
        const x = xOf(i);
        g.textAlign = i === 0 ? 'left' : 'center';
        g.fillText(m === 0 ? '0' : `${m} min`, Math.min(right - 24, x), h - 4);
      }
      g.textAlign = 'right';
      g.fillText('×1', right, yDepth(1) - 4);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(c);
    return () => ro.disconnect();
  }, [rows, spec, theme]);

  const withSignal = rows.filter((r) => r.metric !== null && r.quality === 'good').length;
  const label = `Chart of the session: ${rows.length} seconds, ${withSignal} with a reading. The line is ${spec.metricLabel.toLowerCase()}; the water below is the depth of the pulse.`;
  return <canvas ref={ref} className="r-trace" role="img" aria-label={label} style={{ height }} />;
}
