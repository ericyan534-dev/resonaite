/**
 * The living scene: one world per theme, drawn by a fragment shader, moved
 * only by what the app is doing (see shader.ts for what drives what).
 * It pauses when off screen or in a background tab, renders a still under
 * reduced motion or when the listener stills it, lowers its resolution when
 * frames run long, and falls back to a painted still without WebGL.
 */
import { useEffect, useRef, useState } from 'react';
import { frameNeed, sceneDrive } from './drive';
import { VERTEX, FRAGMENT, FRAGMENT_LOW } from './shader';
import { lightAt, landFrom, WORLD_FRAME } from './sky';
import { readAudio } from './signals';
import { useEngine, useControl } from '../audio/EngineContext';
import { useSignal } from '../signal/SignalContext';
import { PRESETS } from '../engine/presets';
import { usePrefersReducedMotion } from '../ui/hooks';

const WORLD = { forest: 0, ocean: 1, mountain: 2, desert: 3 };
const HORIZON = { hero: 0.3, session: 0.42, water: 0.72, entry: 0.3 };
const STILL_KEY = 'resonaite:still';

export { hourNow } from '../data/hour';
import { hourNow } from '../data/hour';

const stats = { frameMs: 0, intervalMs: 0, scale: 1, frames: 0, mode: 'idle', quality: 'high' };

// The picture's quality, shared by every scene: high unless ?quality=low, or until frames run long at the lowest resolution.
const PIXEL = new Uint8Array(4);
const MEASURE = typeof location !== 'undefined' && new URLSearchParams(location.search).has('measure');
let lowQuality = typeof location !== 'undefined' && new URLSearchParams(location.search).get('quality') === 'low';
if (typeof window !== 'undefined') window.__resonaiteScene = stats;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader');
  return s;
}

function setup(canvas) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false, powerPreference: 'low-power' });
  if (!gl) return null;
  return setupOn(gl, lowQuality);
}

function setupOn(gl, low = false) {
  const prog = gl.createProgram();
  gl.attachShader(prog, compile(gl, gl.VERTEX_SHADER, VERTEX));
  gl.attachShader(prog, compile(gl, gl.FRAGMENT_SHADER, low ? FRAGMENT_LOW : FRAGMENT));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'aPos');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const u = {};
  for (const n of ['uRes', 'uWorld', 'uTop', 'uHorizon', 'uBodyColor', 'uFar', 'uMid', 'uNear', 'uAccent', 'uWater', 'uBody',
    'uDaylight', 'uWarmth', 'uGlow', 'uSwell', 'uPhase', 'uWind', 'uWindPhase', 'uLight', 'uMist', 'uHorizonY', 'uPan', 'uGrowth']) u[n] = gl.getUniformLocation(prog, n);
  return { gl, u };
}

/** Set every uniform for one frame. */
function paint(gl, u, w, h, p) {
  gl.uniform2f(u.uRes, w, h);
  gl.uniform1f(u.uWorld, p.world);
  gl.uniform3fv(u.uTop, p.sky.top);
  gl.uniform3fv(u.uHorizon, p.sky.horizon);
  gl.uniform3fv(u.uBodyColor, p.sky.bodyColor);
  gl.uniform2fv(u.uBody, p.sky.body);
  gl.uniform1f(u.uDaylight, p.sky.daylight);
  gl.uniform1f(u.uWarmth, p.sky.warmth);
  gl.uniform3fv(u.uGlow, p.sky.glow);
  gl.uniform3fv(u.uFar, p.land.far);
  gl.uniform3fv(u.uMid, p.land.mid);
  gl.uniform3fv(u.uNear, p.land.near);
  gl.uniform3fv(u.uAccent, p.land.accent);
  gl.uniform3fv(u.uWater, p.land.water);
  gl.uniform1f(u.uSwell, p.swell);
  gl.uniform1f(u.uPhase, p.phase);
  gl.uniform1f(u.uWind, p.wind);
  gl.uniform1f(u.uWindPhase, p.windPhase);
  gl.uniform1f(u.uLight, p.light);
  gl.uniform1f(u.uMist, p.mist);
  gl.uniform1f(u.uHorizonY, p.horizon);
  gl.uniform1f(u.uPan, p.pan ?? 0);
  gl.uniform1f(u.uGrowth, p.growth ?? 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

// Stills (theme cards, album covers) share one hidden context and are cached as images.
let stillCtx;
const stillCache = new Map();
/** A still of a world at an hour and mode, as an image URL; '' without WebGL. */
export function paintStill(theme, { mode = 'focus', hour = 9, width = 320, height = 200, horizon = 0.38, pan = 0 } = {}) {
  const key = `${theme.id}|${mode}|${hour}|${width}x${height}|${horizon}|${pan}|3`;
  if (stillCache.has(key)) return stillCache.get(key);
  let url = '';
  try {
    if (stillCtx === undefined) {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl', { antialias: false, preserveDrawingBuffer: true });
      stillCtx = gl ? { c, ...setupOn(gl) } : null;
    }
    if (stillCtx) {
      const { c, gl, u } = stillCtx;
      c.width = width;
      c.height = height;
      gl.viewport(0, 0, width, height);
      paint(gl, u, width, height, {
        world: WORLD[theme.id] ?? 0,
    themeId: theme.id, sky: lightAt(hour, mode, theme.id), land: landFrom(theme.colors),
        swell: 0, phase: 0, wind: 0.3, windPhase: 0, light: 0.2, mist: 0, horizon: horizon + (WORLD_FRAME[theme.id]?.horizon ?? 0), pan, growth: 0.4,
      });
      url = c.toDataURL('image/webp', 0.85);
    }
  } catch { url = ''; }
  stillCache.set(key, url);
  return url;
}

const rgb = (c) => `rgb(${c.map((v) => Math.round(v * 255)).join(',')})`;

/** Whether the listener has stilled the scenes; shared by every scene on the page. */
export function useStillScene() {
  const [still, setStill] = useState(() => localStorage.getItem(STILL_KEY) === '1');
  useEffect(() => {
    const on = () => setStill(localStorage.getItem(STILL_KEY) === '1');
    window.addEventListener('resonaite:still', on);
    return () => window.removeEventListener('resonaite:still', on);
  }, []);
  const toggle = () => {
    localStorage.setItem(STILL_KEY, still ? '0' : '1');
    window.dispatchEvent(new Event('resonaite:still'));
  };
  return [still, toggle];
}

export function LivingScene({ theme, variant = 'hero', playing = false, mode: modeProp, className = '', children, camera, growth = 0 }) {
  const engine = useEngine();
  const { applied } = useControl();
  const signal = useSignal();
  const reduced = usePrefersReducedMotion();
  const [still] = useStillScene();
  const canvasRef = useRef(null);
  const [failed, setFailed] = useState(false);
  const mode = modeProp || engine.mode;

  // Everything the frame loop reads, refreshed every render without restarting it.
  const live = useRef({});
  const windRef = useRef(0.3);
  const listening = sceneDrive({ playing, sounding: engine.sounding, active: engine.active, bypass: engine.bypass, rateHz: 0 }).listen;
  const spec = PRESETS[mode].control;
  const [lo, hi] = spec.range;
  const x = signal.sourceId === 'manual' ? signal.manual[mode] : signal.metrics?.[spec.metric];
  live.current = {
    world: WORLD[theme.id] ?? 0,
    themeId: theme.id,
    land: landFrom(theme.colors),
    mode,
    ...(() => {
      const d = sceneDrive({ playing, sounding: engine.sounding, active: engine.active, bypass: engine.bypass || engine.resting, rateHz: engine.preset.rateHz });
      return { playing: d.listen, pulseHz: d.pulseHz };
    })(),
    bed: applied.bed,
    // The wind follows the signal only while music sounds; at rest the trees keep their last lean.
    wind: windRef.current = listening && typeof x === 'number' ? Math.min(1, Math.max(0, (x - lo) / (hi - lo))) : windRef.current,
    mist: signal.quality !== 'good' || ['lost', 'reconnecting', 'failed'].includes(signal.headset?.stage) ? 1 : 0,
    moving: !reduced && !still,
    reduced,
    camera: camera || { pan: 0, horizon: HORIZON[variant] ?? 0.4 },
    frame: WORLD_FRAME[theme.id] || { horizon: 0 },
    growth,
  };
  const light = lightAt(hourNow(), mode, theme.id);
  // Any render may change what the place should show; wake the loop to look.
  const wakeRef = useRef(() => {});
  useEffect(() => { wakeRef.current(); });

  useEffect(() => {
    // A fresh canvas per mount, so a lost context from an earlier mount is never reused.
    const canvas = document.createElement('canvas');
    canvas.className = 'r-scene-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    canvasRef.current.appendChild(canvas);
    let ctx;
    try { ctx = setup(canvas); } catch { ctx = null; }
    if (!ctx) { canvas.remove(); setFailed(true); return undefined; }
    const { gl } = ctx;
    let { u } = ctx;
    let lowHere = lowQuality;
    const buf = new Float32Array(4096);
    const lvl = new Float32Array(1024);
    const s = { swell: 0, phase: 0, windPhase: 0, light: 0, mist: 0, last: performance.now(), visible: true, scale: 0.8, slow: 0, sky: lightAt(hourNow(), live.current.mode, live.current.themeId), skyAt: -Infinity, pan: live.current.camera.pan, hz: live.current.camera.horizon };
    let raf = 0;
    let awake = false;
    let drawnStill = '';
    let skyTimer = 0;

    /*
     * The place moves only while music sounds (and Moving scenes is on). When
     * nothing sounds it settles for a moment and then holds a still picture:
     * the loop stops asking for frames, and wakes only when something changes
     * (a render, the size, visibility, the camera travelling to another page,
     * the hour's light once a minute).
     */
    const wake = () => {
      if (awake) return;
      awake = true;
      s.last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    wakeRef.current = wake;

    const io = new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; if (s.visible) wake(); });
    io.observe(canvas);
    const ro = new ResizeObserver(() => wake());
    ro.observe(canvas);
    const onVisible = () => { if (!document.hidden) wake(); };
    document.addEventListener('visibilitychange', onVisible);
    const tickSky = () => { wake(); skyTimer = window.setTimeout(tickSky, 60000); };
    skyTimer = window.setTimeout(tickSky, 60000);

    const sleep = () => { awake = false; };

    const frame = (now) => {
      const L = live.current;
      if (!s.visible || document.hidden) { sleep(); return; }
      raf = requestAnimationFrame(frame);
      // The camera travels between places when the page changes (instantly with reduced motion).
      const travelling = Math.abs(s.pan - L.camera.pan) > 0.002 || Math.abs(s.hz - L.camera.horizon) > 0.001;
      // Water and wind move with the music only; a swell that is dying away is let finish.
      const animate = L.moving && L.playing;
      const settling = s.swell > 0.003 || s.light > 0.003 || Math.abs(s.mist - L.mist) > 0.01;
      const stillKey = `${L.world}|${L.mode}|${canvas.clientWidth}x${canvas.clientHeight}|${Math.round(L.wind * 10)}|${L.mist}|${L.camera.pan}|${L.camera.horizon}|${L.growth}|${hourNow().toFixed(2)}`;
      const need = frameNeed({ moving: L.moving, listen: L.playing, travelling, settling, changed: drawnStill !== stillKey });
      if (need === 'sleep') { s.last = now; cancelAnimationFrame(raf); sleep(); return; }
      const interval = now - s.last;
      if ((animate || travelling || settling) && interval < 30) return; // about 30 frames a second is enough for water
      const dt = Math.min(0.1, interval / 1000);
      s.last = now;

      // Signals.
      const audio = engine.live.current;
      let swellTarget = 0;
      let levelTarget = 0;
      if (audio && L.playing) {
        const a = readAudio(audio, L.bed, buf, lvl);
        swellTarget = Math.min(1.6, a.swingDb / 2.5);
        levelTarget = a.level;
      }
      const k = L.moving ? 1 - Math.exp(-dt / 0.35) : 1;
      s.swell += (swellTarget - s.swell) * k;
      s.light += (levelTarget - s.light) * k;
      if (s.swell < 0.003) s.swell = 0;
      if (s.light < 0.003) s.light = 0;
      s.mist += (L.mist - s.mist) * (L.moving ? 1 - Math.exp(-dt / 1.2) : 1);
      if (animate) {
        s.phase += 2 * Math.PI * L.pulseHz * dt;
        s.windPhase += dt * (0.5 + 1.8 * L.wind);
      }
      const glide = L.reduced ? 1 : 1 - Math.exp(-dt / 0.55);
      s.pan += (L.camera.pan - s.pan) * glide;
      s.hz += (L.camera.horizon - s.hz) * glide;
      if (now - s.skyAt > 10000 || !animate) {
        s.sky = lightAt(hourNow(), L.mode, L.themeId);
        s.skyAt = now;
      }

      // Size, with the resolution scale the frame budget allows.
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5) * s.scale;
      const w = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }

      const t0 = performance.now();
      // On a tall phone screen the words sit low, so the land rises above them.
      const tall = w / h < 0.9;
      paint(gl, u, w, h, {
        // On a tall screen the sun or moon keeps low, near the trees, away from the words at the top.
        world: L.world, sky: tall ? { ...s.sky, body: [s.sky.body[0], s.sky.body[1] * 0.42] } : s.sky, land: L.land, swell: s.swell, phase: s.phase, wind: L.wind,
        windPhase: s.windPhase, light: s.light, mist: s.mist, pan: s.pan, growth: L.growth,
        horizon: (tall ? Math.max(s.hz, 0.5) + 0.06 : s.hz) + L.frame.horizon,
      });
      // With ?measure in the address, wait for the GPU so the cost includes the drawing itself.
      if (MEASURE) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, PIXEL);
      const cost = performance.now() - t0;
      if (MEASURE) { stats.gpuMs = (stats.gpuMs ?? cost) * 0.9 + cost * 0.1; stats.maxMs = Math.max(stats.maxMs ?? 0, cost); }

      // Frame budget: when frames run long, draw fewer pixels; recover slowly.
      stats.frameMs = stats.frameMs * 0.9 + cost * 0.1;
      stats.intervalMs = stats.intervalMs * 0.9 + interval * 0.1;
      stats.frames += 1;
      stats.mode = animate ? 'moving' : 'still';
      if (animate) {
        if (interval > 45) s.slow += 1; else s.slow = Math.max(0, s.slow - 0.25);
        if (s.slow > 20 && s.scale > 0.45) { s.scale = Math.max(0.45, s.scale - 0.15); s.slow = 0; }
        else if (s.slow > 20 && !lowHere) {
          // Still slow at the lowest resolution: switch this and every later scene to the simpler picture.
          try { u = setupOn(gl, true).u; lowHere = true; lowQuality = true; } catch { /* keep the full picture */ }
          s.slow = 0;
        }
        else if (s.slow === 0 && interval < 36 && s.scale < 0.8 && stats.frames % 300 === 0) s.scale = Math.min(0.8, s.scale + 0.05);
      }
      stats.scale = s.scale;
      stats.quality = lowHere ? 'low' : 'high';
      stats.swell = s.swell;
      stats.light = s.light;
      stats.pulseHz = L.pulseHz;
      drawnStill = animate || travelling || settling ? '' : stillKey;
    };
    wake();
    return () => {
      cancelAnimationFrame(raf);
      awake = false;
      wakeRef.current = () => {};
      window.clearTimeout(skyTimer);
      document.removeEventListener('visibilitychange', onVisible);
      ro.disconnect();
      io.disconnect();
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      canvas.remove();
    };
  }, [engine.live, variant]);

  const fallback = failed ? { background: `linear-gradient(180deg, ${rgb(light.top)}, ${rgb(light.horizon)} 60%, ${theme.colors.bg1})` } : undefined;

  return (
    <div className={`r-scene r-scene-${variant} ${className}`} style={fallback}>
      <div ref={canvasRef} className="r-scene-layer" aria-hidden="true" />
      <div className="r-scene-content">{children}</div>
    </div>
  );
}
