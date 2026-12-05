/** Album, playlist and mode pages: a header and a track list. */
import { useEffect, useState } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { apiJson } from '../api';
import { useData } from '../data/DataContext';
import { MoodIcon } from '../theme/MoodIcon';
import { PRESETS } from '../engine/presets';
import { BackLink, GhostButton, Panel, PrimaryButton, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { coverBackground } from '../scene/stills';

const MODE_ICON = { Focus: 'focused', Relax: 'calm', Sleep: 'tired' };
const minutes = (tracks) => Math.round(tracks.reduce((s, t) => s + (t.durationSeconds || 0), 0) / 60);

function Hero({ theme, c1, c2, eyebrow, title, meta, icon, mode }) {
  const base = `linear-gradient(135deg, ${c1}, ${c2})`;
  const bg = mode ? `linear-gradient(90deg, rgba(3,8,6,0.72), rgba(3,8,6,0.1) 70%), ${coverBackground(theme, mode, base, { width: 960, height: 300 })}` : base;
  return (
    <div className="r-coll-hero" style={{ background: bg, borderRadius: theme.cardRadius }}>
      {!mode && icon}
      <div>
        <p className="r-eyebrow" style={{ color: '#e8f5e9' }}>{eyebrow}</p>
        <h1 className="r-h1" style={{ fontFamily: SERIF, color: '#fff' }}>{title}</h1>
        <p style={{ color: 'rgba(255,255,255,0.85)' }}>{meta}</p>
      </div>
    </div>
  );
}

export function AlbumPage({ theme, album, onBack, currentId, playing, onPlay }) {
  const [tracks, setTracks] = useState([]);
  const [error, setError] = useState('');
  useEffect(() => {
    apiJson(`/api/albums/${album.id}`).then((d) => setTracks(d.tracks)).catch((e) => setError(e.message));
  }, [album.id]);
  return (
    <div className="r-main r-narrow">
      <BackLink theme={theme} onClick={onBack}>Back</BackLink>
      <Hero theme={theme} c1={album.coverGradient1} c2={album.coverGradient2} mode={album.moodCategory} eyebrow={`Album · ${album.moodCategory}`}
        title={album.title} meta={`${album.trackCount} pieces · ${minutes(tracks)} min`}
        icon={<MoodIcon themeId={theme.id} mood={MODE_ICON[album.moodCategory]} color="rgba(255,255,255,0.85)" size={44} />} />
      <p className="r-lede" style={{ color: theme.colors.textDim }}>{album.description}</p>
      <PrimaryButton theme={theme} style={{ margin: '16px 0' }} disabled={!tracks.length} onClick={() => onPlay(tracks[0], tracks)}>
        <Play size={16} aria-hidden="true" /> Play all
      </PrimaryButton>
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
    <div className="r-main r-narrow">
      <BackLink theme={theme} onClick={onBack}>Library</BackLink>
      <Hero theme={theme} c1={theme.colors.bg3} c2={theme.colors.bg4} eyebrow="Playlist" title={detail?.name || playlist.name}
        meta={`${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'} · ${minutes(tracks)} min`} />
      <form className="r-inline-form" onSubmit={rename}>
        <label className="r-sr" htmlFor="pl-name">Playlist name</label>
        <input id="pl-name" className="r-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <GhostButton theme={theme} type="submit" disabled={!name.trim() || name === detail?.name}>Rename</GhostButton>
      </form>
      <div style={{ display: 'flex', gap: 10, margin: '4px 0 16px', flexWrap: 'wrap' }}>
        <PrimaryButton theme={theme} disabled={!tracks.length} onClick={() => onPlay(tracks[0], tracks)}><Play size={16} aria-hidden="true" /> Play all</PrimaryButton>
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

const MODE_COPY = {
  focus: 'Pieces with a steady pulse, played through the Focus preset at 18 Hz.',
  relax: 'Slower pieces, played through the Relax preset at 10 Hz.',
  sleep: 'The quietest pieces, played through the Sleep preset at 2 Hz.',
};

export function ModePage({ theme, mode, onBack, currentId, playing, onPlay, onAlbumOpen, onSessionStart, sessionConfig }) {
  const data = useData();
  const name = PRESETS[mode].name;
  const tracks = data.tracks.filter((t) => t.moodCategory === name);
  const albums = data.albums.filter((a) => a.moodCategory === name);
  return (
    <div className="r-main r-narrow">
      <BackLink theme={theme} onClick={onBack}>Home</BackLink>
      <Hero theme={theme} c1={theme.colors.bg3} c2={theme.colors.bg4} eyebrow="Mode" title={`${name}, ${PRESETS[mode].rateHz} Hz`}
        meta={`${tracks.length} pieces · ${minutes(tracks)} min`}
        icon={<MoodIcon themeId={theme.id} mood={MODE_ICON[name]} color={theme.colors.accent} size={44} />} />
      <p className="r-lede" style={{ color: theme.colors.textDim }}>{MODE_COPY[mode]}</p>
      <div style={{ display: 'flex', gap: 10, margin: '16px 0', flexWrap: 'wrap' }}>
        <PrimaryButton theme={theme} onClick={() => onSessionStart(sessionConfig)}>Set up a {name.toLowerCase()} session</PrimaryButton>
        {albums.map((a) => <GhostButton key={a.id} theme={theme} onClick={() => onAlbumOpen(a)}>Album: {a.title}</GhostButton>)}
      </div>
      <Panel theme={theme} style={{ padding: '4px 12px' }}>
        <TrackList theme={theme} tracks={tracks} currentId={currentId} playing={playing} onPlay={onPlay} empty="Loading…" />
      </Panel>
    </div>
  );
}
