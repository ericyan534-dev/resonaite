/**
 * The account's library: saved tracks, likes, pieces it made, and playlists.
 * Everything here is real data from the server; an empty tab says so.
 */
import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useData } from '../data/DataContext';
import { Chip, Panel, PageTitle, PrimaryButton, SectionTitle, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { Grove } from '../components/Grove';

const TABS = [
  { id: 'saved', label: 'Saved' },
  { id: 'liked', label: 'Liked' },
  { id: 'created', label: 'Made by you' },
  { id: 'playlists', label: 'Playlists' },
];

export function Library({ theme, currentId, playing, onPlay, onAlbumOpen, onPlaylistOpen, onCreate }) {
  const data = useData();
  const [tab, setTab] = useState('saved');
  const [q, setQ] = useState('');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const saved = useMemo(() => [...data.library.values()].map((x) => x.track).filter(Boolean), [data.library]);
  const list = useMemo(() => {
    const base = tab === 'liked' ? saved.filter((t) => data.library.get(t.id)?.liked)
      : tab === 'created' ? data.tracks.filter((t) => t.source === 'generated')
        : saved;
    const needle = q.trim().toLowerCase();
    return needle ? base.filter((t) => `${t.title} ${t.artist}`.toLowerCase().includes(needle)) : base;
  }, [tab, saved, data.library, data.tracks, q]);

  const empty = {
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
    <div className="r-main r-narrow">
      <PageTitle theme={theme} title="Your library" />
      <Grove theme={theme} tracks={data.tracks} library={data.library} currentId={currentId} playing={playing} onPlay={onPlay} />

      <div className="r-chip-row" role="tablist" aria-label="Library sections">
        {TABS.map((t) => (
          <Chip key={t.id} theme={theme} on={tab === t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</Chip>
        ))}
      </div>

      {tab !== 'playlists' && (
        <>
          <label className="r-search" style={{ borderColor: theme.colors.glassBorder }}>
            <Search size={16} aria-hidden="true" color={theme.colors.textDim} />
            <span className="r-sr">Search this list</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by title or artist" />
          </label>
          <Panel theme={theme} style={{ padding: '4px 12px' }}>
            <TrackList theme={theme} tracks={list} currentId={currentId} playing={playing} onPlay={onPlay}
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

      <SectionTitle theme={theme}>Albums</SectionTitle>
      <div className="r-chip-row">
        {data.albums.map((a) => (
          <button key={a.id} type="button" className="r-chip" onClick={() => onAlbumOpen(a)}
            style={{ borderColor: theme.colors.glassBorder, background: 'rgba(255,255,255,0.04)', color: theme.colors.text }}>
            {a.title} <span style={{ color: theme.colors.textDim }}>· {a.moodCategory}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
