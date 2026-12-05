/**
 * Home: one thing to do now (continue what was playing, or start the session
 * this hour suggests), the record of past sessions, the three modes, the
 * albums and anything this account made.
 */
import { ArrowRight, Play } from 'lucide-react';
import { useData } from '../data/DataContext';
import { PRESETS } from '../engine/presets';
import { GhostButton, Panel, PrimaryButton, SectionTitle, TrackList, fmtDuration } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { LivingScene, hourNow } from '../scene/LivingScene';
import { coverBackground } from '../scene/stills';
import { ModePicker } from '../components/ModePicker';
import { SessionRecord } from '../components/SessionRecord';

export const SESSION_PRESETS = {
  focus: { sessionLen: 25, breakLen: 5, rounds: 4, mode: 'focus' },
  relax: { sessionLen: 30, breakLen: 10, rounds: 2, mode: 'relax' },
  sleep: { sessionLen: 45, breakLen: 15, rounds: 1, mode: 'sleep' },
};

/** The mode this hour suggests: Focus by day, Relax in the evening, Sleep at night. */
export function suggestedMode(hour) {
  return hour >= 21 || hour < 5 ? 'sleep' : hour >= 17 ? 'relax' : 'focus';
}

const planLine = (cfg) => `${cfg.rounds > 1 ? `${cfg.rounds} × ` : ''}${cfg.sessionLen} min${cfg.rounds > 1 ? ` with ${cfg.breakLen}-min breaks` : ''}`;

export function Home({ theme, user, resume, currentId, playing, onPlay, onResume, onAlbumOpen, onSessionStart, onOpenSessions, onOpenLibrary }) {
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
  const library = data.tracks.filter((t) => t.source === 'library');
  const hasRecord = (data.stats?.recentSessions || []).length > 0;
  const resumable = resume && resume.track && !playing;

  return (
    <div className="r-main">
      <LivingScene theme={theme} variant="hero" playing={playing} label="home scene">
        <div className="r-hero-text">
          <p className="r-eyebrow r-on-scene">{resumable ? 'Where you left off' : `Suggested for this hour · ${p.name}`}</p>
          <h1 className="r-h1 r-hero-h1" style={{ fontFamily: SERIF }}>{greet}{name}.</h1>
          {resumable ? (
            <>
              <p className="r-lede r-on-scene">
                {resume.track.title}, {resume.track.artist}, from {fmtDuration(resume.t) || '0:00'}.
              </p>
              <div className="r-hero-actions">
                <PrimaryButton theme={theme} onClick={onResume}><Play size={18} aria-hidden="true" /> Continue listening</PrimaryButton>
                <GhostButton theme={theme} className="r-on-scene-btn" onClick={() => onSessionStart(cfg)}>Start a {p.name} session</GhostButton>
              </div>
            </>
          ) : (
            <>
              <p className="r-lede r-on-scene">{p.name} at {p.rateHz} Hz, {planLine(cfg)}. The water in the scene moves with the pulse once it plays.</p>
              <div className="r-hero-actions">
                <PrimaryButton theme={theme} onClick={() => onSessionStart(cfg)}><Play size={18} aria-hidden="true" /> Start a {p.name} session</PrimaryButton>
                {album && albumTracks.length > 0 && (
                  <GhostButton theme={theme} className="r-on-scene-btn" onClick={() => onPlay(albumTracks[0], albumTracks)}>Just play {album.title}</GhostButton>
                )}
              </div>
            </>
          )}
        </div>
      </LivingScene>

      {hasRecord && (
        <>
          <SectionTitle theme={theme} note={<button type="button" className="r-linkbtn r-inline-link" onClick={onOpenSessions}>All sessions <ArrowRight size={14} aria-hidden="true" /></button>}>Your record</SectionTitle>
          <SessionRecord theme={theme} limit={4} size={104} />
        </>
      )}

      <SectionTitle theme={theme}>Sessions</SectionTitle>
      <ModePicker theme={theme} value={pick} onOpen={(m) => onSessionStart(SESSION_PRESETS[m])} />

      <SectionTitle theme={theme} note={`${data.albums.length} albums · ${library.length} pieces`}>Albums</SectionTitle>
      <div className="r-tiles">
        {data.albums.length === 0 && [0, 1, 2].map((i) => <div key={i} className="r-tile r-tile-ghost" aria-hidden="true" />)}
        {data.albums.map((a) => {
          const secs = data.tracks.filter((t) => t.albumId === a.id).reduce((s, t) => s + (t.durationSeconds || 0), 0);
          return (
            <button key={a.id} type="button" className="r-tile" onClick={() => onAlbumOpen(a)}>
              <span className="r-tile-art" style={{ background: coverBackground(theme, a.moodCategory, `linear-gradient(135deg, ${a.coverGradient1}, ${a.coverGradient2})`) }}>
                <span className="r-tile-tag">{a.moodCategory}</span>
              </span>
              <span className="r-tile-body">
                <span className="r-tile-title" style={{ fontFamily: SERIF }}>{a.title}</span>
                <span className="r-tile-meta">{a.trackCount} pieces · {Math.round(secs / 60)} min</span>
              </span>
            </button>
          );
        })}
      </div>

      {mine.length > 0 && (
        <>
          <SectionTitle theme={theme} note={`${mine.length}`}>Made by you</SectionTitle>
          <Panel theme={theme} style={{ padding: '4px 12px' }}>
            <TrackList theme={theme} tracks={mine} currentId={currentId} playing={playing} onPlay={onPlay} />
          </Panel>
        </>
      )}

      <button type="button" className="r-more" onClick={onOpenLibrary}>
        <span>Every piece, your likes and playlists are in your library</span>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
    </div>
  );
}
