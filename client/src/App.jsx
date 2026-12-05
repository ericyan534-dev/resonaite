/**
 * Resonaite: the app shell. Entry → (mood) → Home, Session, Create, Library,
 * Settings, with one player and one CIM engine shared by every screen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { api, TOKEN_KEY } from './api';
import { THEMES } from './theme/themes';
import { SignalProvider } from './signal/SignalContext';
import { EngineProvider, useEngine } from './audio/EngineContext';
import { DataProvider, useData } from './data/DataContext';
import { BgArt } from './components/Nature';
import { Mark } from './components/Mark';
import { Dock } from './components/Dock';
import { PlayerBar } from './components/PlayerBar';
import { ModulationPanel } from './components/ModulationPanel';
import { SignalSheet } from './components/SignalSheet';
import { HeadsetFlow } from './components/HeadsetFlow';
import { paletteFor, setPalette } from './components/ModulationDisplay';
import { Entry } from './screens/Entry';
import { Mood } from './screens/Mood';
import { Home, SESSION_PRESETS } from './screens/Home';
import { Session } from './screens/Session';
import { Generate } from './screens/Generate';
import { Library } from './screens/Library';
import { AlbumPage, PlaylistPage, ModePage } from './screens/Collections';
import { Settings } from './screens/Settings';

const SPEEDS = [0.75, 1, 1.25, 1.5];
const PLAY_MODES = ['sequential', 'loop', 'shuffle'];

function Shell() {
  const engine = useEngine();
  const data = useData();
  const [themeKey, setThemeKey] = useState(() => localStorage.getItem('resonaite_theme') || 'forest');
  const theme = THEMES[themeKey] || THEMES.forest;
  const [screen, setScreen] = useState(localStorage.getItem(TOKEN_KEY) ? 'loading' : 'entry');
  const [user, setUser] = useState(null);
  const [welcomeBack, setWelcomeBack] = useState(false);
  const [mood, setMood] = useState(null);
  const [page, setPage] = useState('home');
  const [album, setAlbum] = useState(null);
  const [playlist, setPlaylist] = useState(null);
  const [category, setCategory] = useState('focus');
  const [sessionConfig, setSessionConfig] = useState(null);
  const [sessionActive, setSessionActive] = useState(false);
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
    if (!current || current.id !== track.id) {
      a.src = track.streamUrl;
      setCurrent(track);
    }
    try {
      await engine.ensureAudio();
      await a.play();
    } catch (e) {
      setPlayError(e.name === 'NotAllowedError' ? 'The browser blocked sound. Press play again to allow it.' : `“${track.title}” could not play: ${e.message}`);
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
    if (!a.paused) { a.pause(); return; }
    if (current) void playTrack(current);
    else void playTrack(list[0], list);
  }, [current, list, playTrack]);

  useEffect(() => {
    const a = audioRef.current;
    const on = () => setPlaying(true);
    const off = () => setPlaying(false);
    const ended = () => { if (playMode === 'loop') { a.currentTime = 0; void a.play(); } else stepTrack(1); };
    const failed = () => { if (a.src) setPlayError('This track could not be loaded. Try the next one.'); };
    a.addEventListener('play', on);
    a.addEventListener('pause', off);
    a.addEventListener('ended', ended);
    a.addEventListener('error', failed);
    return () => {
      a.removeEventListener('play', on); a.removeEventListener('pause', off);
      a.removeEventListener('ended', ended); a.removeEventListener('error', failed);
    };
  }, [playMode, stepTrack]);

  // A piece that finishes while its page is open needs no notice.
  const setGen = useCallback((state) => setGenState(state === 'done' && pageRef.current === 'generate' ? 'idle' : state), []);

  const go = useCallback((p) => {
    setModOpen(false);
    setPage(p);
    pageRef.current = p;
    if (p === 'generate') setGenState((g) => (g === 'done' ? 'idle' : g));
    document.querySelector('.r-scroll')?.scrollTo({ top: 0 });
  }, []);

  const openAlbum = (a) => { setAlbum(a); go('album'); };
  const openPlaylist = (p) => { setPlaylist(p); go('playlist'); };
  const startSession = (cfg) => { setSessionConfig({ ...cfg }); go('session'); };

  const onEnter = (u, { fresh, guest }) => {
    setUser(u);
    setWelcomeBack(!fresh);
    setScreen(guest ? 'app' : 'mood');
    void data.refreshAll();
  };
  const onMood = async (m) => {
    setMood(m);
    setScreen('app');
    try { await api('/api/users/me', { method: 'PATCH', body: JSON.stringify({ mood: m }) }); } catch { /* the greeting still uses it */ }
  };
  const changeTheme = async (id) => {
    setThemeKey(id);
    localStorage.setItem('resonaite_theme', id);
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
      if (typing) return;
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
    background: `linear-gradient(${theme.gradientAngle}deg, ${theme.colors.bg1} 0%, ${theme.colors.bg2} 30%, ${theme.colors.bg3} 70%, ${theme.colors.bg4} 100%)`,
  };

  const listProps = { currentId: current?.id, playing, onPlay: (t, l) => playTrack(t, l) };

  return (
    <div ref={appRef} className="r-app" style={cssVars}>
      <BgArt theme={theme} />
      {screen === 'loading' && <p className="r-entry" style={{ color: theme.colors.textDim }}>Opening…</p>}
      {screen === 'entry' && <Entry theme={theme} onEnter={onEnter} />}
      {screen === 'mood' && <Mood theme={theme} welcomeBack={welcomeBack} onSelect={onMood} onSkip={() => setScreen('app')} />}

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
                    <span className="r-led" aria-hidden="true" /> Session playing
                  </button>
                )}
                {gen !== 'idle' && page !== 'generate' && (
                  <button type="button" className="r-pill" onClick={() => go('generate')} style={{ borderColor: theme.colors.accent, color: theme.colors.accent }}>
                    <Sparkles size={14} aria-hidden="true" /> {gen === 'generating' ? 'Making your piece' : 'Your piece is ready'}
                  </button>
                )}
                <a className="r-byline" href="https://liqianyan.com">by Liqian (Eric) Yan · liqianyan.com</a>
              </div>
            </header>
            {playError && <div className="r-main"><p className="r-error" role="alert">{playError}</p></div>}
            {data.error && <div className="r-main"><p className="r-error" role="alert">{data.error}</p></div>}
            <main id="content" tabIndex={-1}>
              {page === 'home' && <Home theme={theme} user={user} mood={mood} {...listProps} onAlbumOpen={openAlbum} onSessionStart={startSession}
                onCategory={(m) => { setCategory(m); go('category'); }} />}
              {page === 'category' && <ModePage theme={theme} mode={category} onBack={() => go('home')} {...listProps}
                onAlbumOpen={openAlbum} onSessionStart={startSession} sessionConfig={SESSION_PRESETS[category]} />}
              <div hidden={page !== 'session'}>
                <Session theme={theme} initialConfig={sessionConfig} notify={notify} onActiveChange={setSessionActive} onConnectHeadset={openHeadset}
                  onPausedMain={() => audioRef.current.pause()} registerSessionControls={(c) => { sessionControls.current = c; }} />
              </div>
              {(page === 'generate' || gen === 'generating') && (
                <div hidden={page !== 'generate'}>
                  <Generate theme={theme} {...listProps} onGenStateChange={setGen} />
                </div>
              )}
              {page === 'library' && <Library theme={theme} {...listProps} onAlbumOpen={openAlbum} onPlaylistOpen={openPlaylist} onCreate={() => go('generate')} />}
              {page === 'album' && album && <AlbumPage theme={theme} album={album} onBack={() => go('library')} {...listProps} />}
              {page === 'playlist' && playlist && <PlaylistPage theme={theme} playlist={playlist} onBack={() => go('library')} {...listProps} />}
              {page === 'settings' && <Settings theme={theme} themeKey={themeKey} onThemeChange={changeTheme} user={user}
                onUserUpdate={setUser} notify={notify} onNotify={toggleNotify} onConnectHeadset={openHeadset} />}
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
            ) : page !== 'session' && (
              <div className="r-player r-player-note" style={{ background: `${theme.colors.bg1}e6`, borderColor: theme.colors.glassBorder }}>
                <p>A session is playing.</p>
                <button type="button" className="r-pill" onClick={() => go('session')} style={{ borderColor: theme.colors.accent, color: theme.colors.accent }}>Go to the session</button>
              </div>
            )}
          </div>

          <ModulationPanel theme={theme} show={modOpen} onClose={() => setModOpen(false)} playing={playing}
            onOpenSignal={() => { setModOpen(false); setSignalOpen(true); }} />
          <SignalSheet theme={theme} show={signalOpen} onClose={() => setSignalOpen(false)} onConnectHeadset={openHeadset} />
          <HeadsetFlow theme={theme} show={headsetOpen} onClose={() => setHeadsetOpen(false)} />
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
