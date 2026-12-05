/**
 * The band-power ring drawn around the session timer: eight NeuroSky bands,
 * each bar scaled to the largest, from whichever signal source is active.
 */
import { useRef, useEffect, useCallback } from 'react';

const BAND_COLORS = {
  delta: '#7986cb', theta: '#4db6ac', lowAlpha: '#81c784', highAlpha: '#aed581',
  lowBeta: '#ffb74d', highBeta: '#ff8a65', lowGamma: '#f06292', highGamma: '#ba68c8',
};

// ─── Radial Band Power Ring ─────────────────────────────
export function BandPowerRing({ bands, size = 220, theme }) {
  const canvasRef = useRef(null);
  const prevBandsRef = useRef(null);
  const animRef = useRef(null);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = size * dpr;
    canvas.width = w;
    canvas.height = w;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, size, size);

    const cx = size / 2;
    const cy = size / 2;
    const innerR = size * 0.38; // Just outside the timer ring
    const maxBarLen = size * 0.12;
    const bandKeys = Object.keys(BAND_COLORS);
    const angleStep = (Math.PI * 2) / bandKeys.length;
    const barWidth = 6;

    // Normalize band powers relative to max
    const values = bandKeys.map(k => Math.max(bands[k] || 0, 0));
    const maxVal = Math.max(...values, 1);

    // Smooth transition from previous values
    const prev = prevBandsRef.current || values;
    const smoothed = values.map((v, i) => prev[i] + (v - prev[i]) * 0.3);
    prevBandsRef.current = smoothed;

    bandKeys.forEach((key, i) => {
      const angle = -Math.PI / 2 + i * angleStep; // Start from top
      const norm = smoothed[i] / maxVal;
      const barLen = maxBarLen * Math.max(norm, 0.05);

      const x1 = cx + innerR * Math.cos(angle);
      const y1 = cy + innerR * Math.sin(angle);
      const x2 = cx + (innerR + barLen) * Math.cos(angle);
      const y2 = cy + (innerR + barLen) * Math.sin(angle);

      // Glow
      ctx.save();
      ctx.shadowColor = BAND_COLORS[key];
      ctx.shadowBlur = 6;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = BAND_COLORS[key];
      ctx.lineWidth = barWidth;
      ctx.lineCap = 'round';
      ctx.globalAlpha = 0.6 + 0.4 * norm;
      ctx.stroke();
      ctx.restore();

      // Label (tiny, at end of bar)
      const labelR = innerR + maxBarLen + 8;
      const lx = cx + labelR * Math.cos(angle);
      const ly = cy + labelR * Math.sin(angle);
      ctx.font = '500 12px "IBM Plex Sans", system-ui, sans-serif';
      ctx.fillStyle = BAND_COLORS[key];
      ctx.globalAlpha = 0.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Abbreviated labels
      const labels = { delta: 'δ', theta: 'θ', lowAlpha: 'α', highAlpha: 'α+', lowBeta: 'β', highBeta: 'β+', lowGamma: 'γ', highGamma: 'γ+' };
      ctx.fillText(labels[key], lx, ly);
      ctx.globalAlpha = 1;
    });
  }, [bands, size]);

  useEffect(() => {
    draw();
  }, [draw]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ width: size, height: size, position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none' }}
    />
  );
}
