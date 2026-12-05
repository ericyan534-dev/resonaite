/**
 * The way in: one click as a guest, or an account with email and password.
 * A guest account is a real account; it can be saved with an email later.
 */
import { useState } from 'react';
import { apiJson, TOKEN_KEY } from '../api';
import { Mark } from '../components/Mark';
import { GhostButton, PrimaryButton } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { LivingScene } from '../scene/LivingScene';

export function Entry({ theme, onEnter }) {
  const [mode, setMode] = useState('choose'); // choose | signin | register
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const enter = async (path, body, isGuest) => {
    setBusy(true);
    setError('');
    try {
      const d = await apiJson(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
      localStorage.setItem(TOKEN_KEY, d.token);
      onEnter(d.user, { fresh: path !== '/api/auth/login', guest: isGuest });
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (mode === 'register') void enter('/api/auth/register', { email, password, displayName: email.split('@')[0] }, false);
    else void enter('/api/auth/login', { email, password }, false);
  };

  return (
    <LivingScene theme={theme} variant="entry" label="forest scene">
    <main className="r-entry">
      <div className="r-entry-inner r-entry-card">
        <Mark size={64} />
        <h1 className="r-entry-word" style={{ fontFamily: SERIF }}>resonaite</h1>
        <p className="r-entry-lede" style={{ color: theme.colors.textDim }}>
          Music played through an engine that pulses its middle band 2 to 18 times a second.
          A brain signal, a recording, a simulation or a dial you turn sets how deep the pulse goes.
        </p>

        <PrimaryButton theme={theme} onClick={() => enter('/api/auth/guest', null, true)} disabled={busy} style={{ width: '100%', minHeight: 52, fontSize: 16 }}>
          {busy && mode === 'choose' ? 'Opening…' : 'Continue as guest'}
        </PrimaryButton>
        <p className="r-note" style={{ textAlign: 'center' }}>
          A guest account keeps your library, playlists and sessions for 30 days. Save it with an email in Settings to keep it for good.
        </p>

        {mode === 'choose' ? (
          <div className="r-entry-alt">
            <GhostButton theme={theme} onClick={() => setMode('signin')}>Sign in</GhostButton>
            <GhostButton theme={theme} onClick={() => setMode('register')}>Create an account</GhostButton>
          </div>
        ) : (
          <form className="r-entry-form" onSubmit={submit} noValidate>
            <h2 className="r-h2" style={{ fontFamily: SERIF }}>{mode === 'register' ? 'Create an account' : 'Sign in'}</h2>
            <label className="r-field">Email
              <input className="r-input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="r-field">Password
              <input className="r-input" type="password" autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
            </label>
            {mode === 'register' && <p className="r-note">At least 8 characters.</p>}
            {error && <p className="r-error" role="alert">{error}</p>}
            <PrimaryButton theme={theme} type="submit" disabled={busy}>{busy ? 'One moment…' : mode === 'register' ? 'Create account' : 'Sign in'}</PrimaryButton>
            <button type="button" className="r-linkbtn" onClick={() => { setMode(mode === 'register' ? 'signin' : 'register'); setError(''); }} style={{ color: theme.colors.textDim }}>
              {mode === 'register' ? 'Already have an account? Sign in' : 'New here? Create an account'}
            </button>
          </form>
        )}
        {error && mode === 'choose' && <p className="r-error" role="alert">{error}</p>}
      </div>
    </main>
    </LivingScene>
  );
}
