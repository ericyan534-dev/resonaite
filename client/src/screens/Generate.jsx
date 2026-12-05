/**
 * Create: a description becomes an instrumental piece. Gemini turns the
 * words into a title and style tags, Suno renders the music, and the server
 * saves it to this account's library. Limits are set and enforced by the
 * server; this screen shows them before the button is pressed.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { apiJson, ApiError } from '../api';
import { useData } from '../data/DataContext';
import { Chip, Panel, PageTitle, PrimaryButton, TrackList } from '../ui/primitives';

const KEYS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'].flatMap((k) => [`${k} Major`, `${k} Minor`]);
const MAX = 400;
const fmtClock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

function quotaLine(q) {
  if (!q) return 'Checking today’s allowance…';
  if (!q.enabled) return 'Music generation is switched off on this server today.';
  const resets = new Date(q.resetsAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  if (q.remainingToday <= 0) return `Your generation for today is used up. It resets at ${resets} your time (00:00 UTC).`;
  if (q.globalRemaining <= 0) return `Today’s generation budget for everyone is used up. It resets at ${resets} your time.`;
  return `Each account can make ${q.perAccount === 1 ? 'one piece' : `${q.perAccount} pieces`} a day. You have ${q.remainingToday} left today; ${q.globalRemaining} remain for everyone.`;
}

export function Generate({ theme, currentId, playing, onPlay, onGenStateChange }) {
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

  return (
    <div className="r-main r-narrow">
      <PageTitle theme={theme} eyebrow="Create" title="Make a piece from a description">
        Describe the music you want. It comes back as an instrumental of two to four minutes, saved to your library.
      </PageTitle>

      <Panel theme={theme} as="form" onSubmit={go} style={{ display: 'grid', gap: 14 }}>
        <div className="r-chip-row" role="group" aria-label="Detail">
          <Chip theme={theme} on={mode === 'simple'} onClick={() => setMode('simple')}>Simple</Chip>
          <Chip theme={theme} on={mode === 'advanced'} onClick={() => setMode('advanced')}>With tempo and key</Chip>
        </div>
        <label className="r-field">Description
          <textarea className="r-input" rows={3} maxLength={MAX} value={prompt} onChange={(e) => setPrompt(e.target.value)}
            placeholder="Warm piano and soft strings for reading late at night" />
          <span style={{ textAlign: 'right' }}>{prompt.length} / {MAX}</span>
        </label>

        <div className="r-switch-row" style={{ padding: 0 }}>
          <span>
            <span className="r-switch-label">Expand the description</span>
            <span className="r-note">Gemini writes a fuller style brief from your words before the music is made.</span>
          </span>
          <button type="button" role="switch" aria-checked={enhance} aria-label="Expand the description" className="r-switch" onClick={() => setEnhance(!enhance)}
            style={{ background: enhance ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </div>

        {mode === 'advanced' && (
          <div className="r-grid-2">
            <label className="r-field">Tempo, {bpm} BPM
              <input type="range" min="40" max="180" value={bpm} onChange={(e) => setBpm(Number(e.target.value))} style={{ accentColor: theme.colors.accent }} />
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
        )}

        <p className="r-note" role="status">{quotaLine(quota)}</p>
        {error && <p className="r-error" role="alert">{error}</p>}

        <PrimaryButton theme={theme} type="submit" disabled={busy || blocked || !prompt.trim()}>
          <Sparkles size={16} aria-hidden="true" />
          {busy ? 'Making your piece…' : 'Make it'}
        </PrimaryButton>

        {busy && (
          <p className="r-note" aria-live="polite">
            {job.status === 'pending' ? 'Shaping the description.' : 'The music is being rendered.'} {fmtClock(job.elapsedSeconds || 0)} so far; this usually takes one to three minutes. You can leave this page.
          </p>
        )}
        {job?.status === 'failed' && <p className="r-error" role="alert">{job.error}</p>}
      </Panel>

      {job?.status === 'completed' && job.track && (
        <>
          <p className="r-success" style={{ marginTop: 18 }}>Done. “{job.track.title}” is saved in your library under Made by you.</p>
          <Panel theme={theme} style={{ padding: '4px 12px', marginTop: 10 }}>
            <TrackList theme={theme} tracks={[job.track]} currentId={currentId} playing={playing} onPlay={onPlay} />
          </Panel>
        </>
      )}

      {history.length > 0 && (
        <>
          <h2 className="r-h3" style={{ marginTop: 28 }}>Your recent attempts</h2>
          <ul className="r-list">
            {history.map((h) => (
              <li key={h.jobId} className="r-hist" style={{ borderColor: theme.colors.glassBorder }}>
                <span>{new Date(h.createdAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <span className={h.status === 'failed' ? 'r-err-text' : undefined} style={h.status === 'failed' ? undefined : { color: theme.colors.textDim }}>
                  {h.status === 'completed' ? `Made “${h.track?.title}”` : h.status === 'failed' ? h.error : 'In progress'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="r-note" style={{ marginTop: 24 }}>
        Music by Suno (model {quota?.model || 'V6_MINI'}) through kie.ai; the description is shaped by Google Gemini. Your words go to both services, and Resonaite keeps only the title and style tags they produce.
      </p>
    </div>
  );
}
