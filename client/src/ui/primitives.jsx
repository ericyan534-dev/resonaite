/**
 * Shared pieces of the interface, so every screen uses the same buttons,
 * panels and track rows. Colours come from the theme; sizes and spacing
 * from styles/app.css.
 */
import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, Heart, MoreHorizontal, Play, Pause } from 'lucide-react';
import { useData } from '../data/DataContext';
import { useEscape } from './hooks';
import { SERIF } from './type';

export const fmtDuration = (s) => (Number.isFinite(s) && s > 0 ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

/** "Artist · 3:04 · 108 BPM", leaving out anything unknown. */
export function trackMeta(t, { withMood = false } = {}) {
  return [withMood ? t.moodCategory : null, t.artist, fmtDuration(t.durationSeconds), t.bpm ? `${t.bpm} BPM` : null]
    .filter(Boolean).join(' · ');
}

/** A quiet surface. The old frosted-glass blur is kept only for the fixed bars, where it has a job. */
export function Panel({ theme, children, style, className = '', as: Tag = 'div', ...rest }) {
  return (
    <Tag className={`r-panel ${className}`} style={{ background: theme.colors.glass, borderColor: theme.colors.glassBorder, borderRadius: theme.cardRadius, ...style }} {...rest}>
      {children}
    </Tag>
  );
}

export function PrimaryButton({ theme, children, style, className = '', ...rest }) {
  return (
    <button type="button" className={`r-btn r-btn-primary ${className}`} style={{ background: theme.colors.accent, color: theme.colors.bg1, ...style }} {...rest}>
      {children}
    </button>
  );
}

export function GhostButton({ theme, children, style, tone, className = '', ...rest }) {
  const danger = tone === 'danger';
  return (
    <button type="button" className={`r-btn r-btn-ghost ${className}`}
      style={{ borderColor: danger ? 'rgba(255,150,140,0.45)' : theme.colors.glassBorder, color: danger ? '#ffb4a8' : theme.colors.text, ...style }} {...rest}>
      {children}
    </button>
  );
}

/** A selectable option in a group: pressed state is real (aria-pressed), not just colour. */
export function Chip({ theme, on, children, style, ...rest }) {
  return (
    <button type="button" className="r-chip" aria-pressed={rest.role ? undefined : on}
      style={{
        background: on ? `${theme.colors.accent}26` : 'rgba(255,255,255,0.04)',
        borderColor: on ? theme.colors.accent : theme.colors.glassBorder,
        color: on ? theme.colors.accent : theme.colors.text,
        ...style,
      }} {...rest}>
      {children}
    </button>
  );
}

export function BackLink({ theme, onClick, children }) {
  return (
    <button type="button" className="r-back" onClick={onClick} style={{ color: theme.colors.textDim }}>
      <ChevronLeft size={16} aria-hidden="true" />
      <span>{children}</span>
    </button>
  );
}

/** Section heading and an optional count or note beside it. */
export function SectionTitle({ theme, children, note }) {
  return (
    <div className="r-section-title">
      <h2 className="r-h2" style={{ fontFamily: SERIF, color: theme.colors.text }}>{children}</h2>
      {note && <span style={{ color: theme.colors.textDim }}>{note}</span>}
    </div>
  );
}

export function PageTitle({ theme, eyebrow, title, children }) {
  return (
    <header className="r-page-title">
      {eyebrow && <p className="r-eyebrow" style={{ color: theme.colors.accent }}>{eyebrow}</p>}
      <h1 className="r-h1" style={{ fontFamily: SERIF, color: theme.colors.text }}>{title}</h1>
      {children && <p className="r-lede" style={{ color: theme.colors.textDim }}>{children}</p>}
    </header>
  );
}

/** Add to library, like, add to a playlist: one menu per track. */
function TrackMenu({ theme, track, onClose }) {
  const data = useData();
  const ref = useRef(null);
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [msg, setMsg] = useState('');
  useEscape(true, onClose);
  useEffect(() => {
    ref.current?.querySelector('button, input')?.focus();
    const away = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [onClose]);
  const inLib = data.library.has(track.id);
  const act = async (fn, done) => {
    try { await fn(); setMsg(done); setTimeout(onClose, 700); } catch (e) { setMsg(e.message); }
  };
  return (
    <div ref={ref} className="r-menu" role="menu" style={{ background: theme.colors.bg2, borderColor: theme.colors.glassBorder }}>
      {!inLib && <button type="button" role="menuitem" onClick={() => act(() => data.addToLibrary(track.id), 'Added to your library.')}>Add to library</button>}
      {inLib && <button type="button" role="menuitem" onClick={() => act(() => data.removeFromLibrary(track.id), 'Removed from your library.')}>Remove from library</button>}
      <p className="r-menu-k" style={{ color: theme.colors.textDim }}>Add to playlist</p>
      {data.playlists.map((p) => (
        <button key={p.id} type="button" role="menuitem" onClick={() => act(() => data.addToPlaylist(p.id, track.id), `Added to ${p.name}.`)}>{p.name}</button>
      ))}
      {naming ? (
        <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) act(async () => { const p = await data.createPlaylist(name.trim()); await data.addToPlaylist(p.id, track.id); }, `Added to ${name.trim()}.`); }}>
          <label className="r-sr" htmlFor={`pl-${track.id}`}>New playlist name</label>
          <input id={`pl-${track.id}`} className="r-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="New playlist name" />
          <button type="submit" role="menuitem" disabled={!name.trim()}>Create and add</button>
        </form>
      ) : (
        <button type="button" role="menuitem" onClick={() => setNaming(true)}>New playlist…</button>
      )}
      {msg && <p className="r-menu-msg" role="status" style={{ color: theme.colors.accent }}>{msg}</p>}
    </div>
  );
}

/**
 * One track in a list. The whole row plays the track; like and the menu are
 * separate buttons so each can be reached by keyboard.
 */
export function TrackRow({ theme, track, index, playing, onPlay, showMood = false, extra }) {
  const data = useData();
  const [menu, setMenu] = useState(false);
  const liked = Boolean(data.library.get(track.id)?.liked);
  return (
    <li className="r-row" style={{ borderColor: theme.colors.glassBorder }} data-current={playing ? 'true' : undefined}>
      <button type="button" className="r-row-main" onClick={() => onPlay(track)} aria-label={`Play ${track.title} by ${track.artist}`}>
        {index !== undefined ? <span className="r-row-n" style={{ color: theme.colors.textDim }}>{index + 1}</span> : null}
        <span className="r-row-play" style={{ background: `linear-gradient(135deg, ${track.coverGradient1 || theme.colors.bg3}, ${track.coverGradient2 || theme.colors.bg4})` }} aria-hidden="true">
          {playing ? <Pause size={14} color="#fff" /> : <Play size={14} color="#fff" />}
        </span>
        <span className="r-row-text">
          <span className="r-row-title" style={{ fontFamily: SERIF, color: playing ? theme.colors.accent : theme.colors.text }}>{track.title}</span>
          <span className="r-row-meta" style={{ color: theme.colors.textDim }}>{trackMeta(track, { withMood: showMood })}</span>
        </span>
      </button>
      {extra}
      <button type="button" className="r-icon-btn" aria-pressed={liked} aria-label={liked ? `Unlike ${track.title}` : `Like ${track.title}`}
        onClick={() => data.toggleLike(track.id).catch(() => {})}>
        <Heart size={16} color={liked ? theme.colors.accent : theme.colors.textDim} fill={liked ? theme.colors.accent : 'none'} />
      </button>
      <span className="r-menu-anchor">
        <button type="button" className="r-icon-btn" aria-haspopup="menu" aria-expanded={menu} aria-label={`More for ${track.title}`} onClick={() => setMenu((m) => !m)}>
          <MoreHorizontal size={16} color={theme.colors.textDim} />
        </button>
        {menu && <TrackMenu theme={theme} track={track} onClose={() => setMenu(false)} />}
      </span>
    </li>
  );
}

export function TrackList({ theme, tracks, currentId, playing, onPlay, numbered = false, showMood = false, empty, extraFor }) {
  if (!tracks.length) return <p className="r-empty" style={{ color: theme.colors.textDim }}>{empty}</p>;
  return (
    <ol className="r-list">
      {tracks.map((t, i) => (
        <TrackRow key={t.id} theme={theme} track={t} index={numbered ? i : undefined} playing={playing && currentId === t.id}
          onPlay={(tr) => onPlay(tr, tracks)} showMood={showMood} extra={extraFor?.(t)} />
      ))}
    </ol>
  );
}
