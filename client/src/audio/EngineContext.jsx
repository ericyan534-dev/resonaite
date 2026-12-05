/**
 * The CIM engine for the whole app: one audio graph that the main player,
 * the session player and the break music all play through, the preset in
 * use, Bypass and ×4, and the continuous control law driven by the signal.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { LiveAudio } from './live';
import { PRESETS } from '../engine/presets';
import { appliedValues } from '../engine/cim';
import { initialState, step, targetsFor, direction } from '../control/law';
import { useSignal } from '../signal/SignalContext';

const EngineContext = createContext(null);
const ControlContext = createContext(null);
const STORE = 'resonaite:engine';

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE) || '{}');
    return {
      active: s.active !== false,
      mode: PRESETS[s.mode] ? s.mode : 'focus',
      adaptive: s.adaptive !== false,
    };
  } catch {
    return { active: true, mode: 'focus', adaptive: true };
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
  const [adaptive, setAdaptiveState] = useState(saved.adaptive);
  const [controller, setController] = useState(initialState());
  const [ready, setReady] = useState(false);
  const controllerRef = useRef(controller);

  const stateRef = useRef({ active, mode, bypass, exaggerate, adaptive });
  stateRef.current = { active, mode, bypass, exaggerate, adaptive };

  const engineState = useCallback(() => {
    const s = stateRef.current;
    const preset = PRESETS[s.mode];
    const ctl = s.adaptive ? controllerRef.current : initialState();
    return { preset, targets: targetsFor(preset, ctl), bypass: !s.active || s.bypass, exaggerate: s.exaggerate };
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
        creating.current = LiveAudio.create(engineState()).then((live) => {
          liveRef.current = live;
          for (const el of elements.current) live.attach(el);
          setReady(true);
          return live;
        });
      }
      await creating.current;
    }
    await liveRef.current.resume();
    return liveRef.current;
  }, [engineState]);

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
    if (!s.adaptive || sample.quality !== 'good') return;
    const spec = PRESETS[s.mode].control;
    const x = sample.manual ? signal.manualRef.current[s.mode] : sample.metrics?.[spec.metric];
    if (typeof x !== 'number') return;
    controllerRef.current = step(spec, controllerRef.current, x, sample.dt);
    setController(controllerRef.current);
    push();
  }), [signal.subscribe, signal.manualRef, push]);

  // A new source starts from the preset.
  useEffect(() => {
    controllerRef.current = initialState();
    setController(controllerRef.current);
    push();
  }, [signal.sourceId, push]);

  const value = useMemo(() => ({
    live: liveRef,
    ready,
    active, mode, bypass, exaggerate, adaptive,
    preset: PRESETS[mode],
    ensureAudio, registerElement,
    setMode, setActive: setActiveMod, setBypass, setExaggerate, setAdaptive,
  }), [ready, active, mode, bypass, exaggerate, adaptive, ensureAudio, registerElement,
    setMode, setActiveMod, setBypass, setExaggerate, setAdaptive]);

  // Changes every signal frame; only the displays read it.
  const control = useMemo(() => {
    const preset = PRESETS[mode];
    const ctl = adaptive ? controller : initialState();
    const st = { preset, targets: targetsFor(preset, ctl), bypass: !active || bypass, exaggerate };
    return { controller: ctl, applied: appliedValues(st), targets: st.targets, direction: direction(ctl) };
  }, [mode, adaptive, controller, active, bypass, exaggerate]);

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
