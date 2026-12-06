/**
 * Home: the shore at arrival. One thing to do now (continue, or the session
 * this hour suggests), the cross-section of every session so far, the modes,
 * the albums and anything this account made, all set on the landscape.
 */
import { ArrowRight, Pause, Play } from 'lucide-react';
import { useData } from '../data/DataContext';
import { PRESETS } from '../engine/presets';
import { THEMES } from '../theme/themes';
import { PrimaryButton, SectionTitle, TrackList, fmtDuration } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { hourNow } from '../scene/LivingScene';
import { albumCover } from '../scene/stills';
import { ModePicker } from '../components/ModePicker';
import { HistoryRings } from '../components/HistoryRings';

export const SESSION_PRESETS = {
  focus: { sessionLen: 25, breakLen: 5, rounds: 4, mode: 'focus' },
  relax: { sessionLen: 30, breakLen: 10, rounds: 2, mode: 'relax' },
  sleep: { sessionLen: 45, breakLen: 15, rounds: 1, mode: 'sleep' },
};

/** The mode this hour suggests: Focus by day, Relax in the evening, Sleep at night. */
import { suggestedMode } from '../data/hour';
export { suggestedMode };



export function Home({ theme, currentTrack, onToggle, resume, sessionActive = false, onOpenSession, currentId, playing, onPlay, onResume, onAlbumOpen, onSessionStart, onOpenSessions, onOpenLibrary }) {
  const data = useData();
  const hour = Math.floor(hourNow());
  const pick = suggestedMode(hour);
  const p = PRESETS[pick];
  const album = data.albums.find((a) => a.moodCategory === p.name);
  const albumTracks = album ? data.tracks.filter((t) => t.albumId === album.id) : [];
  const mine = data.tracks.filter((t) => t.source === 'generated');
  const sessions = data.stats?.recentSessions || [];
  const track = currentTrack || resume?.track || albumTracks[0];
  const trackAlbum = data.albums.find((item) => item.id === track?.albumId);
  const resumeSaved = !currentTrack && !!resume?.track;
  const ActionIcon = playing && !sessionActive ? Pause : Play;

  return (
    <div className="r-main r-page r-page-home">
      <section className="r-arrival" aria-labelledby="home-title">
        <p className="r-eyebrow">{sessionActive ? 'Session in progress' : playing ? 'Now playing' : resumeSaved ? 'Where you left off' : 'Listening room'}</p>
        <h1 id="home-title" className="r-display" style={{ fontFamily: SERIF }}>
          {sessionActive ? 'Your session' : track?.title || 'Choose a piece'}
        </h1>
        {!sessionActive && track && <p className="r-lede">{[track.artist, trackAlbum?.title, resumeSaved && fmtDuration(resume.t)].filter(Boolean).join(' · ')}</p>}
        <div className="r-actions">
          <PrimaryButton theme={theme} onClick={sessionActive ? onOpenSession : resumeSaved ? onResume : track ? onToggle : onOpenLibrary}>
            <ActionIcon size={18} aria-hidden="true" />
            {sessionActive ? 'Return to session' : playing ? 'Pause music' : resumeSaved || currentTrack ? 'Resume music' : track ? 'Play music' : 'Open library'}
          </PrimaryButton>
        </div>
      </section>
      {document.documentElement.dataset.edition === 'studio' && trackAlbum && <section className="r-programme">
        <h2 className="r-h2">From {trackAlbum.title}</h2>
        <TrackList theme={theme} tracks={data.tracks.filter(t => t.albumId === trackAlbum.id).slice(0, 3)}
          currentId={currentId} playing={playing} onPlay={onPlay} />
      </section>}
      {document.documentElement.dataset.edition === 'atlas' && <p className="r-place">{theme.name} · {theme.description}</p>}
      <details className="r-home-drawer"><summary>Plan a session</summary>
        <ModePicker onOpen={(m) => onSessionStart(SESSION_PRESETS[m])} />
      <section className="r-rings-home" aria-labelledby="rings-title">
        <HistoryRings theme={theme} size={220} />
        <div>
          <h2 id="rings-title" className="r-h2" style={{ fontFamily: SERIF }}>Your rings</h2>
          {sessions.length ? (
            <>
              <p className="r-note">{data.stats.totalSessions} {data.stats.totalSessions === 1 ? 'session' : 'sessions'}, {Math.round(data.stats.totalSeconds / 60)} minutes.</p>
              <button type="button" className="r-linkbtn" onClick={onOpenSessions}>See them one by one <ArrowRight size={14} aria-hidden="true" /></button>
            </>
          ) : (
            <p className="r-note">Finish a session and it becomes your first ring.</p>
          )}
        </div>
      </section>

      </details>
      <details className="r-home-drawer"><summary>Browse albums</summary>
      <div className="r-covers">
        {data.albums.length === 0 && [0, 1, 2].map((i) => <div key={i} className="r-cover r-cover-ghost" aria-hidden="true" />)}
        {data.albums.map((a) => (
          <button key={a.id} type="button" className="r-cover" onClick={() => onAlbumOpen(a)}>
            <span className="r-cover-art" style={{ background: albumCover(THEMES, a.moodCategory, theme.colors.bg3) }} />
            <span className="r-cover-title" style={{ fontFamily: SERIF }}>{a.title}</span>
            <span className="r-cover-meta">{a.moodCategory} · {a.trackCount} pieces</span>
          </button>
        ))}
      </div>

      {mine.length > 0 && (
        <>
          <SectionTitle theme={theme} note={`${mine.length}`}>Made by you</SectionTitle>
          <TrackList theme={theme} tracks={mine} currentId={currentId} playing={playing} onPlay={onPlay} />
        </>
      )}

      <button type="button" className="r-more" onClick={onOpenLibrary}>
        <span>All fifteen pieces, your likes and playlists</span>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
      </details>
    </div>
  );
}
