/**
 * Every session so far as one cross-section of a tree: the first session at
 * the heart, each later one a band laid around it. A band's width follows the
 * time played; inside it, each minute is a fine ring, wider where the pulse
 * went deeper; its tone is the mode (Focus pale, Relax warm, Sleep deep).
 * Sessions from before minutes were kept are a plain band.
 */
import { useEffect, useRef } from 'react';
import { useData } from '../data/DataContext';
import { PRESETS } from '../engine/presets';

const MODE_TONE = { focus: [214, 232, 222], relax: [232, 196, 160], sleep: [150, 168, 214] };

export function HistoryRings({ theme, size = 300 }) {
  const ref = useRef(null);
  const { stats } = useData();
  const sessions = [...(stats?.recentSessions || [])].reverse();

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
    const rMax = size * 0.48;
    const pith = size * 0.035;
    const weights = sessions.map((s) => Math.sqrt(Math.max(60, s.durationSeconds || 60)));
    const total = weights.reduce((a, b) => a + b, 0) || 1;
    const span = rMax - pith;

    // The cut face of the wood: a soft disc, darker toward the bark.
    const face = g.createRadialGradient(cx, cy, 0, cx, cy, rMax);
    face.addColorStop(0, 'rgba(4,9,7,0.55)');
    face.addColorStop(1, 'rgba(4,9,7,0.35)');
    g.fillStyle = face;
    g.beginPath(); g.arc(cx, cy, sessions.length ? rMax : size * 0.2, 0, Math.PI * 2); g.fill();
    g.fillStyle = theme.colors.accent;
    g.beginPath(); g.arc(cx, cy, pith * 0.5, 0, Math.PI * 2); g.fill();

    let r = pith;
    sessions.forEach((s, i) => {
      const band = (weights[i] / total) * span;
      const tone = MODE_TONE[s.presetName] || MODE_TONE.focus;
      const minutes = s.rings && s.rings.length ? s.rings : [{ depth: 1, signal: 0.5 }];
      const unit = band / minutes.reduce((a, m) => a + 0.5 + Math.min(1.6, m.depth), 0);
      let rr = r;
      minutes.forEach((m, j) => {
        const w = unit * (0.5 + Math.min(1.6, m.depth));
        const a = 0.22 + 0.4 * (m.signal ?? 0.5);
        // Fine grain: thin lines every two pixels across the minute, a little wavy, like cut wood.
        for (let off = 0.8; off < w; off += 2.1) {
          g.strokeStyle = `rgba(${tone.join(',')},${a * (0.55 + 0.45 * Math.sin((off / w) * Math.PI))})`;
          g.lineWidth = 0.9;
          g.beginPath();
          for (let k = 0; k <= 120; k++) {
            const t = (k / 120) * Math.PI * 2;
            const wob = 0.7 * Math.sin(t * 3 + i * 1.3 + j * 0.2) + 0.45 * Math.sin(t * 5 + i * 0.7) + 0.25 * Math.sin(t * 11 + off);
            const rad = rr + off + wob * Math.min(1, (rr + off) / 40);
            const px = cx + rad * Math.cos(t);
            const py = cy + rad * Math.sin(t);
            if (k === 0) g.moveTo(px, py); else g.lineTo(px, py);
          }
          g.closePath();
          g.stroke();
        }
        rr += w;
      });
      // The dark latewood line that closes each session.
      g.strokeStyle = `rgba(${tone.join(',')},0.85)`;
      g.lineWidth = 1.4;
      g.beginPath(); g.arc(cx, cy, r + band, 0, Math.PI * 2); g.stroke();
      r += band;
    });
  }, [stats, size, theme]); // eslint-disable-line react-hooks/exhaustive-deps

  const minutes = Math.round((stats?.totalSeconds || 0) / 60);
  const latest = sessions[sessions.length - 1];
  const label = sessions.length
    ? `${sessions.length} ${sessions.length === 1 ? 'session' : 'sessions'}, ${minutes} minutes in all. The newest, ${PRESETS[latest.presetName]?.name || 'a session'}, is the outer band.`
    : 'No sessions yet.';
  return <canvas ref={ref} role="img" aria-label={label} style={{ width: size, height: size, display: 'block' }} />;
}
