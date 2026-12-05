/** Album and playlist pages: a header in the world's light, the actions, and the tracks. */
import { useEffect, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { apiJson } from '../api';
import { useData } from '../data/DataContext';
import { SESSION_PRESETS } from './Home';
import { BackLink, GhostButton, Panel, PrimaryButton, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { albumCover } from '../scene/stills';
import { THEMES } from '../theme/themes';

const minutes = (tracks) => Math.round(tracks.reduce((s, t) => s + (t.durationSeconds || 0), 0) / 60);

/** A collection's header, set on the place: an album shows its cover, in the world it belongs to. */
function Hero({ theme, eyebrow, title, meta, mode }) {
  return (
    <header className="r-coll-head">
      {mode && <span className="r-coll-cover" style={{ background: albumCover(THEMES, mode, theme.colors.bg3, { width: 400, height: 400 }) }} aria-hidden="true" />}
      <div>
        <p className="r-eyebrow">{eyebrow}</p>
        <h1 className="r-display" style={{ fontFamily: SERIF }}>{title}</h1>
        <p className="r-lede">{meta}</p>
      </div>
    </header>
  );
}

export function AlbumPage({ theme, album, onBack, currentId, playing, onPlay, onSessionStart }) {
  const modeId = album.moodCategory?.toLowerCase();
  const [tracks, setTracks] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    apiJson(`/api/albums/${album.id}`).then((d) => setTracks(d.tracks)).catch((e) => setError(e.message));
  }, [album.id]);
  return (
    <div className="r-main r-page">
      <BackLink theme={theme} onClick={onBack}>Library</BackLink>
      <Hero theme={theme} mode={modeId} eyebrow={`Album · ${album.moodCategory}`}
        title={album.title} meta={`${album.trackCount} pieces · ${minutes(tracks)} min`} />
      <p className="r-lede r-coll-lede">{album.description}</p>
      <div className="r-coll-actions">
        <PrimaryButton theme={theme} disabled={!tracks.length} onClick={() => onPlay(tracks[0], tracks)}>
          <Play size={18} aria-hidden="true" /> Play the album
        </PrimaryButton>
        {SESSION_PRESETS[modeId] && <GhostButton theme={theme} onClick={() => onSessionStart(SESSION_PRESETS[modeId])}>Start a {album.moodCategory} session</GhostButton>}
      </div>
      {error && <p className="r-error" role="alert">{error}</p>}
      <Panel theme={theme} style={{ padding: '4px 12px' }}>
        <TrackList theme={theme} tracks={tracks} currentId={currentId} playing={playing} onPlay={onPlay} numbered empty="Loading…" />
      </Panel>
    </div>
  );
}

export function PlaylistPage({ theme, playlist, onBack, currentId, playing, onPlay }) {
  const data = useData();
  const [detail, setDetail] = useState(null);
  const [name, setName] = useState(playlist.name);
  const [error, setError] = useState('');
  const load = () => apiJson(`/api/playlists/${playlist.id}`).then(setDetail).catch((e) => setError(e.message));
  useEffect(() => { void load(); }, [playlist.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const rename = async (e) => {
    e.preventDefault();
    try { await apiJson(`/api/playlists/${playlist.id}`, { method: 'PATCH', body: JSON.stringify({ name }) }); await data.refreshPlaylists(); } catch (err) { setError(err.message); }
  };
  const remove = async (trackId) => {
    try { await apiJson(`/api/playlists/${playlist.id}/tracks/${trackId}`, { method: 'DELETE' }); await load(); await data.refreshPlaylists(); } catch (err) { setError(err.message); }
  };
  const del = async () => {
    try { await apiJson(`/api/playlists/${playlist.id}`, { method: 'DELETE' }); await data.refreshPlaylists(); onBack(); } catch (err) { setError(err.message); }
  };
  const tracks = detail?.tracks || [];

  return (
    <div className="r-main r-page">
      <BackLink theme={theme} onClick={onBack}>Library</BackLink>
      <Hero theme={theme} eyebrow="Playlist" title={detail?.name || playlist.name}
        meta={`${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} · ${minutes(tracks)} min`} />
      <form className="r-inline-form" onSubmit={rename}>
        <label className="r-sr" htmlFor="pl-name">Playlist name</label>
        <input id="pl-name" className="r-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <GhostButton theme={theme} type="submit" disabled={!name.trim() || name === detail?.name}>Rename</GhostButton>
      </form>
      <div className="r-coll-actions">
        <PrimaryButton theme={theme} disabled={!tracks.length} onClick={() => onPlay(tracks[0], tracks)}><Play size={18} aria-hidden="true" /> Play the playlist</PrimaryButton>
        <GhostButton theme={theme} tone="danger" onClick={del}><Trash2 size={16} aria-hidden="true" /> Delete playlist</GhostButton>
      </div>
      {error && <p className="r-error" role="alert">{error}</p>}
      <Panel theme={theme} style={{ padding: '4px 12px' }}>
        <TrackList theme={theme} tracks={tracks} currentId={currentId} playing={playing} onPlay={onPlay} numbered
          empty={detail ? 'This playlist is empty. Add tracks with the ⋯ button on any track.' : 'Loading…'}
          extraFor={(t) => (
            <button type="button" className="r-icon-btn" aria-label={`Remove ${t.title} from this playlist`} onClick={() => remove(t.id)}>
              <Trash2 size={16} color={theme.colors.textDim} />
            </button>
          )} />
      </Panel>
    </div>
  );
}
