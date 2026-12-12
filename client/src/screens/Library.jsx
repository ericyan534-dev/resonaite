/**
 * The account's library: saved tracks, likes, pieces it made, and playlists.
 * Everything here is real data from the server; an empty tab says so.
 */
import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useData } from '../data/DataContext';
import { Chip, Panel, PrimaryButton, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { Grove } from '../components/Grove';
import { albumCover } from '../scene/stills';
import { THEMES } from '../theme/themes';

const TABS = [
  { id: 'all', label: 'All pieces' },
  { id: 'saved', label: 'Saved' },
  { id: 'liked', label: 'Liked' },
  { id: 'created', label: 'Made by you' },
  { id: 'playlists', label: 'Playlists' },
];

export function Library({ theme, currentId, playing, onPlay, onAlbumOpen, onPlaylistOpen, onCreate }) {
  const data = useData();
  const [tab, setTab] = useState('all');
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const saved = useMemo(() => [...data.library.values()].map((x) => x.track).filter(Boolean), [data.library]);
  const list = useMemo(() => {
    const base = tab === 'liked' ? saved.filter((t) => data.library.get(t.id)?.liked)
      : tab === 'created' ? data.tracks.filter((t) => t.source === 'generated')
        : tab === 'all' ? data.tracks
          : saved;
    const needle = q.trim().toLowerCase();
    return needle ? base.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(needle)) : base;
  }, [tab, saved, data.library, data.tracks, q]);

  const empty = {
    all: data.loaded ? 'The library is empty.' : 'Loading the library…',
    saved: 'Nothing saved yet. Use the ⋯ button on any track to add it, or like it with the heart.',
    liked: 'No liked tracks yet. The heart on any track likes it and saves it here.',
    created: 'Nothing made yet. Create turns a description into an instrumental piece.',
  }[tab];

  const create = async (e) => {
    e.preventDefault();
    setError('');
    try { await data.createPlaylist(newName.trim()); setNewName(''); } catch (err) { setError(err.message); }
  };

  return (
    <div className="r-main r-page">
      <header className="r-arrival r-arrival-sm">
        <h1 className="r-display" style={{ fontFamily: SERIF }}>Library</h1>
      </header>
      <div className="r-chip-row r-library-tabs" role="group" aria-label="Library sections">
        {TABS.map((t) => (
          <Chip key={t.id} theme={theme} on={tab === t.id} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</Chip>
        ))}
      </div>

      {tab !== 'playlists' && (
        <>
          <label className="r-search" style={{ borderColor: theme.colors.glassBorder }}>
            <Search size={16} aria-hidden="true" color={theme.colors.textDim} />
            <span className="r-sr">Search this list</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title or artist" />
            {q && <button className="r-linkbtn" type="button" onClick={() => setQ('')}>Clear</button>}
          </label>
          <Panel theme={theme} style={{ padding: '4px 12px' }}>
            <TrackList theme={theme} tracks={list} currentId={currentId} playing={playing} onPlay={onPlay} showMood={tab === "all"}
              empty={q ? 'Nothing here matches that search.' : empty} />
          </Panel>
          {tab === 'created' && list.length === 0 && (
            <PrimaryButton theme={theme} style={{ marginTop: 14 }} onClick={onCreate}>Go to Create</PrimaryButton>
          )}
        </>
      )}

      {tab === 'playlists' && (
        <>
          <form className="r-inline-form" onSubmit={create}>
            <label className="r-sr" htmlFor="new-playlist">New playlist name</label>
            <input id="new-playlist" className="r-input" value={newName} maxLength={80} onChange={(e) => setNewName(e.target.value)} placeholder="New playlist name" />
            <PrimaryButton theme={theme} type="submit" disabled={!newName.trim()}><Plus size={16} aria-hidden="true" />Create</PrimaryButton>
          </form>
          {error && <p className="r-error" role="alert">{error}</p>}
          {data.playlists.length === 0 ? (
            <p className="r-empty" style={{ color: theme.colors.textDim }}>No playlists yet. Name one above, then add tracks to it with the ⋯ button on any track.</p>
          ) : (
            <ul className="r-list">
              {data.playlists.map((p) => (
                <li key={p.id} className="r-row" style={{ borderColor: theme.colors.glassBorder }}>
                  <button type="button" className="r-row-main" onClick={() => onPlaylistOpen(p)}>
                    <span className="r-row-text">
                      <span className="r-row-title" style={{ fontFamily: SERIF }}>{p.name}</span>
                      <span className="r-row-meta" style={{ color: theme.colors.textDim }}>
                        {p.trackCount} {p.trackCount === 1 ? 'track' : 'tracks'}{p.durationSeconds ? ` · ${Math.round(p.durationSeconds / 60)} min` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      <details className="r-home-drawer"><summary>Browse albums</summary>
      <div className="r-covers r-covers-sm" aria-label="Albums">
        {data.albums.map((a) => (
          <button key={a.id} type="button" className="r-cover" onClick={() => onAlbumOpen(a)}>
            <span className="r-cover-art" style={{ background: albumCover(THEMES, a.moodCategory, theme.colors.bg3) }} />
            <span className="r-cover-title" style={{ fontFamily: SERIF }}>{a.title}</span>
            <span className="r-cover-meta">{a.moodCategory} · {a.trackCount} pieces</span>
          </button>
        ))}
      </div>
      </details>
      <details className="r-home-drawer"><summary>Explore your listening grove</summary>
        <Grove theme={theme} tracks={data.tracks} library={data.library} currentId={currentId} playing={playing} onPlay={onPlay} />
      </details>
    </div>
  );
}
