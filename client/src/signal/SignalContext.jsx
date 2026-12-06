/**
 * The brain-signal side of the app, in the browser. It replaces the old
 * EEGContext, which needed a local Node bridge (npm run eeg) and showed
 * "Bridge Not Running" to everyone else.
 *
 * Four sources, one at a time, always named on screen:
 *   recorded   a stored band-power recording, replayed at 1 Hz
 *   simulated  the simulator, running live in the page
 *   manual     a dial the listener turns
 *   headset    a NeuroSky MindWave over Web Serial (Chrome and Edge on a computer)
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { qualityFor, DROPPED } from './quality';
import { HeadsetSource, ManualSource, RecordedSource, SimulatedSource, webSerialAvailable } from './sources';
import { Ema, deriveMetrics, signalQuality } from './metrics';
import { PRESETS } from '../engine/presets';

const SignalContext = createContext(null);
const STORE = 'resonaite:signal';
const HISTORY = 60;

const LABELS = {
  recorded: 'Sample recording',
  simulated: 'Simulation',
  manual: 'Dial',
  headset: 'Headset',
  'headset-sim': 'Simulated headset',
};

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    return {
      sourceId: ['recorded', 'simulated', 'manual'].includes(s.sourceId) ? s.sourceId : 'recorded',
      manual: s.manual && typeof s.manual === 'object' ? s.manual : {},
    };
  } catch {
    return { sourceId: 'recorded', manual: {} };
  }
}

const midOf = (mode) => {
  const [lo, hi] = PRESETS[mode].control.range;
  return Math.round(((lo + hi) / 2) * 100) / 100;
};

export function SignalProvider({ children }) {
  const saved = useRef(loadSaved()).current;
  const sources = useRef(null);
  if (!sources.current) {
    sources.current = {
      recorded: new RecordedSource('/sessions/simulated-01.json'),
      simulated: new SimulatedSource(),
      manual: new ManualSource(),
      headset: new HeadsetSource(false),
      'headset-sim': new HeadsetSource(true),
    };
  }
  const running = useRef(null);
  const listeners = useRef(new Set());
  const emas = useRef({ engagement: new Ema(5), alphaShare: new Ema(5), meditation: new Ema(5) });
  const manualRef = useRef({ focus: midOf('focus'), relax: midOf('relax'), sleep: midOf('sleep'), ...saved.manual });

  const [state, setState] = useState({
    sourceId: saved.sourceId,
    label: LABELS[saved.sourceId],
    status: '',
    quality: 'good',
    frames: 0,
    metrics: null,
    shares: null,
    attention: null,
    meditationRaw: null,
    history: [],
    manual: manualRef.current,
    position: 0,
    length: 0,
    headset: null,
    resting: true,
  });

  const persist = useCallback((patch) => {
    try {
      const cur = JSON.parse(localStorage.getItem(STORE) || '{}');
      localStorage.setItem(STORE, JSON.stringify({ ...cur, ...patch }));
    } catch { /* private browsing */ }
  }, []);

  /** Listeners receive { metrics, quality, dt } once per frame (or per manual tick). */
  const subscribe = useCallback((fn) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }, []);
  const emit = useCallback((sample) => { for (const fn of listeners.current) fn(sample); }, []);

  const onEvent = useCallback((e) => {
    if (e.kind === 'status') { setState((s) => ({ ...s, status: e.text })); return; }
    if (e.kind === 'headset') {
      // Lost or reconnecting: there is no reading, whatever the last frame said.
      setState((s) => ({ ...s, headset: e.status, quality: qualityFor(s.quality === 'none' ? 'good' : s.quality, e.status.stage) }));
      if (DROPPED.includes(e.status.stage)) emit({ quality: 'none', metrics: null, dt: 1 });
      return;
    }
    const f = e.frame;
    const quality = signalQuality(f.poorSignal);
    if (quality !== 'good') {
      setState((s) => ({ ...s, quality, frames: s.frames + 1 }));
      emit({ quality, metrics: null, dt: 1 });
      return;
    }
    const m = deriveMetrics(f);
    const smoothed = {
      engagement: emas.current.engagement.update(m.engagement, 1),
      alphaShare: emas.current.alphaShare.update(m.alphaShare, 1),
      meditation: emas.current.meditation.update(m.meditation, 1),
    };
    const src = running.current;
    setState((s) => ({
      ...s,
      quality,
      frames: s.frames + 1,
      metrics: smoothed,
      shares: m.shares,
      attention: f.attention,
      meditationRaw: f.meditation,
      history: [...s.history.slice(-(HISTORY - 1)), { t: f.t, bands: f.bands, meditation: f.meditation, poor: f.poorSignal }],
      position: src instanceof RecordedSource ? src.position : s.position,
      length: src instanceof RecordedSource ? src.length : s.length,
      status: s.sourceId.startsWith('headset') ? '' : s.status,
    }));
    emit({ quality, metrics: smoothed, dt: 1 });
  }, [emit]);

  const manualTimer = useRef(null);
  // Stand-in signals only run while music sounds; a headset is a real
  // reading and keeps going (pairing needs it), though the law ignores it.
  const listening = useRef(false);
  const standIn = (id) => !id.startsWith('headset');
  const startTimers = useCallback(async (id) => {
    if (id === 'manual') {
      window.clearInterval(manualTimer.current);
      manualTimer.current = window.setInterval(() => emit({ quality: 'good', manual: true, dt: 0.25 }), 250);
      return;
    }
    const src = sources.current[id];
    await src.start(onEvent);
    running.current = src;
  }, [emit, onEvent]);
  const stopCurrent = useCallback(() => {
    window.clearInterval(manualTimer.current);
    manualTimer.current = null;
    if (running.current) { running.current.stop(); running.current = null; }
  }, []);

  /** Switch source. The headset must be chosen from a click, since the browser asks for a port. */
  const current = useRef(saved.sourceId);
  const selectSource = useCallback(async (id) => {
    const previous = current.current;
    stopCurrent();
    for (const e of Object.values(emas.current)) e.reset();
    current.current = id;
    setState((s) => ({ ...s, sourceId: id, label: LABELS[id], status: '', quality: 'good', metrics: null, shares: null, history: [], frames: 0, headset: null }));
    try {
      // A stand-in starts (and shows its first frame) only to rest again if nothing is playing.
      await startTimers(id);
      if (standIn(id) && !listening.current && current.current === id) stopCurrent();
      if (!id.startsWith('headset')) persist({ sourceId: id });
      return true;
    } catch (err) {
      const headset = id.startsWith('headset');
      const back = headset && !previous.startsWith('headset') ? previous : 'recorded';
      const cancelled = err instanceof DOMException && err.name === 'NotFoundError';
      const text = headset
        ? (cancelled ? 'No port was chosen.' : `The headset could not be opened: ${err instanceof Error ? err.message : String(err)}.`)
        : `This source could not start: ${err instanceof Error ? err.message : String(err)}`;
      if (id !== back) await selectSourceRef.current(back);
      setState((s) => ({ ...s, status: text }));
      return false;
    }
  }, [persist, stopCurrent, startTimers]);

  /** Simulated headset only: switch it off for ten seconds to try the drop and the reconnection. */
  const simulateDrop = useCallback(() => sources.current['headset-sim'].simulateDrop(10), []);

  /** Called by the engine when music starts or stops sounding. */
  const setListening = useCallback((on) => {
    if (listening.current === on) return;
    listening.current = on;
    setState((s) => ({ ...s, resting: !on }));
    const id = current.current;
    if (!standIn(id)) return;
    if (on) { if (!running.current && !(id === 'manual' && manualTimer.current)) void startTimers(id); }
    else stopCurrent();
  }, [startTimers, stopCurrent]);
  const selectSourceRef = useRef(selectSource);
  selectSourceRef.current = selectSource;

  const setManual = useCallback((mode, value) => {
    const [lo, hi] = PRESETS[mode].control.range;
    const v = Math.min(hi, Math.max(lo, value));
    manualRef.current = { ...manualRef.current, [mode]: v };
    setState((s) => ({ ...s, manual: manualRef.current }));
    persist({ manual: manualRef.current });
  }, [persist]);

  /** The control input for a mode right now, or null when there is none yet. */
  const metricFor = useCallback((mode) => {
    const spec = PRESETS[mode].control;
    if (state.sourceId === 'manual') return manualRef.current[mode];
    return state.metrics ? state.metrics[spec.metric] : null;
  }, [state.sourceId, state.metrics]);

  useEffect(() => {
    void selectSourceRef.current(saved.sourceId);
    return () => stopCurrent();
  }, [saved.sourceId, stopCurrent]);

  const value = useMemo(() => ({
    ...state,
    headsetAvailable: webSerialAvailable(),
    manualRef,
    selectSource,
    setManual,
    setListening,
    simulateDrop,
    metricFor,
    subscribe,
  }), [state, selectSource, setManual, setListening, simulateDrop, metricFor, subscribe]);

  return <SignalContext.Provider value={value}>{children}</SignalContext.Provider>;
}

export function useSignal() {
  const ctx = useContext(SignalContext);
  if (!ctx) throw new Error('useSignal must be used inside SignalProvider');
  return ctx;
}

export { LABELS as SOURCE_LABELS };
