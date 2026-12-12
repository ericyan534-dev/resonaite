/**
 * Create: a description becomes an instrumental piece. A language model
 * turns the words into a title and style tags, a music model renders it, and the server
 * saves it to this account's library. Limits are set and enforced by the
 * server; this screen shows them before the button is pressed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { apiJson, ApiError } from '../api';
import { useData } from '../data/DataContext';
import { Panel, PrimaryButton, SectionTitle, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';

const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].flatMap((k) => [`${k} Major`, `${k} Minor`]);
const MAX = 400;
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function quotaLine(q) {
  if (!q) return 'Checking today’s allowance…';
  if (!q.enabled) return 'Music creation is unavailable here. You can still play existing pieces.';
  const resets = new Date(q.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (q.remainingToday <= 0) return `Your generation for today is used up. It resets at ${resets} your time (00:00 UTC).`;
  if (q.globalRemaining <= 0) return `Today’s generation budget for everyone is used up. It resets at ${resets} your time.`;
  return `Each account can make ${q.perAccount === 1 ? 'one piece' : `${q.perAccount} pieces`} a day. You have ${q.remainingToday} left today; ${q.globalRemaining} remain for everyone.`;
}

export function Generate({ onOpenLibrary, theme, currentId, playing, onPlay, onGenStateChange }) {
  const data = useData();
  const [prompt, setPrompt] = useState('');
  const [mode, setMode] = useState('simple');
  const [enhance, setEnhance] = useState(true);
  const [bpm, setBpm] = useState(72);
  const [musKey, setMusKey] = useState('D Minor');
  const [avoid, setAvoid] = useState('');
  const [quota, setQuota] = useState(null);
  const [job, setJob] = useState(null);
  const [history, setHistory] = useState([]);
  const [error, setError] = useState('');
  // A result or an error that lands below the fold (a phone, behind the player) is brought into view.
  const outcomeRef = useRef(null);
  useEffect(() => {
    outcomeRef.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [error, job?.status]);
  const poll = useRef(null);

  const refreshQuota = useCallback(async () => {
    try { setQuota(await apiJson('/api/generate/quota')); } catch (e) { setError(e.message); }
  }, []);
  const refreshHistory = useCallback(async () => {
    try { setHistory((await apiJson('/api/generate/history')).jobs); } catch { /* shown via quota error */ }
  }, []);

  const watch = useCallback((jobId) => {
    window.clearInterval(poll.current);
    onGenStateChange('generating');
    const tick = async () => {
      try {
        const j = await apiJson(`/api/generate/${jobId}`);
        setJob(j);
        if (j.status === 'completed' || j.status === 'failed') {
          window.clearInterval(poll.current);
          onGenStateChange(j.status === 'completed' ? 'done' : 'idle');
          await Promise.all([refreshQuota(), refreshHistory(), data.refreshTracks(), data.refreshLibrary()]);
        }
      } catch (e) {
        setError(e.message);
      }
    };
    void tick();
    poll.current = window.setInterval(tick, 4000);
  }, [data, onGenStateChange, refreshHistory, refreshQuota]);

  useEffect(() => {
    void refreshQuota();
    void refreshHistory();
    return () => window.clearInterval(poll.current);
  }, [refreshQuota, refreshHistory]);

  // Pick up a piece that was already being made, for example after a reload.
  useEffect(() => {
    if (quota?.inFlight && (!job || job.jobId !== quota.inFlight)) watch(quota.inFlight);
  }, [quota, job, watch]);

  const busy = job && (job.status === 'pending' || job.status === 'processing');
  const blocked = !quota || !quota.enabled || quota.remainingToday <= 0 || quota.globalRemaining <= 0;

  const go = async (e) => {
    e.preventDefault();
    setError('');
    if (!prompt.trim()) { setError('Describe the music first, in a few words.'); return; }
    const body = { prompt: prompt.trim(), mode, enhance };
    if (mode === 'advanced') Object.assign(body, { bpm, key: musKey, negativePrompt: avoid.trim() });
    try {
      const d = await apiJson('/api/generate', { method: 'POST', body: JSON.stringify(body) });
      setQuota(d.quota);
      setJob({ jobId: d.jobId, status: 'pending', elapsedSeconds: 0 });
      watch(d.jobId);
    } catch (err) {
      setError(err.message);
      if (err instanceof ApiError && err.body?.quota) setQuota(err.body.quota);
    }
  };

  const mine = data.tracks.filter((t) => t.source === 'generated');
  const stage = !job ? -1 : job.status === 'pending' ? 0 : job.status === 'processing' ? 1 : job.status === 'completed' ? 2 : -1;
  const left = quota && quota.enabled ? Math.max(0, Math.min(quota.remainingToday, quota.globalRemaining)) : 0;

  return (
    <div className="r-main r-narrow">
      <header className="r-arrival r-arrival-sm">

        <h1 className="r-display" style={{ fontFamily: SERIF }}>Create music</h1>
        {quota && blocked && !busy ? <div role="status">
          <p className="r-lede">{quotaLine(quota)}</p>
          <button type="button" className="r-linkbtn" onClick={onOpenLibrary}>Browse the library →</button>
        </div> : <p className="r-lede">Describe a two to four minute instrumental for your library.</p>}
      </header>

      <Panel hidden={Boolean(quota && blocked && !busy && stage !== 2 && !error)} theme={theme} as="form" onSubmit={go} className="r-create">
        <label className="r-field r-field-big">Describe the music
          <textarea className="r-input" rows={2} maxLength={MAX} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="For example: warm piano and soft strings, for reading late" />
          <span className="r-field-count">{prompt.length} / {MAX}</span>
        </label>

        <details className="r-disclose" open={mode === 'advanced'} onToggle={(e) => setMode(e.currentTarget.open ? 'advanced' : 'simple')}>
          <summary>Musical settings</summary>
          <div className="r-grid-2" style={{ marginTop: 12 }}>
            <label className="r-field">Tempo, {bpm} BPM
              <input type="range" min="40" max="180" value={bpm} onChange={(e) => setBpm(Number(e.target.value))} />
            </label>
            <label className="r-field">Key
              <select className="r-input" value={musKey} onChange={(e) => setMusKey(e.target.value)}>
                {KEYS.map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </label>
            <label className="r-field" style={{ gridColumn: '1 / -1' }}>Avoid
              <input className="r-input" value={avoid} maxLength={200} onChange={(e) => setAvoid(e.target.value)} placeholder="Drums, distortion" />
            </label>
          </div>
          <div className="r-switch-row">
          <span>
            <span className="r-switch-label">Expand my words first</span>
            <span className="r-note">Turns a short description into a fuller brief before the music is made.</span>
          </span>
          <button type="button" role="switch" aria-checked={enhance} aria-label="Expand my words first" className="r-switch" onClick={() => setEnhance(!enhance)}
            style={{ background: enhance ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>
        </details>


        {error && <p ref={outcomeRef} className="r-error" role="alert">{error}</p>}

        <div className="r-create-go">
          <PrimaryButton theme={theme} type="submit" disabled={busy || blocked}>
            <Sparkles size={18} aria-hidden="true" />
            {busy ? 'Making your piece…' : 'Make the piece'}
          </PrimaryButton>
          <p className="r-allowance" role="status">
            {quota && quota.enabled && !blocked ? <><strong>{left}</strong> {left === 1 ? 'piece' : 'pieces'} left today</> : quotaLine(quota)}
          </p>
        </div>

        {(busy || stage === 2) && (
          <ol className="r-progress" aria-label="Progress">
            {['Shaping your words', 'Rendering the music', 'Saved to your library'].map((label, i) => (
              <li key={label} data-state={stage > i || stage === 2 ? 'done' : stage === i ? 'now' : 'later'}>
                <span className="r-progress-dot" aria-hidden="true" />
                <span>{label}{stage === i && busy ? ` · ${fmtClock(job.elapsedSeconds || 0)}` : ''}</span>
              </li>
            ))}
          </ol>
        )}
        {busy && <p className="r-note" aria-live="polite">This usually takes one to three minutes. You can leave this page; a note appears in the top bar when it is ready.</p>}
        {job?.status === 'failed' && <p ref={outcomeRef} className="r-error" role="alert">{job.error}</p>}
      </Panel>

      {job?.status === 'completed' && job.track && (
        <div ref={outcomeRef}>
        <Panel theme={theme} className="r-made" style={{ padding: '4px 12px' }}>
          <TrackList theme={theme} tracks={[job.track]} currentId={currentId} playing={playing} onPlay={onPlay} />
        </Panel>
        </div>
      )}

      {mine.length > 0 && <>
      <SectionTitle theme={theme} note={mine.length ? `${mine.length}` : undefined}>Your pieces</SectionTitle>

        <Panel theme={theme} style={{ padding: '4px 12px' }}>
          <TrackList theme={theme} tracks={mine} currentId={currentId} playing={playing} onPlay={onPlay} />
        </Panel>
      </>}

      {history.some((h) => h.status === 'failed') && (
        <details className="r-disclose" style={{ marginTop: 18 }}>
          <summary>Attempts that did not finish</summary>
          <ul className="r-list">
            {history.filter((h) => h.status === 'failed').map((h) => (
              <li key={h.jobId} className="r-hist">
                <span>{new Date(h.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span className="r-err-text">{h.error}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <p hidden={Boolean(quota && !quota.enabled)} className="r-note" style={{ marginTop: 28 }}>
        Music providers receive your description. Resonaite keeps only the title and style tags they return.
      </p>
    </div>
  );
}
