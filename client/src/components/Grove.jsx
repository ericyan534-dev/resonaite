/**
 * The library as a grove: every piece is a fir, grouped by mode, with pieces
 * made in Create in a stand of their own. A tree's height is the piece's
 * length; it is in leaf when the piece is saved to the library, a bare
 * outline when not, and lit at the tip when liked. The tree that is playing
 * sways with the swing the engine applies. Clicking a tree plays it; the
 * same pieces are listed below for keyboards and screen readers.
 */
import { useMemo, useRef, useState } from 'react';
import { useEngine, useControl } from '../audio/EngineContext';
import { useFrames, usePrefersReducedMotion } from '../ui/hooks';
import { readAudio } from '../scene/signals';
import { fit, vizStats } from '../scene/vizStats';

const record = vizStats('grove');
const STANDS = [
  { id: 'Focus', label: 'Focus' },
  { id: 'Relax', label: 'Relax' },
  { id: 'Sleep', label: 'Sleep' },
  { id: 'made', label: 'Made by you' },
];

/** Lay the trees out: returns stands with each tree's x, height and track. Exported for tests. */
export function layoutGrove(tracks, width, height) {
  const groups = STANDS.map((s) => ({ ...s, trees: tracks.filter((t) => (s.id === 'made' ? t.source === 'generated' : t.source !== 'generated' && t.moodCategory === s.id)) }))
    .filter((g) => g.trees.length);
  const total = groups.reduce((n, g) => n + g.trees.length, 0) + (groups.length - 1) * 1.5;
  const step = width / Math.max(1, total + 1);
  let x = step;
  const ground = height - 26;
  return groups.map((g) => {
    const startX = x;
    const trees = g.trees.map((t) => {
      const mins = (t.durationSeconds || 180) / 60;
      const h = Math.max(30, Math.min(ground - 16, 22 + (mins - 1.5) * 24));
      const tree = { track: t, x, h, w: Math.min(step * 1.25, h * 0.5), ground };
      x += step;
      return tree;
    });
    const out = { ...g, trees, startX, endX: x - step };
    x += step * 1.5;
    return out;
  });
}

function firPath(g, x, ground, h, w, sway) {
  // Four stacked tiers and a short trunk; the sway bends the tree more toward the tip.
  g.beginPath();
  g.rect(x - w * 0.04, ground - h * 0.12, w * 0.08, h * 0.12);
  for (let i = 0; i < 4; i++) {
    const base = ground - h * (0.1 + i * 0.2);
    const top = ground - h * (0.42 + i * 0.193);
    const half = w * 0.5 * (1 - i * 0.2);
    const sb = sway * ((base - ground) / -h) ** 2;
    const st = sway * ((top - ground) / -h) ** 2;
    g.moveTo(x - half + sb, base);
    g.lineTo(x + st, top);
    g.lineTo(x + half + sb, base);
    g.closePath();
  }
}

export function Grove({ theme, tracks, library, currentId, playing, onPlay }) {
  const ref = useRef(null);
  const engine = useEngine();
  const { applied } = useControl();
  const reduced = usePrefersReducedMotion();
  const [hover, setHover] = useState(null);
  const layoutRef = useRef([]);
  const live = useRef({});
  live.current = { tracks, library, currentId, playing: playing && engine.sounding, on: engine.active && !engine.bypass, pulseHz: engine.preset.rateHz / 4, bed: applied.bed, colors: theme.colors, hover };
  const key = useMemo(() => tracks.map((t) => t.id).join(','), [tracks]);

  const st = useRef(null);
  if (!st.current) st.current = { buf: new Float32Array(4096), lvl: new Float32Array(1024), s: { phase: 0, swell: 0, last: performance.now(), drawn: '' } };
  // Swaying only while music sounds; otherwise drawn once per change, then asleep.
  useFrames((now) => {
    const c = ref.current;
    // A canvas with no box (hidden at this width) never animates; the resize observer wakes it if it appears.
    if (!c || c.clientWidth === 0) return false;
    const { buf, lvl, s } = st.current;
    const L = live.current;
    if (document.hidden) { s.last = now; return true; }
    const moving = L.playing && !reduced;
    const still = `${c.clientWidth}|${c.clientHeight}|${L.currentId}|${L.playing}|${L.hover}|${L.library.size}|${[...L.library.values()].filter((e) => e.liked).length}|${key}`;
    if (!moving && s.drawn === still) { s.last = now; return false; }
    if (moving && now - s.last < 33) return true;
    const dt = Math.min(0.1, (now - s.last) / 1000);
    s.last = now;
    const t0 = performance.now();
    if (moving) {
      const a = readAudio(engine.live.current, L.bed, buf, lvl);
      const target = L.on ? Math.min(1.4, a.swingDb / 2.5) : 0;
      s.swell += (target - s.swell) * (1 - Math.exp(-dt / 0.3));
      s.phase += 2 * Math.PI * (L.on ? L.pulseHz : 0) * dt;
    } else {
      s.swell = 0;
    }
    const { g, w, h } = fit(c);
    g.clearRect(0, 0, w, h);
    const stands = layoutGrove(L.tracks, w, h);
    layoutRef.current = stands;
    const ground = h - 26;
    // A low bank of earth for the trees to stand on, fading at both ends into the landscape.
    const bank = g.createLinearGradient(0, 0, w, 0);
    bank.addColorStop(0, 'rgba(4,9,7,0)');
    bank.addColorStop(0.08, 'rgba(4,9,7,0.75)');
    bank.addColorStop(0.92, 'rgba(4,9,7,0.75)');
    bank.addColorStop(1, 'rgba(4,9,7,0)');
    g.fillStyle = bank;
    g.beginPath();
    g.moveTo(0, ground + 4);
    g.quadraticCurveTo(w / 2, ground - 6, w, ground + 4);
    g.lineTo(w, h); g.lineTo(0, h); g.closePath();
    g.fill();
    g.font = '14px "IBM Plex Sans", system-ui, sans-serif';
    g.textAlign = 'center';
    for (const st of stands) {
      g.fillStyle = L.colors.textDim;
      g.fillText(st.label, (st.startX + st.endX) / 2, h - 8);
      for (const tr of st.trees) {
        const entry = L.library.get(tr.track.id);
        const isPlaying = tr.track.id === L.currentId;
        const sway = isPlaying ? Math.sin(s.phase) * s.swell * tr.w * 0.5 : 0;
        firPath(g, tr.x, ground, tr.h, tr.w, sway);
        // In leaf when saved; a pale shape when not. The playing tree takes the accent.
        g.fillStyle = isPlaying ? L.colors.accent : entry ? L.colors.accentSoft : L.colors.textDim;
        g.globalAlpha = isPlaying ? 1 : entry ? 0.8 : 0.22;
        g.fill();
        g.globalAlpha = 1;
        if (entry?.liked) {
          g.fillStyle = '#fff3c4';
          g.beginPath(); g.arc(tr.x + sway, ground - tr.h - 3, 2.6, 0, Math.PI * 2); g.fill();
        }
        if (L.hover === tr.track.id) {
          g.fillStyle = L.colors.text;
          g.fillText(tr.track.title, Math.min(w - 60, Math.max(60, tr.x)), Math.max(14, ground - tr.h - 10));
        }
      }
    }
    g.textAlign = 'start';
    s.drawn = moving ? '' : still;
    record(performance.now() - t0);
    return true;
  }, ref);

  const hit = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    for (const st of layoutRef.current) {
      for (const tr of st.trees) {
        if (Math.abs(x - tr.x) <= Math.max(8, tr.w / 2) && y >= tr.ground - tr.h - 6 && y <= tr.ground) return tr.track;
      }
    }
    return null;
  };

  return (
    <figure className="r-grove">
      <canvas ref={ref} aria-hidden="true" style={{ cursor: hover ? 'pointer' : 'default' }}
        onMouseMove={(e) => setHover(hit(e)?.id ?? null)} onMouseLeave={() => setHover(null)}
        onClick={(e) => { const t = hit(e); if (t) onPlay(t, tracks); }} />
      <figcaption className="r-legend">
        <span>Taller · longer</span><span>In leaf · saved</span><span>Lit tip · liked</span><span>Swaying · playing</span>
      </figcaption>
    </figure>
  );
}
