/**
 * Resonaite: the app shell. Entry → (mood) → Home, Session, Create, Library,
 * Settings, with one player and one CIM engine shared by every screen.
 */
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useMediaEvents } from './ui/hooks';
import { useMediaSession } from './audio/mediaSession';
import { api, TOKEN_KEY } from './api';
import { THEMES } from './theme/themes';
import { SignalProvider, useSignal } from './signal/SignalContext';
import { EngineProvider, useEngine } from './audio/EngineContext';
import { DataProvider, useData } from './data/DataContext';
import { useSky } from './scene/WorldBackdrop';
import { PrintRoom } from './components/PrintRoom';
import { ListeningPrint } from './scene/ListeningPrint';
import { LivingScene } from './scene/LivingScene';
import { Mark } from './components/Mark';
import { Dock } from './components/Dock';
import { PlayerBar } from './components/PlayerBar';
import { paletteFor } from './display/palette';
import { setPalette } from './display/scopes';
import { Entry } from './screens/Entry';
import { Home } from './screens/Home';
import { hourPlaylist } from './data/hour';
import { hourNow } from './scene/LivingScene';
// Home and the place paint first; every other screen and sheet loads the first time it is opened.
const Session = lazy(() => import('./screens/Session').then((m) => ({ default: m.Session })));
const Generate = lazy(() => import('./screens/Generate').then((m) => ({ default: m.Generate })));
const Library = lazy(() => import('./screens/Library').then((m) => ({ default: m.Library })));
const AlbumPage = lazy(() => import('./screens/Collections').then((m) => ({ default: m.AlbumPage })));
const PlaylistPage = lazy(() => import('./screens/Collections').then((m) => ({ default: m.PlaylistPage })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));
const ModulationPanel = lazy(() => import('./components/ModulationPanel').then((m) => ({ default: m.ModulationPanel })));
const SignalSheet = lazy(() => import('./components/SignalSheet').then((m) => ({ default: m.SignalSheet })));
const HeadsetFlow = lazy(() => import('./components/HeadsetFlow').then((m) => ({ default: m.HeadsetFlow })));

const SPEEDS = [0.75, 1, 1.25, 1.5];

/**
 * Where each page stands in the one landscape: how far along the shore (pan)
 * and how much sky against water (horizon). Moving between pages moves the view.
 */
const CAMERA = {
  entry: { pan: 0, horizon: 0.3 },
  home: { pan: 0.35, horizon: 0.34 },
  session: { pan: 1.2, horizon: 0.36 },
  generate: { pan: 2.4, horizon: 0.24 },
  library: { pan: 3.5, horizon: 0.38 },
  album: { pan: 3.9, horizon: 0.36 },
  playlist: { pan: 3.9, horizon: 0.36 },
  settings: { pan: 4.8, horizon: 0.44 },
};
const PLAY_MODES = ['sequential', 'loop', 'shuffle'];
const atListEnd = (list, current) => Boolean(current) && list.length > 0 && list[list.length - 1].id === current.id;

function Shell() {
  const [motionSlot, setMotionSlot] = useState(null);
  const engine = useEngine();
  const data = useData();
  const signal = useSignal();
  const [themeKey, setThemeKey] = useState(() => localStorage.getItem('resonaite_theme') || 'forest');
  const theme = THEMES[themeKey] || THEMES.forest;
  const [screen, setScreen] = useState(localStorage.getItem(TOKEN_KEY) ? 'loading' : 'entry');
  const [user, setUser] = useState(null);
  const [autoplay, setAutoplay] = useState(false);
  const [resumeTick, setResumeTick] = useState(0);
  const [page, setPage] = useState('home');
  const [album, setAlbum] = useState(null);
  const [playlist, setPlaylist] = useState(null);
  const [sessionConfig, setSessionConfig] = useState(null);
  const [sessionActive, setSessionActive] = useState(false);
  // The session screen loads the first time it is opened, then stays mounted so a running session survives leaving it.
  const [sessionMounted, setSessionMounted] = useState(false);
  const sessionControls = useRef(null);
  const [gen, setGenState] = useState('idle');
  const pageRef = useRef('home');
  const [modOpen, setModOpen] = useState(false);
  const [signalOpen, setSignalOpen] = useState(false);
  const [headsetOpen, setHeadsetOpen] = useState(false);
  const openHeadset = useCallback(() => { setSignalOpen(false); setModOpen(false); setHeadsetOpen(true); }, []);
  const [notify, setNotify] = useState(() => localStorage.getItem('resonaite_notify') === '1');

  const audioRef = useRef(null);
  if (!audioRef.current) { audioRef.current = new Audio(); audioRef.current.preload = 'auto'; }
  const [current, setCurrent] = useState(null);
  const [queue, setQueue] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [playMode, setPlayMode] = useState('sequential');
  const [speed, setSpeed] = useState(1);
  const [playError, setPlayError] = useState('');
  const bottomRef = useRef(null);
  const appRef = useRef(null);

  useEffect(() => { setPalette(paletteFor(theme)); }, [theme]);
  const sky = useSky(theme);
  useEffect(() => { engine.registerElement(audioRef.current); }, [engine]);
  useEffect(() => { audioRef.current.playbackRate = speed; }, [speed]);

  // Restore the account from a saved token.
  useEffect(() => {
    if (screen !== 'loading') return;
    api('/api/auth/me').then(async (res) => {
      if (!res.ok) throw new Error('signed out');
      const u = await res.json();
      setUser(u);
      if (u.theme && THEMES[u.theme]) setThemeKey(u.theme);
      setScreen('app');
    }).catch(() => setScreen('entry'));
  }, [screen]);

  // The bottom stack's height keeps content and panels clear of it.
  useEffect(() => {
    if (!bottomRef.current) return undefined;
    const ro = new ResizeObserver(() => {
      appRef.current?.style.setProperty('--bottom-stack', `${bottomRef.current.offsetHeight}px`);
    });
    ro.observe(bottomRef.current);
    return () => ro.disconnect();
  }, [screen, user]);

  const playTrack = useCallback(async (track, list) => {
    if (!track) return;
    if (sessionActive) { setPlayError('A session is playing. End it on the Session page to use the main player.'); return; }
    setPlayError('');
    if (list) setQueue(list);
    const a = audioRef.current;
    if (a.error && current?.id === track.id) a.load();
    if (!current || current.id !== track.id) {
      a.src = track.streamUrl;
      setCurrent(track);
      // Library pieces belong to a mode; the engine follows the music into it.
      const m = track.moodCategory?.toLowerCase();
      if (['focus', 'relax', 'sleep'].includes(m) && engine.mode !== m) engine.setMode(m);
    }
    try {
      await engine.ensureAudio();
      await a.play();
    } catch (e) {
      // A play interrupted by a pause or by the next track is not a failure.
      if (e.name === 'AbortError') return;
      setPlayError(e.name === 'NotAllowedError' ? 'The browser held the sound back until you press play. Press play once more.' : `“${track.title}” could not play. The connection may have dropped; try again.`);
    }
  }, [engine, current, sessionActive]);

  const list = queue.length ? queue : data.tracks;
  const stepTrack = useCallback((dir) => {
    if (!list.length) return;
    if (playMode === 'shuffle' && dir > 0) {
      const others = list.filter((t) => t.id !== current?.id);
      void playTrack(others[Math.floor(Math.random() * others.length)] || list[0]);
      return;
    }
    const i = list.findIndex((t) => t.id === current?.id);
    void playTrack(list[(i + dir + list.length) % list.length]);
  }, [list, playMode, current, playTrack]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!a.paused) { engine.pauseSoftly(a); return; }
    if (current) { void playTrack(current); return; }
    // Nothing chosen yet: play what Home offers for this hour, not the first piece in the library.
    const first = hourPlaylist(Math.floor(hourNow()), data.tracks, data.albums);
    void playTrack(first.tracks[0], first.tracks);
  }, [current, playTrack, engine, data.tracks, data.albums]);

  // Attached once (see useMediaEvents): re-subscribing on every change lost the pause and the step at a piece's end.
  useMediaEvents(audioRef.current, {
    play: () => setPlaying(true),
    pause: () => setPlaying(false),
    emptied: () => setPlaying(!audioRef.current.paused),
    ended: () => {
      const a = audioRef.current;
      if (playMode === 'loop') { a.currentTime = 0; void a.play(); return; }
      // In order, the list plays once and then stops, as players do (research T6).
      if (playMode === 'sequential' && atListEnd(list, current)) return;
      stepTrack(1);
    },
    error: () => { if (audioRef.current.src) setPlayError('This piece could not be loaded. The connection may have dropped; try again, or move on to the next piece.'); },
  });

  // While an instrument sheet is open the page behind it is out of reach for keyboards and screen readers.
  const shoreOpen = modOpen || signalOpen || headsetOpen;
  useEffect(() => {
    for (const el of [document.getElementById('content'), document.querySelector('.r-topbar')]) if (el) el.inert = shoreOpen;
  }, [shoreOpen]);

  // Lock screen, media keys and headphone buttons drive the main player while no session runs.
  useMediaSession(!sessionActive, current ? { title: current.title, artist: current.artist, album: current.moodCategory, mode: current.moodCategory?.toLowerCase() || engine.mode } : null, playing, {
    play: () => { if (audioRef.current.paused) toggle(); },
    pause: () => { if (!audioRef.current.paused) toggle(); },
    stop: () => audioRef.current.pause(),
    nexttrack: () => stepTrack(1),
    previoustrack: () => stepTrack(-1),
    seekto: (d) => { if (Number.isFinite(d.seekTime)) audioRef.current.currentTime = d.seekTime; },
    seekbackward: (d) => { audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime - (d.seekOffset || 10)); },
    seekforward: (d) => { audioRef.current.currentTime += d.seekOffset || 10; },
  });

  // Where you left off: the track and position, saved every few seconds while it plays.
  const resumeKey = user ? `resonaite_resume_${user.id}` : null;
  const lastSave = useRef(0);
  const saveResume = () => {
    const a = audioRef.current;
    if (!resumeKey || !current || !Number.isFinite(a.currentTime)) return;
    const nearEnd = a.duration && a.currentTime > a.duration - 5;
    localStorage.setItem(resumeKey, JSON.stringify({ trackId: current.id, t: nearEnd ? 0 : Math.floor(a.currentTime) }));
  };
  useMediaEvents(audioRef.current, {
    timeupdate: () => { if (performance.now() - lastSave.current > 4000) { lastSave.current = performance.now(); saveResume(); } },
    pause: () => { saveResume(); setResumeTick((n) => n + 1); },
  });
  const resume = (() => {
    void resumeTick;
    if (!resumeKey) return null;
    try {
      const r = JSON.parse(localStorage.getItem(resumeKey) || 'null');
      const track = r && data.tracks.find((t) => t.id === r.trackId);
      return track ? { track, t: r.t || 0 } : null;
    } catch { return null; }
  })();
  const resumePlay = useCallback(async () => {
    if (!resume) return;
    const a = audioRef.current;
    const seek = () => { a.currentTime = resume.t; a.removeEventListener('loadedmetadata', seek); };
    if (!current || current.id !== resume.track.id) a.addEventListener('loadedmetadata', seek);
    else a.currentTime = resume.t;
    await playTrack(resume.track, data.tracks.filter((t) => t.albumId === resume.track.albumId));
  }, [resume, current, playTrack, data.tracks]);

  // One truth after a reload: the player holds the piece Continue will resume, cued at its place, ready to play.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current || !resume || current || sessionActive) return;
    restored.current = true;
    const a = audioRef.current;
    a.preload = 'metadata';
    a.src = resume.track.streamUrl;
    const seek = () => { a.currentTime = resume.t; a.removeEventListener('loadedmetadata', seek); };
    a.addEventListener('loadedmetadata', seek);
    setCurrent(resume.track);
    setQueue(data.tracks.filter((t) => t.albumId === resume.track.albumId));
  }, [resume, current, sessionActive, data.tracks]);

  // First visit: the click on Start listening also starts the album this hour suggests.
  useEffect(() => {
    if (!autoplay || !data.tracks.length || !data.albums.length) return;
    setAutoplay(false);
    const { tracks } = hourPlaylist(Math.floor(hourNow()), data.tracks, data.albums);
    void playTrack(tracks[0], tracks);
  }, [autoplay, data.tracks, data.albums, playTrack]);

  // A piece that finishes while its page is open needs no notice.
  const setGen = useCallback((state) => setGenState(state === 'done' && pageRef.current === 'generate' ? 'idle' : state), []);

  const go = useCallback((p) => {
    setModOpen(false);
    setPage(p);
    pageRef.current = p;
    if (p === 'session') setSessionMounted(true);
    if (p === 'generate') setGenState((g) => (g === 'done' ? 'idle' : g));
    document.querySelector('.r-scroll')?.scrollTo({ top: 0 });
  }, []);

  const openAlbum = (a) => { setAlbum(a); go('album'); };
  const openPlaylist = (p) => { setPlaylist(p); go('playlist'); };
  const startSession = (cfg) => { setSessionConfig({ ...cfg }); go('session'); };

  const onEnter = (u, { autoplay: auto, fresh }) => {
    setUser(u);
    if (fresh && !document.documentElement.dataset.edition && localStorage.getItem('resonaite_theme') === themeKey) {
      void api('/api/users/me', { method: 'PATCH', body: JSON.stringify({ theme: themeKey }) }).catch(() => {});
    } else if (u.theme && THEMES[u.theme]) {
      setThemeKey(u.theme);
      localStorage.setItem('resonaite_theme', u.theme);
    }
    setScreen('app');
    if (auto) setAutoplay(true);
    void data.refreshAll();
  };
  const changeTheme = async (id) => {
    setThemeKey(id);
    localStorage.setItem('resonaite_theme', id);
    if (!user) return;
    try { await api('/api/users/me', { method: 'PATCH', body: JSON.stringify({ theme: id }) }); } catch { /* kept locally */ }
  };
  const toggleNotify = async () => {
    if (!notify && 'Notification' in window && Notification.permission === 'default') await Notification.requestPermission();
    const next = !notify;
    setNotify(next);
    localStorage.setItem('resonaite_notify', next ? '1' : '0');
  };

  // Keys: Space play or pause, B bypass, X ×4, N next, arrows seek ten seconds.
  useEffect(() => {
    if (screen !== 'app') return undefined;
    const h = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
      const t = e.target;
      const typing = t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable;
      if (typing || t.closest?.('dialog[open]')) return;
      const onControl = t instanceof HTMLButtonElement || t.getAttribute?.('role') === 'slider';
      const sc = sessionControls.current;
      switch (e.key) {
        case ' ':
          if (onControl) return;
          e.preventDefault();
          if (sc) sc.toggle(); else toggle();
          break;
        case 'b': case 'B': if (engine.active) engine.setBypass(!engine.bypass); break;
        case 'x': case 'X': if (engine.active) engine.setExaggerate(!engine.exaggerate); break;
        case 'n': case 'N': if (sc) sc.next(); else stepTrack(1); break;
        case 'ArrowRight': case 'ArrowLeft':
          if (onControl || sc || !audioRef.current.src) return;
          e.preventDefault();
          audioRef.current.currentTime = Math.max(0, audioRef.current.currentTime + (e.key === 'ArrowRight' ? 10 : -10));
          break;
        default:
      }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [screen, toggle, stepTrack, engine]);

  const cssVars = {
    '--accent': theme.colors.accent,
    '--text': theme.colors.text,
    '--text-dim': theme.colors.textDim,
    '--glass-border': theme.colors.glassBorder,
    '--bg1': theme.colors.bg1,
    '--bg2': theme.colors.bg2,
    ...sky,
  };

  const listProps = { currentId: current?.id, playing, onPlay: (t, l) => playTrack(t, l) };

  return (
    <div ref={appRef} className="r-app" style={cssVars} data-shore={modOpen || signalOpen || headsetOpen ? '' : undefined}>
      {/* The place itself: one landscape behind every screen, which the camera travels across. */}
      {document.documentElement.dataset.edition ? <LivingScene theme={theme} variant="stage" playing={playing || sessionActive} avoidText={screen === 'app' && page === 'session'} camera={CAMERA[screen === 'app' ? page : 'entry'] || CAMERA.home}
        growth={Math.min(1, (data.stats?.totalSeconds || 0) / (300 * 60))} /> : screen === 'app' && <ListeningPrint motionSlot={motionSlot} theme={theme} playing={playing || sessionActive} camera={CAMERA[page]} />}
      <div className={`r-veil r-veil-${screen !== 'app' ? 'entry' : page === 'session' ? (sessionActive ? 'session' : 'plan') : page}`} aria-hidden="true" />
      {screen === 'loading' && <p className="r-entry" style={{ color: theme.colors.textDim }}>Opening…</p>}
      {screen === 'entry' && <Entry theme={theme} onEnter={onEnter} onThemeChange={changeTheme} onUnlockAudio={() => { void engine.ensureAudio().catch(() => {}); }} />}

      {screen === 'app' && user && (
        <>
          <a className="r-skip" href="#content">Skip to content</a>
          <div className="r-scroll">
            <header className="r-topbar">
              <button type="button" className="r-brand" onClick={() => go('home')} aria-label="Resonaite, home">
                <Mark size={30} />
                <span>resonaite</span>
              </button>
              <div className="r-top-right">
                {sessionActive && page !== 'session' && (
                  <button type="button" className="r-pill" onClick={() => go('session')} style={{ borderColor: theme.colors.accent, color: theme.colors.accent }}>
                    <span className="r-led" data-state={engine.sounding ? undefined : 'paused'} aria-hidden="true" /> {engine.sounding ? 'Session playing' : 'Session paused'}
                  </button>
                )}
                {gen !== 'idle' && page !== 'generate' && (
                  <button type="button" className="r-pill" onClick={() => go('generate')} style={{ borderColor: theme.colors.accent, color: theme.colors.accent }}>
                    <Sparkles size={14} aria-hidden="true" /> {gen === 'generating' ? 'Making your piece' : 'Your piece is ready'}
                  </button>
                )}
                <a className="r-byline" href={document.documentElement.dataset.portfolio || "https://liqianyan.com"} aria-label="Liqian Yan’s portfolio">{document.documentElement.dataset.edition ? 'by Liqian (Eric) Yan · liqianyan.com' : 'Liqian Yan ↗'}</a>
                {!document.documentElement.dataset.edition && <span className="r-motion-slot" ref={setMotionSlot} />}
                {!document.documentElement.dataset.edition && page === 'home' && <PrintRoom theme={theme} onSelect={changeTheme} />}
              </div>
            </header>
            {playError && (
              <div className="r-main">
                <div className="r-notice" role="alert">
                  <p>{playError}</p>
                  {current && !sessionActive && (
                    <span className="r-notice-actions">
                      <button type="button" className="r-pill" onClick={() => { setPlayError(''); void playTrack(current); }}>Try again</button>
                      <button type="button" className="r-pill" onClick={() => { setPlayError(''); stepTrack(1); }}>Play the next piece</button>
                    </span>
                  )}
                  <button type="button" className="r-icon-btn" aria-label="Dismiss" onClick={() => setPlayError('')}>×</button>
                </div>
              </div>
            )}
            {data.error && <div className="r-main"><p className="r-error" role="alert">{data.error}</p></div>}
            {signal.sourceId.startsWith('headset') && ['lost', 'reconnecting', 'failed'].includes(signal.headset?.stage) && !headsetOpen && (
              <div className="r-main">
                <div className="r-notice r-notice-calm" role="status">
                  <p>{signal.headset.stage === 'failed'
                    ? 'The headset stopped sending and did not come back. The engine is holding its last setting.'
                    : 'The headset went quiet. Trying the same port again; the engine holds its last setting meanwhile.'}</p>
                  <span className="r-notice-actions">
                    <button type="button" className="r-pill" onClick={openHeadset}>Reconnect</button>
                    <button type="button" className="r-pill" onClick={() => { void signal.selectSource('recorded'); }}>Use the recording</button>
                  </span>
                </div>
              </div>
            )}
            <main id="content" tabIndex={-1}>
              <Suspense fallback={null}>
              {page === 'home' && <Home theme={theme} currentTrack={current} onToggle={toggle} resume={resume} sessionActive={sessionActive} onOpenSession={() => go('session')} onResume={resumePlay} {...listProps} onAlbumOpen={openAlbum} onSessionStart={startSession}
                onOpenSessions={() => go('session')} onOpenLibrary={() => go('library')} />}
              {(sessionMounted || page === 'session') && <div hidden={page !== 'session'}>
                <Session theme={theme} initialConfig={sessionConfig} notify={notify} onActiveChange={setSessionActive} onConnectHeadset={openHeadset}
                  onPausedMain={() => audioRef.current.pause()} registerSessionControls={(c) => { sessionControls.current = c; }}
                  onEnded={(t) => { if (t && (!current || current.id !== t.id)) { audioRef.current.src = t.streamUrl; setCurrent(t); } }} />
              </div>}
              {(page === 'generate' || gen === 'generating') && (
                <div hidden={page !== 'generate'}>
                  <Generate onOpenLibrary={() => go('library')} theme={theme} {...listProps} onGenStateChange={setGen} />
                </div>
              )}
              {page === 'library' && <Library theme={theme} {...listProps} onAlbumOpen={openAlbum} onPlaylistOpen={openPlaylist} onCreate={() => go('generate')} />}
              {page === 'album' && album && <AlbumPage theme={theme} album={album} onBack={() => go('library')} {...listProps} onSessionStart={startSession} />}
              {page === 'playlist' && playlist && <PlaylistPage theme={theme} playlist={playlist} onBack={() => go('library')} {...listProps} />}
              {page === 'settings' && <Settings theme={theme} themeKey={themeKey} onThemeChange={changeTheme} user={user}
                onUserUpdate={setUser} notify={notify} onNotify={toggleNotify} onConnectHeadset={openHeadset} onOpenSignal={() => setSignalOpen(true)} />}
              </Suspense>
            </main>
          </div>

          <div ref={bottomRef} className="r-bottom">
            <Dock theme={theme} active={page} onChange={go} badges={gen === 'done' ? { generate: 'Your piece is ready' } : {}} />
            {!sessionActive ? (
              <PlayerBar theme={theme} audioRef={audioRef} playing={playing} currentTrack={current}
                onToggle={toggle} onPrev={() => stepTrack(-1)} onNext={() => stepTrack(1)}
                playMode={playMode} onPlayMode={() => setPlayMode((m) => PLAY_MODES[(PLAY_MODES.indexOf(m) + 1) % 3])}
                speed={speed} onSpeed={() => setSpeed((s) => SPEEDS[(SPEEDS.indexOf(s) + 1) % SPEEDS.length])}
                onOpenMod={() => setModOpen((o) => !o)} onOpenSignal={() => setSignalOpen(true)} modOpen={modOpen} />
            ) : page !== 'session' && page !== 'home' && (
              <div className="r-player r-player-note" style={{ background: `${theme.colors.bg1}e6`, borderColor: theme.colors.glassBorder }}>
                <p>{engine.sounding ? 'A session is playing.' : 'A session is paused.'}</p>
                <button type="button" className="r-pill" onClick={() => go('session')} style={{ borderColor: theme.colors.accent, color: theme.colors.accent }}>Go to the session</button>
              </div>
            )}
          </div>

          <Suspense fallback={null}>
          {modOpen && <ModulationPanel theme={theme} show={modOpen} onClose={() => setModOpen(false)} playing={playing}
            onOpenSignal={() => { setModOpen(false); setSignalOpen(true); }} />}
          {signalOpen && <SignalSheet theme={theme} show={signalOpen} onClose={() => setSignalOpen(false)} onConnectHeadset={openHeadset} />}
          {headsetOpen && <HeadsetFlow theme={theme} show={headsetOpen} onClose={() => setHeadsetOpen(false)} />}
          </Suspense>
        </>
      )}
    </div>
  );
}

export default function App() {
  return (
    <SignalProvider>
      <EngineProvider>
        <DataProvider>
          <Shell />
        </DataProvider>
      </EngineProvider>
    </SignalProvider>
  );
}
