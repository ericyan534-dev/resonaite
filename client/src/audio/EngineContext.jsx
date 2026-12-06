/**
 * The CIM engine for the whole app: one audio graph that the main player,
 * the session player and the break music all play through, the preset in
 * use, Bypass and ×4, and the continuous control law driven by the signal.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { PRESETS } from '../engine/presets';
import { appliedValues } from '../engine/cim';
import { initialState, step, targetsFor, direction, easeToPreset, HOLD_SECONDS } from '../control/law';
import { BASELINE_SECONDS, baselineOf, calibrate } from '../control/baseline';
import { useSignal } from '../signal/SignalContext';
import { hourNow, suggestedMode } from '../data/hour';

const EngineContext = createContext(null);
const ControlContext = createContext(null);
const STORE = 'resonaite:engine';
const BASELINES = 'resonaite:baselines';

/** Baselines are kept per signal source and mode: a person's alpha share is not their engagement. */
const baselineKey = (sourceId, mode) => `${sourceId}:${mode}`;
function loadBaselines() {
  try { return JSON.parse(localStorage.getItem(BASELINES) || '{}') || {}; } catch { return {}; }
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    return {
      active: s.active !== false,
      // Until the listener chooses, the mode is the hour's, as Home offers it.
      mode: PRESETS[s.mode] ? s.mode : suggestedMode(Math.floor(hourNow())),
      adaptive: s.adaptive !== false,
    };
  } catch {
    return { active: true, mode: suggestedMode(Math.floor(hourNow())), adaptive: true };
  }
}

export function EngineProvider({ children }) {
  const signal = useSignal();
  const saved = useRef(loadSaved()).current;
  const liveRef = useRef(null);
  const creating = useRef(null);
  const elements = useRef(new Set());

  const [active, setActive] = useState(saved.active);
  const [mode, setModeState] = useState(saved.mode);
  const [bypass, setBypassState] = useState(false);
  const [exaggerate, setExaggerateState] = useState(false);
  // A session's break: the music may play, but the pulse rests.
  const [resting, setRestingState] = useState(false);
  const [adaptive, setAdaptiveState] = useState(saved.adaptive);
  const [controller, setController] = useState(initialState());
  const [ready, setReady] = useState(false);
  const tabId = useRef(Math.random().toString(36).slice(2)).current;
  const channel = useRef(null);
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel('resonaite-playback');
    ch.onmessage = (e) => { if (e.data?.playing && e.data.playing !== tabId) liveRef.current?.pauseAll(); };
    channel.current = ch;
    return () => { ch.close(); channel.current = null; };
  }, [tabId]);
  // Whether any music is actually sounding. Everything that moves with the
  // engine (pulse, noise, meters, water, control law) follows this.
  const [sounding, setSounding] = useState(false);
  const soundingRef = useRef(false);
  const controllerRef = useRef(controller);

  const stateRef = useRef({ active, mode, bypass, exaggerate, adaptive, resting });
  stateRef.current = { active, mode, bypass, exaggerate, adaptive, resting };

  // Baseline calibration: a minute of readings sets the law to the person.
  const [baselines, setBaselines] = useState(loadBaselines);
  const baselinesRef = useRef(baselines);
  baselinesRef.current = baselines;
  const [calibration, setCalibration] = useState(null);
  const calibrationRef = useRef(null);
  const specFor = useCallback((m, sourceId) => {
    const b = baselinesRef.current[baselineKey(sourceId, m)];
    return b ? calibrate(PRESETS[m].control, b) : PRESETS[m].control;
  }, []);

  const engineState = useCallback(() => {
    const s = stateRef.current;
    const preset = PRESETS[s.mode];
    const ctl = s.adaptive ? controllerRef.current : initialState();
    return { preset, targets: targetsFor(preset, ctl), bypass: !s.active || s.bypass || s.resting, exaggerate: s.exaggerate };
  }, []);

  const push = useCallback(() => {
    liveRef.current?.engine.set(engineState());
  }, [engineState]);

  const persist = useCallback((patch) => {
    try {
      const cur = JSON.parse(localStorage.getItem(STORE) || '{}');
      localStorage.setItem(STORE, JSON.stringify({ ...cur, ...patch }));
    } catch { /* private browsing */ }
  }, []);

  /**
   * Make sure the audio graph exists and is running. Call it from a click
   * or key press, before playing: that is when browsers allow audio to start.
   */
  const ensureAudio = useCallback(async () => {
    if (!liveRef.current) {
      if (!creating.current) {
        // The audio graph (and its worklets) loads at the first press of Play, the gesture that may start sound anyway.
        creating.current = import('./live').then(({ LiveAudio }) => LiveAudio.create(engineState())).then((live) => {
          liveRef.current = live;
          for (const el of elements.current) live.attach(el);
          live.playback.subscribe((on) => {
            soundingRef.current = on;
            setSounding(on);
            // One tab plays at a time: starting here pauses the others.
            if (on) channel.current?.postMessage({ playing: tabId });
          });
          soundingRef.current = live.playback.sounding;
          setSounding(live.playback.sounding);
          // Read-only state for checking the app from the console or a test browser.
          window.__resonaiteAudio = () => ({ ctx: live.ctx.state, sounding: live.playback.sounding, applied: live.engine.applied(), worklet: live.modulatorInWorklet });
          setReady(true);
          return live;
        });
      }
      await creating.current;
    }
    await liveRef.current.wakeForPlay();
    return liveRef.current;
  }, [engineState]);

  /** Pause with a short fade, as a music app does; falls back to a plain pause. */
  const pauseSoftly = useCallback((el) => {
    if (liveRef.current) void liveRef.current.pauseSoftly(el); else el.pause();
  }, []);

  /** A soft bell at the turn between a round and a break, if the listener wants one. */
  const bell = useCallback(async () => {
    try { if (localStorage.getItem('resonaite:bell') === 'off') return; } catch { /* private browsing */ }
    const live = liveRef.current;
    if (!live) return;
    await live.resume();
    live.bell();
  }, []);

  /** Register an <audio> element so it plays through the engine. */
  const registerElement = useCallback((el) => {
    elements.current.add(el);
    liveRef.current?.attach(el);
  }, []);

  const setMode = useCallback((id) => {
    setModeState(id);
    stateRef.current = { ...stateRef.current, mode: id };
    controllerRef.current = { ...initialState() };
    setController(controllerRef.current);
    liveRef.current?.setBand(PRESETS[id]);
    persist({ mode: id });
    push();
  }, [persist, push]);

  const setActiveMod = useCallback((on) => {
    setActive(on);
    stateRef.current = { ...stateRef.current, active: on };
    persist({ active: on });
    push();
  }, [persist, push]);

  const setBypass = useCallback((on) => {
    setBypassState(on);
    stateRef.current = { ...stateRef.current, bypass: on };
    push();
  }, [push]);

  const setResting = useCallback((on) => {
    setRestingState(on);
    stateRef.current = { ...stateRef.current, resting: on };
    push();
  }, [push]);

  const setExaggerate = useCallback((on) => {
    setExaggerateState(on);
    stateRef.current = { ...stateRef.current, exaggerate: on };
    push();
  }, [push]);

  const setAdaptive = useCallback((on) => {
    setAdaptiveState(on);
    stateRef.current = { ...stateRef.current, adaptive: on };
    persist({ adaptive: on });
    push();
  }, [persist, push]);

  // The control loop: each signal sample moves the controller one step.
  useEffect(() => signal.subscribe((sample) => {
    const s = stateRef.current;
    // The law only moves while music is being shaped; paused, it holds.
    if (!soundingRef.current || !s.adaptive || sample.quality !== 'good') return;
    const base = PRESETS[s.mode].control;
    const x = sample.manual ? signal.manualRef.current[s.mode] : sample.metrics?.[base.metric];
    if (typeof x !== 'number') return;
    const cal = calibrationRef.current;
    if (cal && !sample.manual) {
      // While learning the baseline the preset holds; each good reading is kept.
      cal.values.push(x);
      if (cal.values.length >= BASELINE_SECONDS) {
        const b = baselineOf(cal.values);
        if (b) {
          const next = { ...baselinesRef.current, [cal.key]: { ...b, at: Date.now() } };
          baselinesRef.current = next;
          setBaselines(next);
          try { localStorage.setItem(BASELINES, JSON.stringify(next)); } catch { /* private browsing */ }
        }
        calibrationRef.current = null;
        setCalibration(null);
      } else {
        setCalibration({ key: cal.key, seconds: cal.values.length, of: BASELINE_SECONDS });
      }
      return;
    }
    controllerRef.current = step(specFor(s.mode, signal.sourceId), controllerRef.current, x, sample.dt);
    setController(controllerRef.current);
    push();
  }), [signal, push, specFor]);

  /** Start learning the baseline for the current source and mode (not for the dial). */
  const startCalibration = useCallback(() => {
    if (signal.sourceId === 'manual') return false;
    const key = baselineKey(signal.sourceId, stateRef.current.mode);
    calibrationRef.current = { key, values: [] };
    controllerRef.current = initialState();
    setController(controllerRef.current);
    setCalibration({ key, seconds: 0, of: BASELINE_SECONDS });
    push();
    return true;
  }, [signal.sourceId, push]);

  const cancelCalibration = useCallback(() => {
    calibrationRef.current = null;
    setCalibration(null);
  }, []);

  /** Forget the baseline for the current source and mode: back to the preset's anchors. */
  const clearBaseline = useCallback(() => {
    const key = baselineKey(signal.sourceId, stateRef.current.mode);
    const next = { ...baselinesRef.current };
    delete next[key];
    baselinesRef.current = next;
    setBaselines(next);
    try { localStorage.setItem(BASELINES, JSON.stringify(next)); } catch { /* private browsing */ }
  }, [signal.sourceId]);

  // No reading (contact lost, headset gone): hold the last setting for a while, then ease back to the
  // preset. Only while music sounds; at rest the law does nothing at all.
  const noReading = signal.quality !== 'good' && signal.sourceId !== 'manual';
  useEffect(() => {
    if (!noReading || !sounding || !adaptive) return undefined;
    let waited = 0;
    const id = window.setInterval(() => {
      waited += 1;
      if (waited <= HOLD_SECONDS) return;
      const before = controllerRef.current;
      const next = easeToPreset(PRESETS[stateRef.current.mode].control, before, 1);
      if (next.depthMul === before.depthMul && next.bedDb === before.bedDb && next.noiseDb === before.noiseDb) return;
      controllerRef.current = next;
      setController(next);
      push();
    }, 1000);
    return () => window.clearInterval(id);
  }, [noReading, sounding, adaptive, push]);

  // A change of source or mode ends a calibration that was for another one.
  useEffect(() => {
    const cal = calibrationRef.current;
    if (cal && cal.key !== baselineKey(signal.sourceId, mode)) { calibrationRef.current = null; setCalibration(null); }
  }, [signal.sourceId, mode]);

  // Stand-in signals (the recording, the simulation, the dial) pause with the music.
  const { setListening } = signal;
  useEffect(() => { setListening?.(sounding); }, [sounding, setListening]);

  // A new source starts from the preset.
  useEffect(() => {
    controllerRef.current = initialState();
    setController(controllerRef.current);
    push();
  }, [signal.sourceId, push]);

  const value = useMemo(() => ({
    live: liveRef,
    ready,
    sounding,
    active, mode, bypass, exaggerate, adaptive, resting,
    preset: PRESETS[mode],
    ensureAudio, registerElement, pauseSoftly, bell,
    startCalibration, cancelCalibration, clearBaseline,
    setMode, setActive: setActiveMod, setBypass, setExaggerate, setAdaptive, setResting,
  }), [ready, sounding, active, mode, bypass, exaggerate, adaptive, resting, setResting, ensureAudio, registerElement, pauseSoftly, bell,
    startCalibration, cancelCalibration, clearBaseline,
    setMode, setActiveMod, setBypass, setExaggerate, setAdaptive]);

  // Changes every signal frame; only the displays read it.
  const control = useMemo(() => {
    const preset = PRESETS[mode];
    const ctl = adaptive ? controller : initialState();
    const st = { preset, targets: targetsFor(preset, ctl), bypass: !active || bypass || resting, exaggerate };
    // `applied` is what the engine would add while music plays; `resting` says it is adding nothing now.
    const key = baselineKey(signal.sourceId, mode);
    const baseline = signal.sourceId === 'manual' ? null : baselines[key] || null;
    const spec = baseline ? calibrate(preset.control, baseline) : preset.control;
    return {
      controller: ctl, applied: appliedValues(st), targets: st.targets, direction: direction(ctl), resting: !sounding,
      // The law as it applies to this person: the preset's, or moved to their baseline.
      spec, baseline, calibration: calibration && calibration.key === key ? calibration : null,
    };
  }, [mode, adaptive, controller, active, bypass, exaggerate, resting, sounding, baselines, calibration, signal.sourceId]);

  return (
    <EngineContext.Provider value={value}>
      <ControlContext.Provider value={control}>{children}</ControlContext.Provider>
    </EngineContext.Provider>
  );
}

export function useEngine() {
  const ctx = useContext(EngineContext);
  if (!ctx) throw new Error('useEngine must be used inside EngineProvider');
  return ctx;
}

export function useControl() {
  const ctx = useContext(ControlContext);
  if (!ctx) throw new Error('useControl must be used inside EngineProvider');
  return ctx;
}
