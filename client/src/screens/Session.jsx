/**
 * Sessions: greeting → configuration → mood before → rounds of music with
 * breaks → mood after. Time is counted only while the session plays, and
 * that is the duration the server records.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { apiJson, apiKeepalive } from '../api';
import { useData } from '../data/DataContext';
import { useEngine, useControl } from '../audio/EngineContext';
import { useSignal } from '../signal/SignalContext';
import { SESSION_PRESETS } from '../data/sessionPresets';
import { PRESETS } from '../engine/presets';
import { MOODS } from '../theme/themes';
import { MOOD_LABEL } from './Mood';
import { SessionRecord } from '../components/SessionRecord';
import { SessionTrace } from '../components/SessionTrace';
import { compactTrace, traceCsv } from '../scene/trace';
import { ModePicker } from '../components/ModePicker';
import { HistoryRings } from '../components/HistoryRings';
import { GrowthRings } from '../scene/GrowthRings';
import { ringOf } from '../scene/rings';
import { LiveScopes, EffectKeys } from '../components/ModulationPanel';
import { SourceLine } from '../components/SignalSheet';
import { Chip, GhostButton, PrimaryButton, SectionTitle } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { useMediaEvents } from '../ui/hooks';
import { useMediaSession } from '../audio/mediaSession';
import { endFadeSeconds, endVolume } from '../audio/fade';
import { PLACE, restLine, roundsLine } from './sessionWords';

// One-minute rounds exist only for checking the app (?short in the address).
const SHORT = typeof location !== 'undefined' && new URLSearchParams(location.search).has('short');
const SESSION_DURATIONS = SHORT ? [1, 15, 25, 30, 45, 60] : [15, 25, 30, 45, 60];
const BREAK_DURATIONS = SHORT ? [1, 5, 10, 15] : [5, 10, 15];
const DIRECTION = { deepening: 'deepening', holding: 'holding the preset', easing: 'easing' };

const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const spoken = (s) => {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min${r ? ` ${r} s` : ''}` : `${r} s`;
};

const PLAN_KEY = 'resonaite:plan';
/** A session left by closing or reloading the page: shown once on return. */
const LEFT_KEY = 'resonaite:left-session';
function loadLeft() {
  try {
    const v = JSON.parse(localStorage.getItem(LEFT_KEY) || 'null');
    return v && Date.now() - v.at < 7 * 864e5 ? v : null;
  } catch { return null; }
}
function loadPlan() {
  try { return JSON.parse(localStorage.getItem(PLAN_KEY) || '{}') || {}; } catch { return {}; }
}

function notifyIfHidden(enabled, title, body) {
  if (!enabled || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(title, { body, icon: '/favicon.svg' }); } catch { /* not supported */ }
}

export function Session({ theme, initialConfig, notify, onActiveChange, onPausedMain, registerSessionControls, onConnectHeadset, onEnded }) {
  const data = useData();
  const engine = useEngine();
  const signal = useSignal();
  const { controller, direction, spec: lawSpec, baseline, calibration } = useControl();

  const [phase, setPhase] = useState('greeting');
  const [left0, setLeft0] = useState(loadLeft);
  const dismissLeft = () => { setLeft0(null); try { localStorage.removeItem(LEFT_KEY); } catch { /* private browsing */ } };
  // The last plan is remembered; a suggestion from Home replaces it.
  const [mode, setModeState] = useState(initialConfig?.mode || engine.mode);
  const [planAtEntry] = useState(() => {
    const saved = loadPlan();
    return initialConfig ?? (saved.mode && saved.mode !== mode ? SESSION_PRESETS[mode] : { ...SESSION_PRESETS[mode], ...saved });
  });
  const [sessionLen, setSessionLen] = useState(planAtEntry.sessionLen);
  const [breakLen, setBreakLen] = useState(planAtEntry.breakLen);
  const [rounds, setRounds] = useState(planAtEntry.rounds);
  useEffect(() => {
    try { localStorage.setItem(PLAN_KEY, JSON.stringify({ sessionLen, breakLen, rounds, mode })); } catch { /* private browsing */ }
  }, [sessionLen, breakLen, rounds, mode]);
  function chooseMode(next) {
    if (next === mode) return;
    setMode(next);
    const preset = SESSION_PRESETS[next];
    setSessionLen(preset.sessionLen);
    setBreakLen(preset.breakLen);
    setRounds(preset.rounds);
  }
  // Choosing a mode here sets the engine's mode too, so the whole app agrees on it.
  const setMode = useCallback((m) => { setModeState(m); engine.setMode(m); }, [engine]);
  const [selected, setSelected] = useState([]);
  const [moodBefore, setMoodBefore] = useState(null);
  const [moodAfter, setMoodAfter] = useState(null);
  const [round, setRound] = useState(1);
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(0);
  const [track, setTrack] = useState(null);
  const [error, setError] = useState('');
  const [summary, setSummary] = useState(null);
  // Growth rings: per-second samples of depth and signal, one ring per minute.
  const [rings, setRings] = useState([]);
  const [currentRing, setCurrentRing] = useState(null);
  const minuteSamples = useRef([]);
  // The recorder: one row a second while the session's music plays.
  const trace = useRef([]);
  const [traceRows, setTraceRows] = useState([]);
  const startedAt = useRef(null);
  // Learn the listener's baseline in the first minute (not with the dial).
  const [learn, setLearn] = useState(null);
  const controlRef = useRef(null);
  const ringsRef = useRef([]);
  ringsRef.current = currentRing && currentRing.fraction > 0.15 ? [...rings, currentRing] : rings;
  const roundRef = useRef(1);
  roundRef.current = round;
  controlRef.current = {
    depthMul: controller.depthMul, quality: signal.quality, label: signal.label,
    bypass: engine.bypass || !engine.active, exaggerate: engine.exaggerate, absDepth: engine.active && !engine.bypass ? Math.min(PRESETS[mode].depth * controller.depthMul, PRESETS[mode].control.maxDepth) * (engine.exaggerate ? 4 : 1) : 0, depth: engine.active && !engine.bypass ? controller.depthMul * (engine.exaggerate ? 4 : 1) : 0, x: signal.sourceId === 'manual' ? signal.manual[mode] : signal.metrics?.[PRESETS[mode].control.metric] };

  const audio = useRef(null);
  const breakAudio = useRef(null);
  if (!audio.current) { audio.current = new Audio(); audio.current.preload = 'auto'; }
  if (!breakAudio.current) { breakAudio.current = new Audio(); breakAudio.current.loop = true; }
  const sessionId = useRef(null);
  const modeBefore = useRef(null);
  const focusSeconds = useRef(0);
  const roundsDone = useRef(0);
  const lastTick = useRef(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    engine.registerElement(audio.current);
    engine.registerElement(breakAudio.current);
  }, [engine]);

  // A suggestion from Home or a mode page arrives with its settings.
  const prevConfig = useRef(initialConfig);
  useEffect(() => {
    if (initialConfig && initialConfig !== prevConfig.current && !['session', 'break'].includes(phaseRef.current)) {
      prevConfig.current = initialConfig;
      setSessionLen(initialConfig.sessionLen);
      setBreakLen(initialConfig.breakLen);
      setRounds(initialConfig.rounds);
      setMode(initialConfig.mode);
      setPhase('greeting');
    }
  }, [initialConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tracks for the mode, chosen by default; the listener can change them.
  const modeName = PRESETS[mode].name;
  const library = data.tracks.filter((t) => t.source === 'library');
  useEffect(() => {
    setSelected(library.filter((t) => t.moodCategory === modeName).map((t) => t.id));
  }, [modeName, data.tracks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = library.filter((t) => selected.includes(t.id));
  const playlist = active.length ? active : library.filter((t) => t.moodCategory === modeName);

  // The element the session means to be playing, or null. A pause event from
  // any other element, or from this one after the session paused it, is the
  // session's own doing; a pause of this one is the listener's (or the OS's).
  const want = useRef(null);

  const play = useCallback(async (t) => {
    if (!t) return;
    setError('');
    const a = audio.current;
    want.current = a;
    a.src = t.streamUrl;
    setTrack(t);
    try { await engine.ensureAudio(); await a.play(); } catch (e) { setError(`“${t.title}” could not start: ${e.message}`); }
  }, [engine]);

  const step = useCallback((dir) => {
    const i = playlist.findIndex((t) => t.id === track?.id);
    void play(playlist[(i + dir + playlist.length) % playlist.length]);
  }, [playlist, track, play]);

  // Attached once (see useMediaEvents), so the step to the next piece is never lost mid-event.
  // Pieces that failed in a row: when every piece has failed, stop trying and say so.
  const failures = useRef(0);
  useMediaEvents(audio.current, {
    ended: () => step(1),
    playing: () => { failures.current = 0; },
    error: () => {
      if (!audio.current.src) return;
      failures.current += 1;
      if (failures.current >= Math.max(1, playlist.length)) {
        want.current = null;
        setRunning(false);
        setError('None of the pieces could be loaded. Check the connection, then press play to try again.');
        failures.current = 0;
        return;
      }
      setError('A piece failed to load; the next one is playing.');
      step(1);
    },
  });

  // Paused from outside the page (headphone button, lock screen, the OS),
  // the session pauses with it, so its button, clock and record agree.
  const outsidePause = (e) => {
    const el = e.currentTarget;
    if (el !== want.current || !el.paused || el.ended) return;
    want.current = null;
    setRunning(false);
  };
  const outsidePlay = (e) => {
    if (!['session', 'break'].includes(phaseRef.current)) return;
    const mine = phaseRef.current === 'break' ? breakAudio.current : audio.current;
    if (e.currentTarget !== mine) return;
    want.current = mine;
    setRunning(true);
  };
  useMediaEvents(audio.current, { pause: outsidePause, play: outsidePlay });
  useMediaEvents(breakAudio.current, { pause: outsidePause, play: outsidePlay });

  // One clock for both phases: counts down only while the session runs and its
  // music is actually sounding (a stalled load does not use up the round), and
  // adds the seconds that actually passed (so a throttled background tab stays
  // right). A break with no break music counts on its own.
  // A break counts by the clock whether or not its music plays (research P3: the audio clock may be suspended).
  const lastRound = phase === 'session' && round >= rounds;
  const fadeRef = useRef({ el: null, base: 1, seconds: 8 });
  fadeRef.current = lastRound
    ? { el: audio.current, base: 1, seconds: endFadeSeconds(mode) }
    : phase === 'break' ? { el: breakAudio.current, base: 0.7, seconds: 5 } : { el: null, base: 1, seconds: 8 };
  const counting = running && (engine.sounding || phase === 'break');
  const countingRef = useRef(counting);
  countingRef.current = counting;
  useEffect(() => {
    if (!counting) { lastTick.current = null; return undefined; }
    lastTick.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      // A background tab may tick once a minute; longer gaps (a sleeping computer) are not listening.
      const dt = Math.min(65, (now - lastTick.current) / 1000);
      lastTick.current = now;
      if (phaseRef.current === 'session') focusSeconds.current += dt;
      setLeft((l) => {
        const next = Math.max(0, l - dt);
        // The last round ends in a fade (long for sleep) instead of a cut; a break fades into the round.
        const f = fadeRef.current;
        if (f.el) f.el.volume = f.base * endVolume(next, f.seconds);
        return next;
      });
    }, 250);
    return () => window.clearInterval(id);
  }, [counting]);

  useEffect(() => {
    if (!counting || phase !== 'session') return undefined;
    const id = window.setInterval(() => {
      const c = controlRef.current;
      const [lo, hi] = PRESETS[mode].control.range;
      const sig = typeof c.x === 'number' ? Math.min(1, Math.max(0, (c.x - lo) / (hi - lo))) : 0.5;
      minuteSamples.current.push({ depth: c.depth, signal: sig });
      trace.current.push({
        t: trace.current.length + 1, round: roundRef.current,
        metric: typeof c.x === 'number' ? c.x : null, quality: c.quality, source: c.label,
        depthMul: c.depthMul, depth: c.absDepth, bypass: c.bypass, exaggerate: c.exaggerate,
      });
      if (minuteSamples.current.length >= 60) {
        const done = ringOf(minuteSamples.current);
        minuteSamples.current = [];
        setRings((r) => [...r, done]);
        setCurrentRing(null);
      } else {
        setCurrentRing(ringOf(minuteSamples.current));
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [counting, phase, mode]);

  const close = useCallback(async (after) => {
    if (!sessionId.current) return;
    try {
      await apiJson(`/api/sessions/${sessionId.current}`, {
        method: 'PATCH',
        body: JSON.stringify({ durationSeconds: Math.round(focusSeconds.current), roundsCompleted: roundsDone.current, moodAfter: after ?? null, rings: ringsRef.current, trace: compactTrace(trace.current) }),
      });
    } catch (e) {
      setError(`The session could not be saved: ${e.message}`);
    }
  }, []);

  // Closing the tab or leaving mid-session keeps what was listened to:
  // the record is saved as it stands, rings included.
  useEffect(() => {
    const leave = () => {
      if (!sessionId.current || !['session', 'break'].includes(phaseRef.current)) return;
      try { localStorage.setItem(LEFT_KEY, JSON.stringify({ seconds: Math.round(focusSeconds.current), at: Date.now() })); } catch { /* private browsing */ }
      // Saving twice is harmless: the second write carries the same values.
      apiKeepalive(`/api/sessions/${sessionId.current}`, 'PATCH', {
        durationSeconds: Math.round(focusSeconds.current), roundsCompleted: roundsDone.current, moodAfter: null, rings: ringsRef.current,
        trace: compactTrace(trace.current),
      });
    };
    window.addEventListener('pagehide', leave);
    window.addEventListener('resonaite:leaving', leave);
    return () => { window.removeEventListener('pagehide', leave); window.removeEventListener('resonaite:leaving', leave); };
  }, []);

  const toBreak = useCallback(() => {
    // Only a round whose clock ran out counts as finished (set by the time's-up effect).
    want.current = null;
    audio.current.pause();
    const pool = library.filter((t) => t.moodCategory === 'Relax');
    const pick = pool[round % Math.max(pool.length, 1)];
    if (!pick) breakAudio.current.removeAttribute('src');
    if (pick) {
      breakAudio.current.src = pick.streamUrl;
      breakAudio.current.volume = 0.7;
      want.current = breakAudio.current;
      void breakAudio.current.play().catch(() => {});
    }
    // A break is a rest from the pulse too: the piece plays as recorded (research C1, C6).
    engine.setResting(true);
    if (mode !== 'sleep') void engine.bell();
    setPhase('break');
    setLeft(breakLen * 60);
  }, [round, library, engine, breakLen, mode]);

  const finish = useCallback((early) => {
    roundsDone.current = early ? roundsDone.current : rounds;
    setRunning(false);
    want.current = null;
    audio.current.pause();
    breakAudio.current.pause();
    setSummary({ seconds: Math.round(focusSeconds.current), rounds: roundsDone.current, early, stoppedIn: phaseRef.current === 'break' ? 'break' : 'round', round });
    setTraceRows(trace.current.slice());
    engine.cancelCalibration();
    engine.setResting(false);
    setPhase('complete');
    engine.setMode(mode);
    onEnded?.(track);
    void close(null).then(() => data.refreshStats());
    onActiveChange(false);
    // Nothing pops up at the end of a sleep session.
    if (mode !== 'sleep') notifyIfHidden(notify, 'Session complete', `${spoken(focusSeconds.current)} of ${PRESETS[mode].name}.`);
    window.setTimeout(() => { audio.current.volume = 1; }, 0);
  }, [round, rounds, onActiveChange, notify, mode, close, engine, onEnded, track, data]);

  const nextRound = useCallback(() => {
    want.current = null;
    breakAudio.current.pause();
    if (round >= rounds) { finish(false); return; }
    setRound((r) => r + 1);
    engine.setResting(false);
    engine.setMode(mode);
    audio.current.volume = 1;
    if (mode !== 'sleep') void engine.bell();
    setPhase('session');
    setLeft(sessionLen * 60);
    setRunning(true);
    want.current = audio.current;
    void audio.current.play().catch(() => step(1));
    notifyIfHidden(notify, 'Break over', `Round ${round + 1} of ${rounds} is starting.`);
  }, [round, rounds, finish, engine, mode, sessionLen, notify, step]);

  // Time's up.
  useEffect(() => {
    if (!running || left > 0) return;
    if (phase === 'session') {
      roundsDone.current = round;
      if (round >= rounds) finish(false); else toBreak();
    }
    else if (phase === 'break') nextRound();
  }, [left, running, phase, round, rounds, toBreak, nextRound, finish]);

  const start = async () => {
    setError('');
    try {
      await engine.ensureAudio();
    } catch (e) {
      setError(`Audio could not start: ${e.message}`);
      return;
    }
    onPausedMain();
    dismissLeft();
    failures.current = 0;
    audio.current.volume = 1;
    modeBefore.current = engine.mode;
    engine.setMode(mode);
    engine.setActive(true);
    focusSeconds.current = 0;
    roundsDone.current = 0;
    minuteSamples.current = [];
    trace.current = [];
    setTraceRows([]);
    startedAt.current = new Date();
    setRings([]);
    setCurrentRing(null);
    setRound(1);
    setPhase('session');
    setLeft(sessionLen * 60);
    setRunning(true);
    onActiveChange(true);
    if ((learn === null ? !baseline : learn) && signal.sourceId !== 'manual' && engine.adaptive) engine.startCalibration();
    void play(playlist[0]);
    try {
      const d = await apiJson('/api/sessions', { method: 'POST', body: JSON.stringify({ presetName: mode, moodBefore }) });
      sessionId.current = d.sessionId;
    } catch (e) {
      setError(`The session will play, but it could not be recorded: ${e.message}`);
    }
  };

  const toggle = () => {
    if (running) {
      want.current = null;
      setRunning(false);
      const el = phase === 'break' ? breakAudio.current : audio.current;
      engine.pauseSoftly(el);
      (el === audio.current ? breakAudio.current : audio.current).pause();
    }
    else {
      setRunning(true);
      const el = phase === 'break' ? breakAudio.current : audio.current;
      want.current = el;
      void engine.ensureAudio().then(() => el.play()).catch(() => {});
    }
  };

  // The session is saved when it ends; a mood chosen afterwards is added to it straight away.
  const chooseMoodAfter = (m) => {
    const next = moodAfter === m ? null : m;
    setMoodAfter(next);
    void close(next).then(() => data.refreshStats());
  };

  const done = async () => {
    sessionId.current = null;
    setMoodBefore(null);
    setMoodAfter(null);
    setSummary(null);
    setPhase('greeting');
    void data.refreshStats();
  };

  // While no session runs, the screen follows the engine's mode, so every label agrees.
  useEffect(() => {
    if ((phase === 'greeting' || phase === 'config') && engine.mode !== mode) setModeState(engine.mode);
  }, [engine.mode, phase]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lock screen, media keys and headphone buttons drive the session while it runs.
  const inSession = phase === 'session' || phase === 'break';
  const breakPiece = phase === 'break' ? library.find((t) => breakAudio.current.src.endsWith(t.streamUrl)) : null;
  const shown = phase === 'break' ? (breakPiece ? { ...breakPiece, moodCategory: 'Relax' } : null) : track;
  useMediaSession(inSession, shown ? { title: shown.title, artist: shown.artist, album: phase === 'break' ? `Break after round ${round}` : `${PRESETS[mode].name} session, round ${round} of ${rounds}`, mode: phase === 'break' ? 'relax' : mode } : null, running, {
    play: () => { if (!running) toggle(); },
    pause: () => { if (running) toggle(); },
    stop: () => finish(true),
    nexttrack: phase === 'session' ? () => step(1) : undefined,
    previoustrack: phase === 'session' ? () => step(-1) : undefined,
  });

  // Space and the arrow keys reach the session player while a session runs.
  useEffect(() => {
    registerSessionControls(phase === 'session' || phase === 'break' ? { toggle, next: () => step(1), prev: () => step(-1) } : null);
  });

  useEffect(() => () => { audio.current.pause(); breakAudio.current.pause(); engine.setResting(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Learning is offered with a real or stand-in signal and the adaptive law on; by default only when there is no baseline yet.
  const canLearn = signal.sourceId !== 'manual' && engine.adaptive;
  const learnNow = learn === null ? !baseline : learn;
  const totalMin = rounds * sessionLen + (rounds - 1) * breakLen;
  const plan = rounds === 1 ? `One ${sessionLen}-minute round` :
    `${rounds} rounds of ${sessionLen} minutes with ${breakLen} minutes between rounds`;

  if (phase === 'greeting' || phase === 'config') {
    const editing = phase === 'config';
    return (
      <div className="r-main r-page">
        <header className="r-arrival r-arrival-sm">
          <h1 className="r-display" style={{ fontFamily: SERIF }}>Plan a session</h1>

          {left0 && (
            <p className="r-note r-left-note" role="status">
              Your last session stopped after {spoken(left0.seconds)} when the page closed. It is saved in your rings.{' '}
              <button type="button" className="r-linkbtn" onClick={dismissLeft}>Dismiss</button>
            </p>
          )}
        </header>

        <section className="r-start" aria-label="Plan the session">
          <ModePicker value={mode} onChange={chooseMode} />
          <p className="r-start-plan" aria-live="polite">{plan}</p>

          {error && <p className="r-error" role="alert">{error}</p>}
          <div className="r-start-actions">
            <PrimaryButton theme={theme} onClick={start} disabled={!playlist.length}><Play size={18} aria-hidden="true" /> Start · {totalMin} min</PrimaryButton>
            {!editing && <button type="button" className="r-linkbtn" onClick={() => setPhase('config')}>Change the plan</button>}
          </div>
          {editing && (
            <div className="r-start-edit">
              <fieldset className="r-fieldset"><legend>Length of each round</legend>
                <div className="r-chip-row">{SESSION_DURATIONS.map((d) => <Chip key={d} theme={theme} on={sessionLen === d} onClick={() => setSessionLen(d)}>{d} min</Chip>)}</div>
              </fieldset>
              <fieldset className="r-fieldset"><legend>Rounds</legend>
                <div className="r-chip-row">{[1, 2, 3, 4, 5, 6].map((r) => <Chip key={r} theme={theme} on={rounds === r} onClick={() => setRounds(r)}>{r}</Chip>)}</div>
              </fieldset>
              {rounds > 1 && (
                <fieldset className="r-fieldset"><legend>Break between rounds</legend>
                  <div className="r-chip-row">{BREAK_DURATIONS.map((d) => <Chip key={d} theme={theme} on={breakLen === d} onClick={() => setBreakLen(d)}>{d} min</Chip>)}</div>
                </fieldset>
              )}
              <fieldset className="r-fieldset"><legend>How do you feel now? <span className="r-optional">Optional</span></legend>
                <div className="r-chip-row" role="group" aria-label="Mood before">
                  {MOODS.map((m) => <Chip key={m} theme={theme} on={moodBefore === m} onClick={() => setMoodBefore(moodBefore === m ? null : m)}>{MOOD_LABEL[m]}</Chip>)}
                </div>
              </fieldset>
              <details className="r-disclose">
                <summary>Music: {selected.length} of {library.length} pieces chosen</summary>
                <ul className="r-checklist">
                  {library.map((t) => (
                    <li key={t.id}>
                      <label>
                        <input type="checkbox" checked={selected.includes(t.id)} onChange={() => setSelected((x) => (x.includes(t.id) ? x.filter((y) => y !== t.id) : [...x, t.id]))} />
                        <span style={{ fontFamily: SERIF }}>{t.title}</span>
                        <span>{t.artist} · {t.moodCategory}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </details>
            </div>
          )}

          <details className="r-home-drawer">
            <summary>{signal.sourceId.startsWith('headset') ? 'Headset settings' : signal.sourceId === 'recorded' ? 'Using a sample recording' : signal.label}</summary>
          <div className="r-start-signal">
            <SourceLine theme={theme} compact />
            <button type="button" className="r-linkbtn" onClick={onConnectHeadset}>{signal.sourceId.startsWith('headset') ? 'Headset connection' : 'Connect a headset'}</button>
          </div>
          {canLearn && (
            <div className="r-setrow r-start-baseline">
              <span>
                <span className="r-switch-label">Learn my baseline in the first minute</span>
                <span className="r-note">
                  {baseline
                    ? `Your ${lawSpec.metricLabel.toLowerCase()} usually sits near ${baseline.median.toFixed(2)}, so the law is centred there. Learning again replaces it.`
                    : `For a minute the preset holds while your readings are gathered; then the law centres on your own ${lawSpec.metricLabel.toLowerCase()} instead of a typical one.`}
                </span>
              </span>
              <button type="button" role="switch" aria-checked={learnNow} aria-label="Learn my baseline in the first minute" className="r-switch" onClick={() => setLearn(!learnNow)}
                style={{ background: learnNow ? theme.colors.accent : theme.colors.glassBorder }}>
                <span className="r-switch-knob" />
              </button>
            </div>
          )}
          </details>
        </section>

        {data.stats?.totalSessions > 0 && <>
        <SectionTitle theme={theme} note={data.stats?.totalSessions ? `${data.stats.totalSessions} finished · ${Math.round(data.stats.totalSeconds / 60)} min` : undefined}>Your rings</SectionTitle>
        <div className="r-rings-wide">
          <HistoryRings theme={theme} size={260} />
          <SessionRecord theme={theme} limit={8} size={88} empty="Finished sessions gather here, newest first, each as its own small cross-section." />
        </div>
        </>}
      </div>
    );
  }

  if (phase === 'session') {
    const progress = 1 - left / (sessionLen * 60);
    const count = rings.length + (currentRing ? 1 : 0);
    return (
      <div className="r-main r-page r-page-session">
        <h1 className="r-sr">{PRESETS[mode].name} session</h1>
        <p className="r-session-line">
          <span>{PRESETS[mode].name} · {PRESETS[mode].rateHz} Hz</span>
          <span>Round {round} of {rounds}</span>
        </p>
        <div className="r-timer" aria-label={`${count} ${count === 1 ? 'ring' : 'rings'} so far`}>
          <GrowthRings theme={theme} rings={rings} current={currentRing} progress={progress} size={300} />
          <div className="r-timer-text" role="timer" aria-live="off">
            <span style={{ fontFamily: SERIF }}>{clock(left)}</span>
            <span>{running ? 'left in this round' : 'paused'}</span>
          </div>
        </div>
        <p className="r-session-track" style={{ fontFamily: SERIF }}>{track ? `${track.title}, ${track.artist}` : 'Finding the first piece…'}</p>
        <div className="r-transport">
          <button type="button" className="r-icon-btn" onClick={() => step(-1)} aria-label="Previous piece"><SkipBack size={22} /></button>
          <button type="button" className="r-play r-play-big" onClick={toggle} aria-label={running ? 'Pause the session' : 'Resume the session'}
            style={{ background: theme.colors.accent, color: theme.colors.bg1 }}>
            {running ? <Pause size={24} /> : <Play size={24} style={{ marginLeft: 2 }} />}
          </button>
          <button type="button" className="r-icon-btn" onClick={() => step(1)} aria-label="Next piece"><SkipForward size={22} /></button>
        </div>
        {error && <p className="r-error" role="alert">{error}</p>}
        <div className="r-session-actions">
          {round < rounds && <GhostButton theme={theme} onClick={() => toBreak()}>Take the break now</GhostButton>}
          <button type="button" className="r-linkbtn r-link-quiet" onClick={() => finish(true)}>End the session</button>
        </div>
        <details className="r-instruments" onToggle={(e) => {
          // Opened, the instruments come into view above the bottom bar instead of under it.
          if (e.currentTarget.open) {
            const el = e.currentTarget;
            requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }));
          }
        }}>
          <summary>{calibration
            ? `Learning your baseline: ${calibration.of - calibration.seconds} s to go, the preset holds`
            : `Instruments: depth ×${controller.depthMul.toFixed(2)}, ${engine.adaptive ? DIRECTION[direction] : 'fixed'}`}</summary>
          <div className="r-session-engine">
            <EffectKeys theme={theme} />
            <div className="r-instr-source">
              <SourceLine theme={theme} />
              <button type="button" className="r-linkbtn" onClick={onConnectHeadset}>{signal.sourceId.startsWith('headset') ? 'Headset connection' : 'Connect a headset'}</button>
            </div>
            <LiveScopes theme={theme} playing={running} height={96} />
          </div>
        </details>
      </div>
    );
  }

  if (phase === 'break') {
    return (
      <div className="r-main r-page r-page-session">
        <h1 className="r-sr">{PRESETS[mode].name} session</h1>
        <p className="r-session-line"><span>Break</span><span>After round {round} of {rounds}</span></p>
        <div className="r-timer r-timer-break">
          <div className="r-timer-text" role="timer" aria-live="off">
            <span style={{ fontFamily: SERIF }}>{clock(left)}</span>
            <span>{running ? 'until the next round' : 'paused'}</span>
          </div>
        </div>
        <p className="r-session-track" style={{ fontFamily: SERIF }}>A slower piece, without the pulse.</p>
        <div className="r-session-actions">
          <PrimaryButton theme={theme} onClick={nextRound}>{round >= rounds ? 'Finish' : 'Start the next round now'}</PrimaryButton>
          <GhostButton theme={theme} onClick={toggle}>{running ? 'Pause' : 'Resume'}</GhostButton>
          <button type="button" className="r-linkbtn r-link-quiet" onClick={() => finish(true)}>End the session</button>
        </div>
      </div>
    );
  }

  // Complete: already saved; the mood can be added.
  const finalRings = ringsRef.current;
  const csvName = `resonaite-${mode}-${(startedAt.current || new Date()).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.csv`;
  const csvHref = traceRows.length
    ? `data:text/csv;charset=utf-8,${encodeURIComponent(traceCsv(traceRows, {
      mode: PRESETS[mode].name, rateHz: PRESETS[mode].rateHz, started: (startedAt.current || new Date()).toISOString(),
      metric: `${lawSpec.metricLabel} (${lawSpec.metricFormula})`, baseline: baseline ? baseline.median.toFixed(3) : 'preset',
    }))}`
    : '#';
  const meanDepth = finalRings.length ? finalRings.reduce((x, r) => x + r.depth, 0) / finalRings.length : 0;
  return (
    <div className="r-main r-page r-page-session r-page-summary">
      <div className="r-summary">
        <div className="r-summary-rings">
          <GrowthRings theme={theme} rings={finalRings} current={null} progress={1} size={260} />
        </div>
        <div className="r-summary-body">
          <p className="r-eyebrow">{PRESETS[mode].name} · saved to your rings</p>
          {/* The end is a rest, not a report: the time and the place first, the numbers on request. */}
          <h1 className="r-display r-summary-title" style={{ fontFamily: SERIF }}>{summary ? `${restLine(summary.seconds)} ${PLACE[theme.id] || 'outside'}.` : 'Session saved.'}</h1>
          <p className="r-lede">{summary ? roundsLine(summary, rounds) : ''}</p>
          <details className="r-disclose r-summary-details">
            <summary>Details</summary>
            <dl className="r-stats r-stats-3">
              <div><dt>Listened</dt><dd>{summary ? spoken(summary.seconds) : '–'}</dd></div>
              <div><dt>Rounds finished</dt><dd>{summary ? `${summary.rounds} of ${rounds}` : '–'}</dd></div>
              <div><dt>Pulse, on average</dt><dd>{meanDepth ? `${meanDepth.toFixed(2)} × preset` : 'preset'}</dd></div>
            </dl>
          </details>
          <fieldset className="r-fieldset" style={{ marginTop: 18 }}><legend>How do you feel now? <span className="r-optional">Optional</span></legend>
            <div className="r-chip-row" role="group" aria-label="Mood after">
              {MOODS.map((m) => <Chip key={m} theme={theme} on={moodAfter === m} onClick={() => chooseMoodAfter(m)}>{MOOD_LABEL[m]}</Chip>)}
            </div>
          </fieldset>
          {error && <p className="r-error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
          <PrimaryButton theme={theme} style={{ marginTop: 20 }} onClick={done}>Done</PrimaryButton>
        </div>
      </div>
      {traceRows.length > 1 && (
        <section className="r-summary-trace" aria-label="How the session went">
          <SessionTrace rows={traceRows} spec={lawSpec} theme={theme} />
          <p className="r-note">
            The line is your {lawSpec.metricLabel.toLowerCase()}, second by second; the shaded band is where the law holds the preset.
            The water below is how deep the pulse went, ×1 at the dashed mark.
            {' '}<a className="r-linkbtn" href={csvHref} download={csvName}>Download the record</a> (CSV, one row a second).
          </p>
        </section>
      )}
    </div>
  );
}
