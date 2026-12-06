/**
 * Home: the shore at arrival. One thing to do now (continue, or the session
 * this hour suggests), the cross-section of every session so far, the modes,
 * the albums and anything this account made, all set on the landscape.
 */
import { ArrowRight, Play } from 'lucide-react';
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

const planLine = (cfg) => `${cfg.rounds > 1 ? `${cfg.rounds} × ` : ''}${cfg.sessionLen} minutes${cfg.rounds > 1 ? `, ${cfg.breakLen}-minute breaks` : ''}`;

export function Home({ theme, user, resume, sessionActive = false, onOpenSession, currentId, playing, onPlay, onResume, onAlbumOpen, onSessionStart, onOpenSessions, onOpenLibrary }) {
  const data = useData();
  const hour = Math.floor(hourNow());
  const greet = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = user && !user.isGuest && user.displayName ? `, ${user.displayName}` : '';
  const pick = suggestedMode(hour);
  const cfg = SESSION_PRESETS[pick];
  const p = PRESETS[pick];
  const album = data.albums.find((a) => a.moodCategory === p.name);
  const albumTracks = album ? data.tracks.filter((t) => t.albumId === album.id) : [];
  const mine = data.tracks.filter((t) => t.source === 'generated');
  const sessions = data.stats?.recentSessions || [];
  // While a session runs, Home offers only the way back to it; the main player waits.
  const resumable = resume && resume.track && !playing && !sessionActive;

  return (
    <div className="r-main r-page r-page-home">
      <section className="r-arrival" aria-labelledby="home-title">
        {/* On a phone the hour's line repeats the sentence below it and would sit on the bright horizon; it is kept only when it says something new. */}
        <p className={`r-eyebrow${resumable ? '' : ' r-eyebrow-repeat'}`}>{resumable ? 'Where you left off' : `This hour · ${p.name}`}</p>
        <h1 id="home-title" className="r-display" style={{ fontFamily: SERIF }}>{greet}{name}.</h1>
        <p className="r-lede">
          {resumable
            ? <>{resume.track.title}, {resume.track.artist}, from {fmtDuration(resume.t) || '0:00'}.</>
            : <>{p.name}, {planLine(cfg)}.</>}
        </p>
        <div className="r-actions">
          {sessionActive ? (
            <PrimaryButton theme={theme} onClick={onOpenSession}><Play size={18} aria-hidden="true" /> Back to the session</PrimaryButton>
          ) : resumable ? (
            <>
              <PrimaryButton theme={theme} onClick={onResume}><Play size={18} aria-hidden="true" /> Continue listening</PrimaryButton>
              <button type="button" className="r-linkbtn" onClick={() => onSessionStart(cfg)}>or start a {p.name} session</button>
            </>
          ) : (
            <>
              <PrimaryButton theme={theme} onClick={() => onSessionStart(cfg)}><Play size={18} aria-hidden="true" /> Start a {p.name} session</PrimaryButton>
              {album && albumTracks.length > 0 && (
                <button type="button" className="r-linkbtn" onClick={() => onPlay(albumTracks[0], albumTracks)}>or just play {album.title}</button>
              )}
            </>
          )}
        </div>
      </section>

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

      <SectionTitle theme={theme}>Modes</SectionTitle>
      <ModePicker onOpen={(m) => onSessionStart(SESSION_PRESETS[m])} />

      <SectionTitle theme={theme}>Albums</SectionTitle>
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
    </div>
  );
}
