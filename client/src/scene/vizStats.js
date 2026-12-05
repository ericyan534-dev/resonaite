/**
 * Frame-cost bookkeeping shared by the small canvas pieces (tide line,
 * meadow, grove), readable as window.__resonaiteViz for measurement.
 */
const all = {};
if (typeof window !== 'undefined') window.__resonaiteViz = all;

export function vizStats(name) {
  if (!all[name]) all[name] = { drawMs: 0, maxMs: 0, draws: 0 };
  const s = all[name];
  return (ms) => {
    s.drawMs = s.drawMs * 0.9 + ms * 0.1;
    s.maxMs = Math.max(s.maxMs, ms);
    s.draws += 1;
  };
}

/** Size a canvas to its box at the device pixel ratio (capped at 2); returns the 2D context and size. */
export function fit(c) {
  const w = c.clientWidth;
  const h = c.clientHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(w * dpr);
    c.height = Math.round(h * dpr);
  }
  const g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { g, w, h };
}
