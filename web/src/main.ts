import './styles.css';
import { LiveAudio, ENVELOPE_HISTORY } from './audio';
import { initialState, step, targetsFor, direction, bandSwingDb, curveAt, type ControllerState } from './control/law';
import { envelopeRatio, modulationAt, modulationSpectrum, swingDbFromIndex, type ModulationSpectrum } from './engine/analysis';
import { appliedValues, EXAGGERATE, type EngineState } from './engine/cim';
import { MODE_IDS, PRESETS, type ModeId, type PresetSpec } from './engine/presets';
import { Scope, drawBands, drawGain, drawLaw, drawSpectrum } from './display';
import { Ema, deriveMetrics, signalQuality, type Metrics, type SignalQuality } from './signal/metrics';
import {
  HeadsetSource, ManualSource, RecordedSource, SimulatedSource, webSerialAvailable,
  type SignalSource, type SourceEvent, type SourceId,
} from './signal/sources';
import { renderCredits, renderLawTable, renderMeasurements, type Track, type TrackManifest } from './tables';

const $ = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el as T;
};

const fmtTime = (s: number): string => {
  if (!Number.isFinite(s)) return '0:00';
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
};
const minus = (s: string): string => s.replace('-', '−');
const db = (v: number, unit = 'dB'): string => `${minus(v.toFixed(1))} ${unit}`;

// ── Persistent state (browser only) ───────────────────
const STORE = 'resonaite:v1';
interface Saved { mode: ModeId; source: SourceId; volume: number; track: number; manual: Partial<Record<ModeId, number>> }
function load(): Saved {
  const fallback: Saved = { mode: 'focus', source: 'recorded', volume: 0.8, track: 0, manual: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Saved> | null;
    if (!raw) return fallback;
    return {
      mode: MODE_IDS.includes(raw.mode as ModeId) ? (raw.mode as ModeId) : 'focus',
      source: raw.source === 'headset' || !raw.source ? 'recorded' : raw.source,
      volume: typeof raw.volume === 'number' ? Math.min(1, Math.max(0, raw.volume)) : 0.8,
      track: typeof raw.track === 'number' ? raw.track : 0,
      manual: raw.manual ?? {},
    };
  } catch {
    return fallback;
  }
}
const saved = load();
const persist = (): void => {
  try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode */ }
};

// ── Elements ────────────────────────────────────────
const audioEl = $<HTMLAudioElement>('audio');
const startBtn = $<HTMLButtonElement>('start');
const playBtn = $<HTMLButtonElement>('play');
const bypassBtn = $<HTMLButtonElement>('bypass');
const xBtn = $<HTMLButtonElement>('exaggerate');
const seek = $<HTMLInputElement>('seek');
const volume = $<HTMLInputElement>('volume');
const tracksBtn = $<HTMLButtonElement>('tracks-btn');
const tracklist = $<HTMLOListElement>('tracklist');
const errorEl = $('error');
const dial = $('dial');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

const scopes = {
  gain: new Scope($<HTMLCanvasElement>('c-gain')),
  spec: new Scope($<HTMLCanvasElement>('c-spec')),
  bands: new Scope($<HTMLCanvasElement>('c-bands')),
  law: new Scope($<HTMLCanvasElement>('c-law')),
};

// ── Model ───────────────────────────────────────────
let tracks: Track[] = [];
let trackIndex = 0;
let live: LiveAudio | null = null;
let mode: ModeId = saved.mode;
let bypass = false;
let exaggerate = false;
let controller: ControllerState = initialState();
let lastMetrics: Metrics | null = null;
let lastQuality: SignalQuality = 'good';
let metricValue: number | null = null;
const emas = { engagement: new Ema(5), alphaShare: new Ema(5), meditation: new Ema(5) };
let lastFrameAt = 0;

const sources: Record<SourceId, SignalSource> = {
  recorded: new RecordedSource('/sessions/simulated-01.json'),
  simulated: new SimulatedSource(),
  manual: new ManualSource(),
  headset: new HeadsetSource(),
};
let source: SignalSource = sources[saved.source];
let sourceRunning = false;
let manualTimer: number | undefined;

const preset = (): PresetSpec => PRESETS[mode];
const engineState = (): EngineState => ({ preset: preset(), targets: targetsFor(preset(), controller), bypass, exaggerate });

function pushEngine(): void {
  live?.engine.set(engineState());
}

// ── Signal → controller ─────────────────────────────
function onSourceEvent(e: SourceEvent): void {
  if (e.kind === 'status') { $('source-note').textContent = e.text; return; }
  const f = e.frame;
  lastFrameAt = performance.now();
  lastQuality = signalQuality(f.poorSignal);
  if (lastQuality !== 'good') { renderSignal(); return; } // Hold: no adaptation on poor contact.
  const m = deriveMetrics(f);
  lastMetrics = m;
  const smoothed = {
    engagement: emas.engagement.update(m.engagement, 1),
    alphaShare: emas.alphaShare.update(m.alphaShare, 1),
    meditation: emas.meditation.update(m.meditation, 1),
  };
  metricValue = smoothed[preset().control.metric];
  controller = step(preset().control, controller, metricValue, 1);
  pushEngine();
  renderSignal();
}

function manualValue(): number {
  const spec = preset().control;
  const v = saved.manual[mode];
  const mid = (spec.range[0] + spec.range[1]) / 2;
  return typeof v === 'number' ? Math.min(spec.range[1], Math.max(spec.range[0], v)) : mid;
}

function startManualLoop(): void {
  window.clearInterval(manualTimer);
  const tick = (): void => {
    metricValue = manualValue();
    lastQuality = 'good';
    controller = step(preset().control, controller, metricValue, 0.25);
    pushEngine();
    renderSignal();
  };
  tick();
  manualTimer = window.setInterval(tick, 250);
}

async function useSource(id: SourceId): Promise<void> {
  if (sourceRunning) { source.stop(); sourceRunning = false; }
  window.clearInterval(manualTimer);
  source = sources[id];
  if (id !== 'headset') { saved.source = id; persist(); }
  for (const e of Object.values(emas)) e.reset();
  lastMetrics = null;
  metricValue = null;
  controller = { ...controller, held: null };
  $('source-note').textContent = '';
  renderSourceLabel();
  renderSignal();
  if (!live) return; // Sources start with the sound.
  try {
    if (id === 'manual') startManualLoop();
    else await source.start(onSourceEvent);
    sourceRunning = id !== 'manual';
    renderSourceLabel();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    $('source-note').textContent = id === 'headset'
      ? `No headset connected (${msg}). The recorded session is driving the engine again.`
      : `This source could not start: ${msg}`;
    if (id !== 'recorded') { selectRadio('source', 'recorded'); await useSource('recorded'); }
  }
}

// ── Audio start (needs the visitor's gesture) ───────────
async function ensureAudio(): Promise<LiveAudio> {
  if (live) { await live.resume(); return live; }
  startBtn.dataset.state = 'loading';
  live = await LiveAudio.create(audioEl, engineState());
  live.setVolume(saved.volume);
  await live.resume();
  await useSource(source.id);
  return live;
}

async function play(): Promise<void> {
  errorEl.hidden = true;
  try {
    await ensureAudio();
    if (!audioEl.src) loadTrack(trackIndex, false);
    await audioEl.play();
  } catch (err) {
    showError(err);
  }
}

function showError(err: unknown): void {
  const name = err instanceof DOMException ? err.name : '';
  errorEl.textContent = name === 'NotAllowedError'
    ? 'The browser blocked sound. Press Start listening again to allow it.'
    : `Sound could not start: ${err instanceof Error ? err.message : String(err)}. Reloading the page usually clears this.`;
  errorEl.hidden = false;
  startBtn.dataset.state = '';
}

function loadTrack(i: number, autoplay: boolean): void {
  if (!tracks.length) return;
  trackIndex = (i + tracks.length) % tracks.length;
  const t = tracks[trackIndex] as Track;
  audioEl.src = `/${t.file}`;
  saved.track = trackIndex;
  persist();
  $('t-title').textContent = t.title;
  $('t-artist').textContent = t.artist;
  $('t-dur').textContent = fmtTime(t.durationSeconds);
  renderTracklist();
  if (autoplay) void play();
}

audioEl.addEventListener('play', () => syncPlaying(true));
audioEl.addEventListener('pause', () => syncPlaying(false));
audioEl.addEventListener('ended', () => loadTrack(trackIndex + 1, true));
audioEl.addEventListener('error', () => {
  if (!audioEl.src) return;
  errorEl.textContent = `“${tracks[trackIndex]?.title ?? 'This track'}” could not be loaded. Try the next track.`;
  errorEl.hidden = false;
});
audioEl.addEventListener('timeupdate', () => {
  const d = audioEl.duration || tracks[trackIndex]?.durationSeconds || 0;
  $('t-pos').textContent = fmtTime(audioEl.currentTime);
  if (document.activeElement !== seek) {
    seek.value = String(d ? Math.round((audioEl.currentTime / d) * 1000) : 0);
    fill(seek);
  }
});

function syncPlaying(on: boolean): void {
  playBtn.dataset.playing = String(on);
  playBtn.setAttribute('aria-label', on ? 'Pause' : 'Play');
  startBtn.dataset.state = on ? 'playing' : '';
  startBtn.querySelector('span')!.textContent = on ? 'Pause' : (live ? 'Resume listening' : 'Start listening');
  startBtn.querySelector('svg')!.innerHTML = on ? '<path d="M7 5h4v14H7zM13 5h4v14h-4z"/>' : '<path d="M8 5v14l11-7z"/>';
  $('source-led').dataset.on = String(on);
}

function togglePlay(): void {
  if (audioEl.paused) void play(); else audioEl.pause();
}

function fill(r: HTMLInputElement): void {
  const pct = ((Number(r.value) - Number(r.min)) / (Number(r.max) - Number(r.min))) * 100;
  r.style.setProperty('--fill', `${pct}%`);
}

// ── Controls ────────────────────────────────────────
function selectRadio(name: string, value: string): void {
  const el = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
  if (el) el.checked = true;
}

function buildSegments(): void {
  const modes = $('modes');
  const mo = document.createElement('div');
  mo.className = 'opts';
  for (const id of MODE_IDS) {
    const p = PRESETS[id];
    mo.insertAdjacentHTML('beforeend',
      `<label><input type="radio" name="mode" value="${id}" ${id === mode ? 'checked' : ''}><span>${p.name}<small>${p.rateHz} Hz</small></span></label>`);
  }
  modes.append(mo);
  mo.addEventListener('change', (e) => setMode((e.target as HTMLInputElement).value as ModeId));

  const src = $('sources');
  const so = document.createElement('div');
  so.className = 'opts';
  const serial = webSerialAvailable();
  const entries: [SourceId, string][] = [['recorded', 'Recorded'], ['simulated', 'Simulated'], ['manual', 'Manual'], ['headset', 'Headset']];
  for (const [id, name] of entries) {
    const disabled = id === 'headset' && !serial;
    so.insertAdjacentHTML('beforeend',
      `<label${disabled ? ' title="Needs Chrome or Edge on a computer"' : ''}><input type="radio" name="source" value="${id}" ${id === source.id ? 'checked' : ''} ${disabled ? 'disabled' : ''}><span>${name}</span></label>`);
  }
  src.append(so);
  if (!serial) $('source-note').textContent = 'Headset needs Web Serial, which Chrome and Edge offer on a computer.';
  so.addEventListener('change', (e) => void useSource((e.target as HTMLInputElement).value as SourceId));
}

function setMode(id: ModeId): void {
  mode = id;
  saved.mode = id;
  persist();
  controller = { ...controller, held: null };
  for (const e of Object.values(emas)) e.reset();
  live?.setBand(preset());
  specAfter = null;
  specBefore = null;
  pushEngine();
  renderSignal();
}

function setBypass(on: boolean): void {
  bypass = on;
  specAfter = null;
  bypassBtn.setAttribute('aria-pressed', String(on));
  pushEngine();
  renderReadouts();
}

function setExaggerate(on: boolean): void {
  exaggerate = on;
  specAfter = null;
  xBtn.setAttribute('aria-pressed', String(on));
  pushEngine();
  renderReadouts();
}

bypassBtn.addEventListener('click', () => setBypass(!bypass));
xBtn.addEventListener('click', () => setExaggerate(!exaggerate));
startBtn.addEventListener('click', togglePlay);
playBtn.addEventListener('click', togglePlay);
$('prev').addEventListener('click', () => loadTrack(audioEl.currentTime > 5 ? trackIndex : trackIndex - 1, true));
$('next').addEventListener('click', () => loadTrack(trackIndex + 1, true));
seek.addEventListener('input', () => {
  fill(seek);
  const d = audioEl.duration || tracks[trackIndex]?.durationSeconds || 0;
  if (d && audioEl.src) audioEl.currentTime = (Number(seek.value) / 1000) * d;
});
volume.value = String(Math.round(saved.volume * 100));
fill(volume);
volume.addEventListener('input', () => {
  fill(volume);
  saved.volume = Number(volume.value) / 100;
  live?.setVolume(saved.volume);
  persist();
});

function openTracklist(open: boolean): void {
  tracklist.hidden = !open;
  tracksBtn.setAttribute('aria-expanded', String(open));
  if (open) tracklist.querySelector<HTMLButtonElement>('button[aria-current="true"]')?.focus();
}
tracksBtn.addEventListener('click', () => openTracklist(tracklist.hidden === true));
document.addEventListener('click', (e) => {
  if (!tracklist.hidden && !tracklist.contains(e.target as Node) && e.target !== tracksBtn) openTracklist(false);
});

function renderTracklist(): void {
  tracklist.replaceChildren(...tracks.map((t, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('aria-current', String(i === trackIndex));
    b.innerHTML = `<span class="tl-title"></span><span class="tl-dur">${fmtTime(t.durationSeconds)}</span><span class="tl-meta"></span>`;
    b.querySelector('.tl-title')!.textContent = t.title;
    b.querySelector('.tl-meta')!.textContent = t.artist;
    b.addEventListener('click', () => { loadTrack(i, true); openTracklist(false); tracksBtn.focus(); });
    li.append(b);
    return li;
  }));
}

// ── Manual dial ─────────────────────────────────────
const DIAL_SWEEP = 270;
function renderDial(): void {
  const spec = preset().control;
  const v = manualValue();
  const u = (v - spec.range[0]) / (spec.range[1] - spec.range[0]);
  const ang = -DIAL_SWEEP / 2 + u * DIAL_SWEEP;
  $('dial-cap').setAttribute('transform', `rotate(${ang} 60 60)`);
  const pt = (a: number): string => {
    const r = ((a - 90) * Math.PI) / 180;
    return `${(60 + 46 * Math.cos(r)).toFixed(2)} ${(60 + 46 * Math.sin(r)).toFixed(2)}`;
  };
  const a0 = -DIAL_SWEEP / 2;
  $('dial-arc').setAttribute('d', `M ${pt(a0)} A 46 46 0 ${ang - a0 > 180 ? 1 : 0} 1 ${pt(ang)}`);
  $('dial-label').textContent = `${spec.metricLabel} (${spec.metricFormula})`;
  $('dial-value').textContent = v.toFixed(2);
  dial.setAttribute('aria-valuemin', String(spec.range[0]));
  dial.setAttribute('aria-valuemax', String(spec.range[1]));
  dial.setAttribute('aria-valuenow', v.toFixed(2));
  dial.setAttribute('aria-valuetext', `${spec.metricLabel} ${v.toFixed(2)}`);
}

function nudgeDial(delta: number): void {
  const spec = preset().control;
  const span = spec.range[1] - spec.range[0];
  saved.manual[mode] = Math.min(spec.range[1], Math.max(spec.range[0], manualValue() + delta * span));
  persist();
  renderDial();
}

let drag: { y: number; x: number; v: number } | null = null;
dial.addEventListener('pointerdown', (e) => {
  dial.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, v: manualValue() };
});
dial.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const spec = preset().control;
  const span = spec.range[1] - spec.range[0];
  const d = ((e.clientX - drag.x) - (e.clientY - drag.y)) / 180;
  saved.manual[mode] = Math.min(spec.range[1], Math.max(spec.range[0], drag.v + d * span));
  renderDial();
});
dial.addEventListener('pointerup', () => { drag = null; persist(); });
dial.addEventListener('wheel', (e) => { e.preventDefault(); nudgeDial(e.deltaY < 0 ? 0.02 : -0.02); }, { passive: false });
dial.addEventListener('keydown', (e) => {
  const steps: Record<string, number> = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 };
  if (e.key in steps) { e.preventDefault(); e.stopPropagation(); nudgeDial(steps[e.key] as number); }
  else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault();
    const spec = preset().control;
    saved.manual[mode] = e.key === 'Home' ? spec.range[0] : spec.range[1];
    persist();
    renderDial();
  }
});

// ── Keyboard ────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target as HTMLElement;
  const typing = t instanceof HTMLInputElement && t.type !== 'radio';
  if (e.key === 'Escape') {
    if (!tracklist.hidden) { openTracklist(false); tracksBtn.focus(); return; }
    if (bypass) setBypass(false);
    if (exaggerate) setExaggerate(false);
    return;
  }
  if (typing) return;
  const onButton = t instanceof HTMLButtonElement || t.getAttribute('role') === 'slider';
  switch (e.key) {
    case ' ':
      if (onButton) return; // Space activates the focused button.
      e.preventDefault(); togglePlay(); break;
    case 'b': case 'B': setBypass(!bypass); break;
    case 'x': case 'X': setExaggerate(!exaggerate); break;
    case 'n': case 'N': loadTrack(trackIndex + 1, true); break;
    case 'ArrowRight': case 'ArrowLeft':
      if (t.getAttribute('role') === 'slider' || t instanceof HTMLInputElement) return;
      e.preventDefault();
      if (audioEl.src) audioEl.currentTime = Math.max(0, audioEl.currentTime + (e.key === 'ArrowRight' ? 10 : -10));
      break;
    case 'ArrowUp': case 'ArrowDown':
      if (source.id !== 'manual' || t instanceof HTMLInputElement) return;
      e.preventDefault(); nudgeDial(e.key === 'ArrowUp' ? 0.02 : -0.02); break;
    default:
  }
});

// ── Rendering ───────────────────────────────────────
function renderSourceLabel(): void {
  $('source-label').textContent = source.label;
  const meta = $('source-meta');
  if (source instanceof RecordedSource && source.length) {
    meta.textContent = `replay, ${fmtTime(source.position)} of ${fmtTime(source.length)}`;
  } else if (source.id === 'simulated') {
    meta.textContent = 'generated in your browser';
  } else if (source.id === 'manual') {
    meta.textContent = 'set by the dial';
  } else if (source.id === 'headset') {
    meta.textContent = lastFrameAt ? 'reading packets' : 'connecting';
  } else {
    meta.textContent = '';
  }
  const manual = source.id === 'manual';
  $('dial-wrap').hidden = !manual;
  $('c-bands').hidden = manual;
  if (manual) renderDial();
}

const BANDS_FOR: Record<string, Set<string>> = {
  engagement: new Set(['theta', 'lowAlpha', 'highAlpha', 'lowBeta', 'highBeta']),
  alphaShare: new Set(['lowAlpha', 'highAlpha']),
  meditation: new Set<string>(),
};

function renderSignal(): void {
  const spec = preset().control;
  const r = $('r-signal');
  const hold = lastQuality !== 'good';
  $('source-led').dataset.state = hold ? 'poor' : '';
  if (hold) {
    r.innerHTML = '<b>Contact poor</b>: holding the last setting';
  } else if (metricValue !== null) {
    r.innerHTML = `${spec.metricLabel} <b>${metricValue.toFixed(2)}</b> (${spec.metricFormula}, 5 s average)`;
  } else {
    r.textContent = live ? 'waiting for the first frame' : 'starts with the sound';
  }
  if (source.id === 'manual') r.innerHTML = `${spec.metricLabel} <b>${manualValue().toFixed(2)}</b> from the dial`;
  drawBands(scopes.bands, lastMetrics?.shares ?? null, BANDS_FOR[spec.metric] ?? new Set());
  renderLaw();
  renderReadouts();
  renderSourceLabel();
}

function renderLaw(): void {
  const spec = preset().control;
  const d = direction(controller);
  const words = { deepening: 'deepening', holding: 'holding', easing: 'easing' }[d];
  const target = controller.held === null ? null : curveAt(spec, controller.held).depthMul;
  $('r-law').innerHTML = target === null
    ? `${words}, depth <b>×${controller.depthMul.toFixed(2)}</b>`
    : `${words}: target ×${target.toFixed(2)}, depth <b>×${controller.depthMul.toFixed(2)}</b>`;
  $('law-words').textContent = spec.summary;
  drawLaw(scopes.law, spec, controller.held, controller.depthMul, lastQuality !== 'good');
}

function renderReadouts(): void {
  const p = preset();
  const t = targetsFor(p, controller);
  const a = appliedValues(engineState());
  $('v-rate').textContent = `${p.rateHz.toFixed(1)} Hz`;
  $('v-depth').textContent = bypass ? 'off' : `${(a.depth * 100).toFixed(1)} %`;
  $('v-swing').textContent = bypass ? '0.0 dB' : `${bandSwingDb(20 * Math.log10(Math.max(a.bed, 1e-6)), a.depth).toFixed(1)} dB`;
  $('v-bed').textContent = bypass ? 'off' : db(20 * Math.log10(a.bed));
  $('v-noise').textContent = bypass ? 'off' : db(t.noiseDb, 'dBFS');
  $('v-depth').title = exaggerate ? `×${EXAGGERATE} is on` : '';
}

// ── Display loop ────────────────────────────────────
const modBuf = new Float32Array(32768);
const envA = new Float64Array(ENVELOPE_HISTORY);
const envB = new Float64Array(ENVELOPE_HISTORY);
const ratioBuf = new Float64Array(ENVELOPE_HISTORY);
let specBefore: ModulationSpectrum | null = null;
let specAfter: ModulationSpectrum | null = null;
let lastSpecAt = 0;
let lastDraw = 0;

/** Average successive spectra in power, so the noise floor settles and the pulse stands out. */
function averaged(prev: ModulationSpectrum | null, next: ModulationSpectrum): ModulationSpectrum {
  if (!prev || prev.index.length !== next.index.length) return next;
  const a = 0.3;
  for (let k = 0; k < next.index.length; k++) {
    const p = prev.index[k] as number;
    const n = next.index[k] as number;
    next.index[k] = Math.sqrt((1 - a) * p * p + a * n * n);
  }
  return next;
}

function frame(ts: number): void {
  requestAnimationFrame(frame);
  if (document.hidden) return;
  const interval = reducedMotion.matches ? 250 : 33;
  if (ts - lastDraw < interval) return;
  lastDraw = ts;
  const p = preset();
  const a = appliedValues(engineState());
  const playing = !!live && !audioEl.paused;

  if (live) live.modAnalyser.getFloatTimeDomainData(modBuf); else modBuf.fill(0);
  drawGain(scopes.gain, modBuf, a.bed, playing);
  let lo = 0;
  let hi = 0;
  for (let i = 0; i < modBuf.length; i += 16) {
    const g = 20 * Math.log10(Math.max(1e-4, 1 + a.bed + (playing ? (modBuf[i] as number) : 0)));
    if (i === 0 || g < lo) lo = g;
    if (i === 0 || g > hi) hi = g;
  }
  $('r-gain').innerHTML = playing
    ? `${bypass ? 'bypassed: ' : ''}<b>${minus(lo.toFixed(1))} to ${hi.toFixed(1)} dB</b> at ${p.rateHz} Hz`
    : 'waiting for sound';

  if (live && ts - lastSpecAt > (reducedMotion.matches ? 1000 : 250) && live.after.filled >= 512) {
    lastSpecAt = ts;
    live.before.read(envA);
    live.after.read(envB);
    specBefore = averaged(specBefore, modulationSpectrum(envA, live.envelopeRate, 2048));
    specAfter = averaged(specAfter, modulationSpectrum(envelopeRatio(envB, envA, ratioBuf), live.envelopeRate, 2048));
    const half = Math.max(1, p.rateHz * p.organic.jitter + 0.5);
    const mEngine = modulationAt(specAfter, p.rateHz, half);
    const mMusic = modulationAt(specBefore, p.rateHz, half);
    $('r-spec').innerHTML = `at ${p.rateHz} Hz: engine <b>${(mEngine * 100).toFixed(1)} % (${swingDbFromIndex(mEngine).toFixed(1)} dB)</b>, music ${(mMusic * 100).toFixed(1)} %`;
  } else if (!live) {
    $('r-spec').textContent = 'waiting for sound';
  }
  drawSpectrum(scopes.spec, specBefore, specAfter, p.rateHz);
  // Redrawn every frame because a resize clears a canvas.
  drawBands(scopes.bands, lastMetrics?.shares ?? null, BANDS_FOR[p.control.metric] ?? new Set());
  drawLaw(scopes.law, p.control, controller.held, controller.depthMul, lastQuality !== 'good');

  if (source instanceof RecordedSource && sourceRunning) {
    $('source-meta').textContent = `replay, ${fmtTime(source.position)} of ${fmtTime(source.length)}`;
  }
}

// ── Boot ────────────────────────────────────────────
async function boot(): Promise<void> {
  buildSegments();
  renderLawTable($('law-table'));
  renderSourceLabel();
  renderSignal();
  requestAnimationFrame(frame);
  try {
    const res = await fetch('/tracks.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const manifest = (await res.json()) as TrackManifest;
    tracks = manifest.tracks;
    renderCredits($('credit-list'), tracks);
    loadTrackMeta(Math.min(saved.track, tracks.length - 1));
  } catch (err) {
    errorEl.textContent = `The track list could not be loaded (${err instanceof Error ? err.message : String(err)}). Reload the page to try again.`;
    errorEl.hidden = false;
  }
  void renderMeasurements($('measure-table'));
}

/** Show a track in the transport without loading its audio until the first play. */
function loadTrackMeta(i: number): void {
  trackIndex = Math.max(0, i);
  const t = tracks[trackIndex];
  if (!t) return;
  $('t-title').textContent = t.title;
  $('t-artist').textContent = t.artist;
  $('t-dur').textContent = fmtTime(t.durationSeconds);
  renderTracklist();
}

void boot();
