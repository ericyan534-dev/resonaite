/**
 * Settings: theme, notifications, the account (with a way to save a guest
 * account), and two reading pages: About (with music credits) and How it
 * works (what the engine and the control law do, in the code's own terms).
 */
import { useEffect, useMemo, useState } from 'react';
import { BookOpen, ChevronRight, LogOut, SlidersHorizontal, User } from 'lucide-react';
import { useSignal } from '../signal/SignalContext';
import { useEngine } from '../audio/EngineContext';
import { SessionRecord } from '../components/SessionRecord';
import { apiJson, TOKEN_KEY } from '../api';
import { useData } from '../data/DataContext';
import { THEMES } from '../theme/themes';
import { MODE_IDS, PRESETS } from '../engine/presets';
import { BackLink, GhostButton, Panel, PageTitle, PrimaryButton, SectionTitle } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { PrintRoom } from '../components/PrintRoom';
import { coverBackground, THEME_HOUR } from '../scene/stills';
import { useStillScene } from '../scene/LivingScene';
import { usePrefersReducedMotion } from '../ui/hooks';

const fmtMinutes = (s) => (s >= 60 ? `${Math.round(s / 60)} min` : `${s} s`);

function NavRow({ theme, icon: Icon, title, note, onClick }) {
  return (
    <button type="button" className="r-navrow" onClick={onClick} style={{ borderColor: theme.colors.glassBorder }}>
      <Icon size={18} color={theme.colors.accent} aria-hidden="true" />
      <span className="r-row-text">
        <span className="r-navrow-title" style={{ fontFamily: SERIF }}>{title}</span>
        <span className="r-navrow-note">{note}</span>
      </span>
      <ChevronRight size={16} color={theme.colors.textDim} aria-hidden="true" />
    </button>
  );
}

function signOut() {
  // An open session is saved while the token is still here.
  window.dispatchEvent(new Event('resonaite:leaving'));
  localStorage.removeItem(TOKEN_KEY);
  window.location.reload();
}

function Account({ theme, user, onUserUpdate, onBack }) {
  const data = useData();
  const stats = data.stats;
  const [name, setName] = useState(user.displayName || '');
  const [msg, setMsg] = useState({});
  const [claim, setClaim] = useState({ email: '', password: '' });
  const [pw, setPw] = useState({ current: '', next: '' });
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => { void data.refreshStats(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const saveName = async (e) => {
    e.preventDefault();
    try { onUserUpdate(await apiJson('/api/users/me', { method: 'PATCH', body: JSON.stringify({ displayName: name }) })); setMsg({ name: 'Saved.' }); }
    catch (err) { setMsg({ nameErr: err.message }); }
  };
  const saveGuest = async (e) => {
    e.preventDefault();
    try {
      const d = await apiJson('/api/auth/claim', { method: 'POST', body: JSON.stringify(claim) });
      localStorage.setItem(TOKEN_KEY, d.token);
      onUserUpdate(d.user);
      setMsg({ claim: 'Saved. Sign in with this email and password from now on.' });
    } catch (err) { setMsg({ claimErr: err.message }); }
  };
  const changePw = async (e) => {
    e.preventDefault();
    try {
      await apiJson('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }) });
      setPw({ current: '', next: '' });
      setMsg({ pw: 'Password changed.' });
    } catch (err) { setMsg({ pwErr: err.message }); }
  };
  const del = async () => {
    try { await apiJson('/api/users/me', { method: 'DELETE' }); signOut(); } catch (err) { setMsg({ delErr: err.message }); }
  };
  const joined = user.createdAt ? new Date(user.createdAt).toLocaleDateString([], { dateStyle: 'long' }) : null;

  return (
    <div className="r-main r-narrow">
      <BackLink theme={theme} onClick={onBack}>Settings</BackLink>
      <PageTitle theme={theme} title={user.isGuest ? 'Guest account' : 'Account'}>
        {user.isGuest ? `Made ${joined}. Kept for 30 days unless you save it below.` : `${user.email}. Joined ${joined}.`}
      </PageTitle>

      {user.isGuest && (
        <Panel theme={theme} as="form" onSubmit={saveGuest} style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
          <h2 className="r-h3">Save this account</h2>
          <p className="r-note">Add an email and password to keep your library, playlists and sessions, and to sign in on other devices.</p>
          <label className="r-field">Email<input className="r-input" type="email" autoComplete="email" value={claim.email} onChange={(e) => setClaim({ ...claim, email: e.target.value })} /></label>
          <label className="r-field">Password, at least 8 characters<input className="r-input" type="password" autoComplete="new-password" value={claim.password} onChange={(e) => setClaim({ ...claim, password: e.target.value })} /></label>
          {msg.claimErr && <p className="r-error" role="alert">{msg.claimErr}</p>}
          {msg.claim && <p className="r-success" role="status">{msg.claim}</p>}
          <PrimaryButton theme={theme} type="submit">Save account</PrimaryButton>
        </Panel>
      )}

      <Panel theme={theme} as="form" onSubmit={saveName} style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
        <label className="r-field">Name shown on Home<input className="r-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></label>
        {msg.nameErr && <p className="r-error" role="alert">{msg.nameErr}</p>}
        {msg.name && <p className="r-success" role="status">{msg.name}</p>}
        <GhostButton theme={theme} type="submit" disabled={!name.trim() || name === user.displayName}>Save name</GhostButton>
      </Panel>

      <SectionTitle theme={theme}>Your listening</SectionTitle>
      {msg.stats && <p className="r-error" role="alert">{msg.stats}</p>}
      <dl className="r-stats">
        {[
          ['Sessions finished', stats ? stats.totalSessions : '…'],
          ['Time in sessions', stats ? fmtMinutes(stats.totalSeconds) : '…'],
          ['Tracks saved', stats ? stats.libraryCount : '…'],
          ['Pieces made', stats ? stats.generatedCount : '…'],
        ].map(([k, v]) => (
          <div key={k}><dt>{k}</dt><dd style={{ fontFamily: SERIF }}>{v}</dd></div>
        ))}
      </dl>
      <div style={{ marginTop: 18 }}>
        <SessionRecord theme={theme} size={104} empty="No finished sessions yet. Each one you finish appears here as its rings." />
      </div>

      {!user.isGuest && (
        <>
          <SectionTitle theme={theme}>Password</SectionTitle>
          <Panel theme={theme} as="form" onSubmit={changePw} style={{ display: 'grid', gap: 12 }}>
            <label className="r-field">Current password<input className="r-input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></label>
            <label className="r-field">New password, at least 8 characters<input className="r-input" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></label>
            {msg.pwErr && <p className="r-error" role="alert">{msg.pwErr}</p>}
            {msg.pw && <p className="r-success" role="status">{msg.pw}</p>}
            <GhostButton theme={theme} type="submit" disabled={!pw.current || pw.next.length < 8}>Change password</GhostButton>
          </Panel>
        </>
      )}

      <SectionTitle theme={theme}>Leave</SectionTitle>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <GhostButton theme={theme} onClick={signOut}><LogOut size={16} aria-hidden="true" /> Sign out</GhostButton>
        {!confirmDelete
          ? <GhostButton theme={theme} tone="danger" onClick={() => setConfirmDelete(true)}>Delete account</GhostButton>
          : <GhostButton theme={theme} tone="danger" onClick={del}>Delete the account, its library and {data.playlists.length} playlists</GhostButton>}
      </div>
      {msg.delErr && <p className="r-error" role="alert">{msg.delErr}</p>}
    </div>
  );
}

function About({ theme, onBack }) {
  const data = useData();
  const library = useMemo(() => data.tracks.filter((t) => t.source === 'library'), [data.tracks]);
  return (
    <div className="r-main r-narrow r-prose">
      <BackLink theme={theme} onClick={onBack}>Settings</BackLink>
      <PageTitle theme={theme} title="About Resonaite" />
      <p>
        Resonaite plays music through an engine that copies the middle band of the music, adds it back on top, and swings its
        level 2 to 18 times a second. How deep the swing goes is set by a control law from a brain signal: band power from a
        NeuroSky MindWave headset, a recorded session, a simulation, or a dial you turn.
      </p>
      <p>
        It began as a hackathon project. The engine runs in your browser with the Web Audio API; accounts, playlists, session
        history and music generation run on a small Node server with a SQLite database.
      </p>
      <p>
        Page visits are counted with Cloudflare Web Analytics, without cookies: the page’s address, where you came from, how fast
        it loaded, your browser and your country. Nothing about your sessions, the headset’s signal or your account is sent to it.
      </p>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>What it is made of</h2>
      <ul>
        <li>Front end: React and Vite. The CIM engine, the control law and the signal sources are TypeScript modules with tests.</li>
        <li>Audio: Web Audio nodes for the bed, Haas delay and noise; one AudioWorklet writes the pulse and another measures it for the display.</li>
        <li>Headset: a NeuroSky MindWave read over Web Serial in Chrome and Edge, with the ThinkGear packets parsed in the page.</li>
        <li>Server: Node and Express with sql.js, on Fly.io, behind a Cloudflare Worker that also serves the music files.</li>
        <li>Generation: a description is shaped into style tags and rendered as an instrumental by outside services; the server keeps the result.</li>
      </ul>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>Music</h2>
      <p>
        Fifteen pieces published on Wikimedia Commons under Creative Commons Attribution licences, checked on each file’s page on
        5 December 2026. They were converted to AAC and brought to the same loudness (−16 LUFS, linear gain); nothing else was changed.
      </p>
      <ul className="r-credits">
        {library.map((t) => (
          <li key={t.id}>
            <span style={{ fontFamily: SERIF }}>{t.title}</span>, {t.artist}.{' '}
            <a href={t.licenseUrl}>{t.license}</a> · <a href={t.sourceUrl}>source</a>
          </li>
        ))}
      </ul>
      <p className="r-note" style={{ marginTop: 24 }}>
        By Liqian (Eric) Yan · <a href={document.documentElement.dataset.portfolio || "https://liqianyan.com"}>liqianyan.com</a> · <a href="https://github.com/ericyan534-dev/resonaite">source code</a>
      </p>
    </div>
  );
}

function HowItWorks({ theme, onBack }) {
  return (
    <div className="r-main r-narrow r-prose">
      <BackLink theme={theme} onClick={onBack}>Settings</BackLink>
      <PageTitle theme={theme} title="How it works" />
      <ol className="r-steps-short">
        <li><strong>The music plays as it is,</strong> and a copy of its middle swings up and down 18, 10 or 2 times a second.</li>
        <li><strong>A signal sets how deep the swing goes:</strong> a headset, the sample recording, the simulation or a dial.</li>
        <li><strong>The place answers:</strong> the water moves with the swing, the trees with the signal, the light with the music.</li>
      </ol>
      <details className="r-disclose r-details-long">
        <summary>The numbers behind each step</summary>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>The engine</h2>
      <p>
        The music plays unchanged. Alongside it, two high-pass and two low-pass filters cut out its middle band (150 to 3,000 Hz
        in Focus), and that band is added back at a low level, the bed: −14 dB in Focus. An oscillator swings the bed’s level up
        and down at the preset rate, so the band as a whole rises and falls by about 0.9 dB in Focus. A slow layer varies the rate
        by up to 6 %, the depth by up to 30 % and the waveform between sine and a softened triangle. The right channel of the bed
        is delayed by under a millisecond to widen it, and quiet pink or brown noise follows the music’s level.
      </p>
      <p>
        Outside a session the engine follows the music: a piece from the Relax album plays through Relax, and the modulation
        panel can change the mode at any time. A session uses the mode you chose for it.
      </p>
      <p>
        Bypass plays the original. ×4 makes the swing four times deeper and raises the bed to carry it. The modulation panel shows
        the gain the engine applies and the pulse measured in the sound: the band’s envelope after the engine divided by the
        envelope before it, so the music’s own movement cancels.
      </p>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>The control law</h2>
      <p>
        Each mode reads one number from the signal, averaged over five seconds, and follows a curve from a deeper pulse to a
        lighter one. A dead band around the last value it acted on stops small wobbles from moving the sound, and the depth can
        change by at most a fixed amount each second. When the headset reports poor contact, the setting holds.
      </p>
      <div className="r-table-wrap">
        <table className="r-table">
          <thead><tr><th scope="col">Mode</th><th scope="col">Rate</th><th scope="col">Reads</th><th scope="col">Deepest at</th><th scope="col">Lightest at</th><th scope="col">Depth range</th></tr></thead>
          <tbody>
            {MODE_IDS.map((id) => {
              const p = PRESETS[id];
              const a = p.control.anchors;
              const first = a[0];
              const last = a[a.length - 1];
              const lo = p.depth * last.depthMul;
              const hi = Math.min(p.depth * Math.max(first.depthMul, 1), p.control.maxDepth);
              return (
                <tr key={id}>
                  <th scope="row">{p.name}</th><td>{p.rateHz} Hz</td><td>{p.control.metricLabel}, {p.control.metricFormula}</td>
                  <td>{first.depthMul > 1 ? `≤ ${first.x.toFixed(2)}` : 'below 0.70 it holds'}</td><td>≥ {last.x.toFixed(2)}</td>
                  <td>{(lo * 100).toFixed(1)} to {(hi * 100).toFixed(1)} %</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>The signal sources</h2>
      <ul>
        <li><strong>Recorded</strong> replays a stored band-power file once a second. The file in the app is twelve minutes of the simulator saved to disk, and its label says so.</li>
        <li><strong>Simulated</strong> runs that simulator live: a hidden arousal value wanders slowly, engagement rises with it, and alpha share and meditation fall with it.</li>
        <li><strong>Manual</strong> gives you the number on a dial; the law treats it as it treats a measured one.</li>
        <li><strong>Headset</strong> reads a MindWave at 57,600 baud over Web Serial and parses its ThinkGear packets in the page. If the stream stops, the app tries the same port again every two seconds for half a minute.</li>
        <li><strong>Simulated headset</strong> sends the simulator’s readings as ThinkGear packets through a stand-in port, so the pairing steps and the parser run as they would with a headset.</li>
      </ul>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>The scenes</h2>
      {document.documentElement.dataset.edition ? (<p>
        Each theme is a place: a lake in a fir forest, a coast, a mountain lake, dunes. Its sky follows the clock on your device
        and the mode: clearer in Focus, warmer in Relax, dimmer in Sleep. Only what the app is doing moves it. The water rises and falls with the swing the engine
        applies, at a quarter of the pulse rate so the eye can follow it; Bypass and a paused track leave it still, and ×4 makes
        it heave. The trees and grass move with the signal the control law reads, the light in the air brightens with the
        music’s level, and mist comes in while a headset has poor contact.
      </p>) : (
        <p>Each landscape is an original digital print. In the listening room the light takes a tint from the time of day.
          Water, cloud and airborne sand move as soon as you enter. During playback the music and the selected signal gently change the pace.
          Turn off Moving scenes to keep the print still.</p>
      )}
      <p>
        In a session, each minute you play lays down a growth ring around the clock: wider where the pulse went deeper, lighter
        where the signal sat higher. The Sessions page keeps the rings of every session you finish. The button in a scene’s corner
        holds every scene still, and with reduced motion set on your device they are painted once and stay still. {document.documentElement.dataset.edition && 'On a device that draws them slowly, the scenes first use fewer pixels, then a simpler picture without cloud.'}
      </p>
      <h2 className="r-h2" style={{ fontFamily: SERIF }}>The rates</h2>
      <p>
        The presets are named after the EEG bands their rates fall in: 2 Hz is in delta, 10 Hz in alpha, 18 Hz in beta. The modulation
        panel shows what each one does to the sound.
      </p>
      </details>
    </div>
  );
}

export function Settings({ theme, themeKey, onThemeChange, user, onUserUpdate, notify, onNotify, onConnectHeadset, onOpenSignal }) {
  const [sub, setSub] = useState('main');
  const signal = useSignal();
  const engine = useEngine();
  const [still, toggleStill] = useStillScene();
  const [bellOn, setBellOn] = useState(() => { try { return localStorage.getItem('resonaite:bell') !== 'off'; } catch { return true; } });
  const toggleBell = () => {
    const next = !bellOn;
    setBellOn(next);
    try { localStorage.setItem('resonaite:bell', next ? 'on' : 'off'); } catch { /* private browsing */ }
  };
  const reduced = usePrefersReducedMotion();
  if (sub === 'account') return <Account theme={theme} user={user} onUserUpdate={onUserUpdate} onBack={() => setSub('main')} />;
  if (sub === 'about') return <About theme={theme} onBack={() => setSub('main')} />;
  if (sub === 'how') return <HowItWorks theme={theme} onBack={() => setSub('main')} />;
  const keptUntil = user.createdAt ? new Date(Date.parse(user.createdAt) + 30 * 86400000).toLocaleDateString([], { dateStyle: 'long' }) : null;

  return (
    <div className="r-main r-narrow">
      <header className="r-arrival r-arrival-sm">
        <h1 className="r-display" style={{ fontFamily: SERIF }}>Settings</h1>
      </header>

      <Panel theme={theme} className="r-account-card">
        <User size={22} aria-hidden="true" />
        <div className="r-account-text">
          <p className="r-account-name" style={{ fontFamily: SERIF }}>{user.isGuest ? 'Guest account' : user.displayName || user.email}</p>
          <p className="r-note">{user.isGuest ? `Kept on this server until ${keptUntil}. Save it with an email to keep it for good and sign in elsewhere.` : user.email}</p>
        </div>
        {user.isGuest
          ? <PrimaryButton theme={theme} onClick={() => setSub('account')}>Save with an email</PrimaryButton>
          : <GhostButton theme={theme} onClick={() => setSub('account')}>Manage</GhostButton>}
      </Panel>

      <div className="r-place-head"><SectionTitle theme={theme}>Place</SectionTitle>
        {!document.documentElement.dataset.edition && <PrintRoom theme={theme} onSelect={onThemeChange} />}</div>
      {document.documentElement.dataset.edition && <>
      <p className="r-note r-section-note">Choose the landscape behind your music.</p>
      <div className="r-themes" role="radiogroup" aria-label="World">
        {Object.values(THEMES).map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={t.id === themeKey} className="r-theme" tabIndex={t.id === themeKey ? 0 : -1}
            onKeyDown={(event) => {
              const options = Array.from(event.currentTarget.parentNode.querySelectorAll('[role="radio"]'));
              const index = options.indexOf(event.currentTarget);
              const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: options.length - 1 }[event.key];
              if (next === undefined) return;
              event.preventDefault();
              const option = options[(next + options.length) % options.length];
              option.focus();
              option.click();
            }} onClick={() => onThemeChange(t.id)}>
            <span className="r-theme-art" style={{ background: coverBackground(t, 'focus', t.colors.bg3, { width: 320, height: 160 }, THEME_HOUR[t.id]) }} />
            <span className="r-theme-body">
              <span className="r-theme-name" style={{ fontFamily: SERIF }}>{t.name}</span>
              <span className="r-theme-desc">{t.description}</span>
            </span>
          </button>
        ))}
      </div>

      </>}
      <SectionTitle theme={theme}>Listening</SectionTitle>
      <div className="r-setlist">
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">Signal: {signal.label}</span>
            <span className="r-note">What sets the depth of the pulse. The recording plays by default; a headset, the simulation or a dial can take over.</span>
          </span>
          <GhostButton theme={theme} onClick={onOpenSignal}>Change</GhostButton>
        </div>
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">Headset</span>
            <span className="r-note">{signal.headsetAvailable ? 'A NeuroSky MindWave, paired in four short steps.' : 'This browser cannot reach a headset (Chrome or Edge on a computer can). A simulated one works here.'}</span>
          </span>
          <GhostButton theme={theme} onClick={onConnectHeadset}>{signal.sourceId.startsWith('headset') ? 'Connection' : 'Connect'}</GhostButton>
        </div>
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">Let the signal set the depth</span>
            <span className="r-note">Off, every mode plays at its fixed depth whatever the signal says.</span>
          </span>
          <button type="button" role="switch" aria-checked={engine.adaptive} aria-label="Let the signal set the depth" className="r-switch" onClick={() => engine.setAdaptive(!engine.adaptive)}
            style={{ background: engine.adaptive ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">Tell me when a break or session ends</span>
            <span className="r-note">A notification, only while this tab is in the background. The browser asks once.</span>
          </span>
          <button type="button" role="switch" aria-checked={notify} aria-label="Tell me when a break or session ends" className="r-switch" onClick={onNotify}
            style={{ background: notify ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">A soft bell between rounds</span>
            <span className="r-note">When a round ends and when a break ends. Never in Sleep.</span>
          </span>
          <button type="button" role="switch" aria-checked={bellOn} aria-label="A soft bell between rounds" className="r-switch" onClick={toggleBell}
            style={{ background: bellOn ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>
      </div>

      <SectionTitle theme={theme}>Motion</SectionTitle>
      <div className="r-setlist">
        <div className="r-setrow">
          <span>
            <span className="r-switch-label">Moving scenes</span>
            <span className="r-note">{reduced ? 'Your device asks for reduced motion, so the places are painted once and stay still.' : 'Off, the places are painted once and stay still; the music is unchanged.'}</span>
          </span>
          <button type="button" role="switch" aria-checked={!still && !reduced} disabled={reduced} aria-label="Moving scenes" className="r-switch" onClick={toggleStill}
            style={{ background: !still && !reduced ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>
      </div>

      <SectionTitle theme={theme}>Learn more</SectionTitle>
      <div className="r-navrows">
        <NavRow theme={theme} icon={SlidersHorizontal} title="How it works" note="The engine, the control law, the signal and what moves the scenes" onClick={() => setSub('how')} />
        <NavRow theme={theme} icon={BookOpen} title="About and music credits" note="What Resonaite is, and the fifteen pieces it plays" onClick={() => setSub('about')} />
      </div>
    </div>
  );
}
