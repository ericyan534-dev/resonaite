/**
 * The way in. "Start listening" makes a guest account and starts music in
 * the same click; signing in or creating an account sits one step aside.
 * A guest account is a real account and can be saved with an email later.
 */
import { useState } from 'react';
import { Play } from 'lucide-react';
import { apiJson, TOKEN_KEY } from '../api';
import { PrintRoom } from '../components/PrintRoom';
import { PRINTS, plateURL } from '../scene/prints';
import { Mark } from '../components/Mark';
import { PrimaryButton } from '../ui/primitives';
import { SERIF } from '../ui/type';

export function Entry({ theme, onEnter, onUnlockAudio, onThemeChange }) {
  const [mode, setMode] = useState('choose'); // choose | signin | register
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const edition = document.documentElement.dataset.edition;
  const titles = {
    foundry: 'Listen closely.', parallel: 'Music for the moment.', atlas: theme.name,
    studio: 'The listening room.', letter: 'Take a moment here.',
  };
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enter = async (path, body, isGuest) => {
    setBusy(true);
    setError('');
    try {
      const d = await apiJson(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      localStorage.setItem(TOKEN_KEY, d.token);
      onEnter(d.user, { fresh: path !== '/api/auth/login', guest: isGuest, autoplay: isGuest });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const start = () => {
    // Wake the audio inside the click, so the music that follows is allowed to play.
    onUnlockAudio();
    void enter('/api/auth/guest', null, true);
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'register') void enter('/api/auth/register', { email, password, displayName: email.split('@')[0] }, false);
    else void enter('/api/auth/login', { email, password }, false);
  };

  const accountForm = (
    <form className="r-entry-form" onSubmit={submit} noValidate>
              <h1 className="r-entry-title r-entry-title-sm" style={{ fontFamily: SERIF }}>{mode === 'register' ? 'Create an account' : 'Welcome back'}</h1>
              <label className="r-field">Email
                <input className="r-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </label>
              <label className="r-field">Password
                <input className="r-input" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                  value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
              </label>
              {mode === 'register' && <p className="r-entry-note">At least 8 characters.</p>}
              {error && <p className="r-error" role="alert">{error}</p>}
              <PrimaryButton theme={theme} type="submit" disabled={busy}>{busy ? 'One moment…' : mode === 'register' ? 'Create account' : 'Sign in'}</PrimaryButton>
              <p className="r-entry-alt">
                <button type="button" className="r-linkbtn" onClick={() => { setMode(mode === 'register' ? 'signin' : 'register'); setError(''); }}>
                  {mode === 'register' ? 'I have an account' : 'Create an account instead'}
                </button>
                <span aria-hidden="true">·</span>
                <button type="button" className="r-linkbtn" onClick={() => { setMode('choose'); setError(''); }}>Back</button>
              </p>
            </form>
  );

  if (!edition) {
    const print = PRINTS[theme.id];
    return <main className="r-gallery-entry" style={{ '--room-ground': print.ink }}>
      <header className="r-gallery-head">
        <div className="r-entry-brand"><Mark size={30} /><span style={{fontFamily: SERIF}}>resonaite</span></div>
        <PrintRoom theme={theme} onSelect={onThemeChange} />
      </header>
      <div className="r-gallery-paper" style={{
        backgroundImage: `url(/landscapes/${theme.id}-proof.webp)`,
        backgroundPosition: `${print.focus*100}% 50%`,
      }}>
        <img key={theme.id} src={plateURL(theme.id)} alt={print.alt} fetchPriority="high" style={{objectPosition: `${print.focus*100}% 50%`}} />
      </div>
      {mode === 'choose' ? <footer className="r-gallery-caption">
        <div><p className="r-print-medium">{print.medium}</p><h1 style={{fontFamily: SERIF}}>{print.name}</h1></div>
        <p className="r-listen-copy">Music for focus, rest and sleep.</p>
        <div className="r-listen-actions">
          <PrimaryButton theme={theme} onClick={start} disabled={busy} className="r-gallery-play"><Play size={17} /> {busy ? 'Starting…' : 'Start listening'}</PrimaryButton>
          <small>30-day guest library</small>
          <button type="button" className="r-gallery-account" onClick={() => {setMode('signin'); setError('');}}>Account options</button>
          {error && <p className="r-error" role="alert">{error}</p>}
        </div>
      </footer> : <section className="r-gallery-auth">{accountForm}</section>}
    </main>;
  }
  return (
    <main className="r-entry">
        <div className="r-entry-inner">
          <div className="r-entry-brand"><Mark size={40} /><span style={{ fontFamily: SERIF }}>resonaite</span></div>
          {mode === 'choose' ? (
            <>
              <h1 className="r-entry-title" style={{ fontFamily: SERIF }}>{titles[edition] || 'A place to listen.'}</h1>
              <p className="r-entry-lede">
                {edition === 'atlas' ? theme.description + ' Start a piece in this landscape.' :
                  edition === 'letter' ? 'Settle into a piece of music. The light on the water follows the hour.' :
                  'Choose a piece for focus, rest or sleep. The landscape changes with the hour.'}
              </p>
              <PrimaryButton theme={theme} onClick={start} disabled={busy} className="r-btn-large">
                <Play size={20} aria-hidden="true" /> {busy ? 'Starting…' : 'Start listening'}
              </PrimaryButton>
              <p className="r-entry-note">Your guest library lasts 30 days. Add an email to keep it.</p>
              {error && <p className="r-error" role="alert">{error}</p>}
              <details className="r-entry-account"><summary>Account options</summary><p className="r-entry-alt">
                <button type="button" className="r-linkbtn" onClick={() => setMode('signin')}>I have an account</button>
                <span aria-hidden="true">·</span>
                <button type="button" className="r-linkbtn" onClick={() => setMode('register')}>Create an account</button>
              </p></details>
            </>
          ) : (
            accountForm
          )}
        </div>
    </main>
  );
}
