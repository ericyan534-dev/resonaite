/**
 * Sessions: greeting → configuration → mood before → rounds of music with
 * breaks → mood after. Time is counted only while the session plays, and
 * that is the duration the server records.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { apiJson } from '../api';
import { useData } from '../data/DataContext';
import { useEngine, useControl } from '../audio/EngineContext';
import { useSignal } from '../signal/SignalContext';
import { PRESETS } from '../engine/presets';
import { MOODS } from '../theme/themes';
import { MOOD_LABEL } from './Mood';
import { NatureScene } from '../components/Nature';
import BreakCanvas from '../components/BreakCanvas';
import { LivingScene } from '../scene/LivingScene';
import { GrowthRings } from '../scene/GrowthRings';
import { ringOf } from '../scene/rings';
import { LiveScopes, EffectKeys } from '../components/ModulationPanel';
import { SourceLine } from '../components/SignalSheet';
import { BackLink, Chip, GhostButton, Panel, PrimaryButton } from '../ui/primitives';
import { SERIF } from '../ui/type';

const SESSION_DURATIONS = [1, 15, 25, 30, 45, 60];
const BREAK_DURATIONS = [1, 5, 10, 15];
const DIRECTION = { deepening: 'deepening', holding: 'holding the preset', easing: 'easing' };

const clock = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const spoken = (s) => {
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return m ? `${m} min${r ? ` ${r} s` : ''}` : `${r} s`;
};

function notifyIfHidden(enabled, title, body) {
  if (!enabled || !document.hidden || !('Notification' in window) || Notification.permission !== 'granted') return;
  try { new Notification(title, { body, icon: '/favicon.svg' }); } catch { /* not supported */ }
}

export function Session({ theme, initialConfig, notify, onActiveChange, onPausedMain, registerSessionControls, onConnectHeadset }) {
  const data = useData();
  const engine = useEngine();
  const signal = useSignal();
  const { controller, direction } = useControl();

  const [phase, setPhase] = useState(initialConfig ? 'config' : 'greeting');
  const [sessionLen, setSessionLen] = useState(initialConfig?.sessionLen || 25);
  const [breakLen, setBreakLen] = useState(initialConfig?.breakLen || 5);
  const [rounds, setRounds] = useState(initialConfig?.rounds || 4);
  const [mode, setMode] = useState(initialConfig?.mode || 'focus');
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
  const controlRef = useRef(null);
  controlRef.current = { depth: engine.active && !engine.bypass ? controller.depthMul * (engine.exaggerate ? 4 : 1) : 0, x: signal.sourceId === 'manual' ? signal.manual[mode] : signal.metrics?.[PRESETS[mode].control.metric] };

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
      setPhase('config');
    }
  }, [initialConfig]);

  // Tracks for the mode, chosen by default; the listener can change them.
  const modeName = PRESETS[mode].name;
  const library = data.tracks.filter((t) => t.source === 'library');
  useEffect(() => {
    setSelected(library.filter((t) => t.moodCategory === modeName).map((t) => t.id));
  }, [modeName, data.tracks.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const active = library.filter((t) => selected.includes(t.id));
  const playlist = active.length ? active : library.filter((t) => t.moodCategory === modeName);

  const play = useCallback(async (t) => {
    if (!t) return;
    setError('');
    const a = audio.current;
    a.src = t.streamUrl;
    setTrack(t);
    try { await engine.ensureAudio(); await a.play(); } catch (e) { setError(`“${t.title}” could not start: ${e.message}`); }
  }, [engine]);

  const step = useCallback((dir) => {
    const i = playlist.findIndex((t) => t.id === track?.id);
    void play(playlist[(i + dir + playlist.length) % playlist.length]);
  }, [playlist, track, play]);

  useEffect(() => {
    const a = audio.current;
    const ended = () => step(1);
    const failed = () => { if (a.src) setError('A track failed to load; the next one is playing.'); step(1); };
    a.addEventListener('ended', ended);
    a.addEventListener('error', failed);
    return () => { a.removeEventListener('ended', ended); a.removeEventListener('error', failed); };
  }, [step]);

  // One clock for both phases: counts down only while running, and adds the
  // seconds that actually passed (so a throttled background tab stays right).
  useEffect(() => {
    if (!running) { lastTick.current = null; return undefined; }
    lastTick.current = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      const dt = (now - lastTick.current) / 1000;
      lastTick.current = now;
      if (phaseRef.current === 'session') focusSeconds.current += dt;
      setLeft((l) => Math.max(0, l - dt));
    }, 250);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!running || phase !== 'session') return undefined;
    const id = window.setInterval(() => {
      const c = controlRef.current;
      const [lo, hi] = PRESETS[mode].control.range;
      const sig = typeof c.x === 'number' ? Math.min(1, Math.max(0, (c.x - lo) / (hi - lo))) : 0.5;
      minuteSamples.current.push({ depth: c.depth, signal: sig });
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
  }, [running, phase, mode]);

  const close = useCallback(async (after) => {
    if (!sessionId.current) return;
    try {
      await apiJson(`/api/sessions/${sessionId.current}`, {
        method: 'PATCH',
        body: JSON.stringify({ durationSeconds: Math.round(focusSeconds.current), roundsCompleted: roundsDone.current, moodAfter: after ?? null }),
      });
    } catch (e) {
      setError(`The session could not be saved: ${e.message}`);
    }
  }, []);

  const toBreak = useCallback(() => {
    roundsDone.current = Math.max(roundsDone.current, round);
    audio.current.pause();
    const pool = library.filter((t) => t.moodCategory === 'Relax');
    const pick = pool[round % Math.max(pool.length, 1)];
    if (pick) {
      breakAudio.current.src = pick.streamUrl;
      breakAudio.current.volume = 0.7;
      void breakAudio.current.play().catch(() => {});
    }
    engine.setMode('relax');
    setPhase('break');
    setLeft(breakLen * 60);
  }, [round, library, engine, breakLen]);

  const finish = useCallback((early) => {
    roundsDone.current = early ? roundsDone.current : rounds;
    setRunning(false);
    audio.current.pause();
    breakAudio.current.pause();
    setSummary({ seconds: Math.round(focusSeconds.current), rounds: roundsDone.current, early });
    setPhase('complete');
    if (modeBefore.current) engine.setMode(modeBefore.current);
    void close(null);
    onActiveChange(false);
    notifyIfHidden(notify, 'Session complete', `${spoken(focusSeconds.current)} of ${PRESETS[mode].name}.`);
  }, [rounds, onActiveChange, notify, mode, close, engine]);

  const nextRound = useCallback(() => {
    breakAudio.current.pause();
    if (round >= rounds) { finish(false); return; }
    setRound((r) => r + 1);
    engine.setMode(mode);
    setPhase('session');
    setLeft(sessionLen * 60);
    setRunning(true);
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
    modeBefore.current = engine.mode;
    engine.setMode(mode);
    engine.setActive(true);
    focusSeconds.current = 0;
    roundsDone.current = 0;
    minuteSamples.current = [];
    setRings([]);
    setCurrentRing(null);
    setRound(1);
    setPhase('session');
    setLeft(sessionLen * 60);
    setRunning(true);
    onActiveChange(true);
    void play(playlist[0]);
    try {
      const d = await apiJson('/api/sessions', { method: 'POST', body: JSON.stringify({ presetName: mode, moodBefore }) });
      sessionId.current = d.sessionId;
    } catch (e) {
      setError(`The session will play, but it could not be recorded: ${e.message}`);
    }
  };

  const toggle = () => {
    if (running) { setRunning(false); audio.current.pause(); breakAudio.current.pause(); }
    else {
      setRunning(true);
      void engine.ensureAudio().then(() => (phase === 'break' ? breakAudio.current : audio.current).play()).catch(() => {});
    }
  };

  const done = async () => {
    await close(moodAfter);
    sessionId.current = null;
    setMoodBefore(null);
    setMoodAfter(null);
    setSummary(null);
    setPhase('greeting');
  };

  // Space and the arrow keys reach the session player while a session runs.
  useEffect(() => {
    registerSessionControls(phase === 'session' || phase === 'break' ? { toggle, next: () => step(1), prev: () => step(-1) } : null);
  });

  useEffect(() => () => { audio.current.pause(); breakAudio.current.pause(); }, []);

  if (phase === 'greeting') {
    return (
      <div className="r-main r-narrow r-center">
        <NatureScene theme={theme} type="greeting" />
        <h1 className="r-h1" style={{ fontFamily: SERIF }}>Sessions</h1>
        <p className="r-lede" style={{ color: theme.colors.textDim, margin: '8px auto 24px' }}>
          A session plays music through one preset in rounds, with breaks between them, and records how long you listened.
        </p>
        <PrimaryButton theme={theme} onClick={() => setPhase('config')}>Set up a session</PrimaryButton>
      </div>
    );
  }

  if (phase === 'config') {
    return (
      <div className="r-main r-narrow">
        <BackLink theme={theme} onClick={() => setPhase('greeting')}>Back</BackLink>
        <h1 className="r-h1" style={{ fontFamily: SERIF, margin: '8px 0 20px' }}>Set up the session</h1>
        <Panel theme={theme} style={{ display: 'grid', gap: 22 }}>
          <fieldset className="r-fieldset"><legend>Mode</legend>
            <div className="r-chip-row">
              {['focus', 'relax', 'sleep'].map((m) => (
                <Chip key={m} theme={theme} on={mode === m} onClick={() => setMode(m)}>{PRESETS[m].name} · {PRESETS[m].rateHz} Hz</Chip>
              ))}
            </div>
          </fieldset>
          <fieldset className="r-fieldset"><legend>Length of each round</legend>
            <div className="r-chip-row">{SESSION_DURATIONS.map((d) => <Chip key={d} theme={theme} on={sessionLen === d} onClick={() => setSessionLen(d)}>{d} min</Chip>)}</div>
          </fieldset>
          <fieldset className="r-fieldset"><legend>Break</legend>
            <div className="r-chip-row">{BREAK_DURATIONS.map((d) => <Chip key={d} theme={theme} on={breakLen === d} onClick={() => setBreakLen(d)}>{d} min</Chip>)}</div>
          </fieldset>
          <fieldset className="r-fieldset"><legend>Rounds</legend>
            <div className="r-chip-row">{[1, 2, 3, 4, 5, 6].map((r) => <Chip key={r} theme={theme} on={rounds === r} onClick={() => setRounds(r)}>{r}</Chip>)}</div>
          </fieldset>
          <fieldset className="r-fieldset"><legend>Music, {selected.length} of {library.length} chosen</legend>
            <ul className="r-checklist">
              {library.map((t) => (
                <li key={t.id}>
                  <label>
                    <input type="checkbox" checked={selected.includes(t.id)} onChange={() => setSelected((s) => (s.includes(t.id) ? s.filter((x) => x !== t.id) : [...s, t.id]))} />
                    <span style={{ fontFamily: SERIF }}>{t.title}</span>
                    <span style={{ color: theme.colors.textDim }}>{t.artist} · {t.moodCategory}</span>
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
        </Panel>
        <div className="r-headset-row" style={{ marginTop: 14 }}>
          <span className="r-note" style={{ margin: 0 }}>Signal: <strong style={{ color: theme.colors.text }}>{signal.label}</strong></span>
          <GhostButton theme={theme} onClick={onConnectHeadset}>{signal.sourceId.startsWith('headset') ? 'Headset connection' : 'Connect a headset'}</GhostButton>
        </div>
        <p className="r-note" style={{ margin: '14px 0' }}>
          {rounds} {rounds === 1 ? 'round' : 'rounds'} of {sessionLen} minutes{rounds > 1 ? ` with ${breakLen}-minute breaks` : ''}: {rounds * sessionLen + (rounds - 1) * breakLen} minutes in all.
        </p>
        <PrimaryButton theme={theme} onClick={() => setPhase('moodCheck')} disabled={!playlist.length}>Continue</PrimaryButton>
      </div>
    );
  }

  if (phase === 'moodCheck') {
    return (
      <div className="r-main r-narrow r-center">
        <h1 className="r-h1" style={{ fontFamily: SERIF }}>Before you start</h1>
        <p className="r-lede" style={{ color: theme.colors.textDim, margin: '8px auto 20px' }}>How are you feeling? This is saved with the session; you can skip it.</p>
        <div className="r-chip-row" style={{ justifyContent: 'center' }} role="group" aria-label="Mood before">
          {MOODS.map((m) => <Chip key={m} theme={theme} on={moodBefore === m} onClick={() => setMoodBefore(moodBefore === m ? null : m)}>{MOOD_LABEL[m]}</Chip>)}
        </div>
        {error && <p className="r-error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 28 }}>
          <GhostButton theme={theme} onClick={() => setPhase('config')}>Back</GhostButton>
          <PrimaryButton theme={theme} onClick={start}><Play size={16} aria-hidden="true" /> Start the session</PrimaryButton>
        </div>
      </div>
    );
  }

  if (phase === 'session') {
    const total = sessionLen * 60;
    const progress = 1 - left / total;
    return (
      <div className="r-main r-narrow">
        <Panel theme={theme} className="r-session">
          <div className="r-session-head">
            <p className="r-eyebrow" style={{ color: theme.colors.accent, margin: 0 }}>{PRESETS[mode].name} session · {PRESETS[mode].rateHz} Hz</p>
            <p style={{ color: theme.colors.textDim }}>Round {round} of {rounds}</p>
          </div>
          <LivingScene theme={theme} variant="session" playing={running} mode={mode} label="session scene">
            <div className="r-timer">
              <GrowthRings theme={theme} rings={rings} current={currentRing} progress={progress} />
              <div className="r-timer-text" role="timer" aria-live="off">
                <span style={{ fontFamily: SERIF }}>{clock(left)}</span>
                <span>{running ? 'left in this round' : 'paused'}</span>
              </div>
            </div>
          </LivingScene>
          <p className="r-note r-center">
            {rings.length + (currentRing ? 1 : 0)} {rings.length + (currentRing ? 1 : 0) === 1 ? 'ring' : 'rings'} so far: one per minute played, wider where the pulse went deeper.
          </p>
          <div className="r-transport">
            <button type="button" className="r-icon-btn" onClick={() => step(-1)} aria-label="Previous track"><SkipBack size={20} /></button>
            <button type="button" className="r-play" onClick={toggle} aria-label={running ? 'Pause the session' : 'Resume the session'}
              style={{ background: theme.colors.accent, color: theme.colors.bg1 }}>
              {running ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
            </button>
            <button type="button" className="r-icon-btn" onClick={() => step(1)} aria-label="Next track"><SkipForward size={20} /></button>
          </div>
          <p className="r-center" style={{ fontFamily: SERIF, fontSize: 17 }}>{track ? `${track.title}, ${track.artist}` : 'Loading the first track…'}</p>
          {error && <p className="r-error" role="alert">{error}</p>}

          <div className="r-session-engine">
            <div className="r-modpanel-row" style={{ marginTop: 0 }}>
              <EffectKeys theme={theme} />
              <p style={{ color: theme.colors.textDim, fontSize: 14 }}>
                {engine.adaptive ? `Control law ${DIRECTION[direction]}, depth ×${controller.depthMul.toFixed(2)}` : 'Fixed depth'}
              </p>
            </div>
            <SourceLine theme={theme} />
            <LiveScopes theme={theme} playing={running} height={96} />
          </div>

          <div className="r-session-actions">
            {round < rounds && <GhostButton theme={theme} onClick={() => { roundsDone.current = round; toBreak(); }}>Take the break now</GhostButton>}
            <GhostButton theme={theme} tone="danger" onClick={() => finish(true)}>End the session</GhostButton>
          </div>
        </Panel>
      </div>
    );
  }

  if (phase === 'break') {
    return (
      <div className="r-main r-narrow r-center">
        <p className="r-eyebrow" style={{ color: theme.colors.accent }}>Break after round {round} of {rounds}</p>
        <BreakCanvas theme={theme} />
        <p className="r-break-clock" style={{ fontFamily: SERIF }} role="timer">{clock(left)}</p>
        <p className="r-lede" style={{ color: theme.colors.textDim, margin: '0 auto 24px' }}>
          A slower piece plays through the Relax preset until the next round.
        </p>
        <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
          <PrimaryButton theme={theme} onClick={nextRound}>{round >= rounds ? 'Finish' : 'Start the next round'}</PrimaryButton>
          <GhostButton theme={theme} onClick={toggle}>{running ? 'Pause' : 'Resume'}</GhostButton>
          <GhostButton theme={theme} tone="danger" onClick={() => finish(true)}>End</GhostButton>
        </div>
      </div>
    );
  }

  // Complete.
  return (
    <div className="r-main r-narrow r-center">
      <div className="r-rings-record">
        <GrowthRings theme={theme} rings={currentRing && currentRing.fraction > 0.15 ? [...rings, currentRing] : rings} current={null} progress={1} size={220} />
      </div>
      <h1 className="r-h1" style={{ fontFamily: SERIF }}>{summary?.early ? 'Session ended' : 'Session complete'}</h1>
      <p className="r-lede" style={{ color: theme.colors.textDim, margin: '8px auto 20px' }}>
        {summary ? `${spoken(summary.seconds)} of ${PRESETS[mode].name.toLowerCase()} music, ${summary.rounds} of ${rounds} ${rounds === 1 ? 'round' : 'rounds'} finished.` : ''}
        <br /><span className="r-note">The rings are this session: one for each minute, wider where the pulse went deeper, lighter where the signal sat higher.</span>
      </p>
      <p style={{ marginBottom: 10 }}>How do you feel now?</p>
      <div className="r-chip-row" style={{ justifyContent: 'center' }} role="group" aria-label="Mood after">
        {MOODS.map((m) => <Chip key={m} theme={theme} on={moodAfter === m} onClick={() => setMoodAfter(moodAfter === m ? null : m)}>{MOOD_LABEL[m]}</Chip>)}
      </div>
      {error && <p className="r-error" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      <PrimaryButton theme={theme} style={{ marginTop: 24 }} onClick={done}>Save and close</PrimaryButton>
    </div>
  );
}
