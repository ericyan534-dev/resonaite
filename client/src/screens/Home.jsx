/**
 * Home: a session suggestion, the three modes, the albums, the pieces this
 * account made, and the whole library as a list.
 */
import { Play } from 'lucide-react';
import { useData } from '../data/DataContext';
import { MoodIcon } from '../theme/MoodIcon';
import { PRESETS } from '../engine/presets';
import { Panel, PrimaryButton, SectionTitle, TrackList } from '../ui/primitives';
import { SERIF } from '../ui/type';

export const SESSION_PRESETS = {
  focus: { sessionLen: 25, breakLen: 5, rounds: 4, mode: 'focus' },
  relax: { sessionLen: 30, breakLen: 10, rounds: 2, mode: 'relax' },
  sleep: { sessionLen: 45, breakLen: 15, rounds: 1, mode: 'sleep' },
};

const MOOD_TO_MODE = { energized: 'focus', focused: 'focus', calm: 'relax', stressed: 'relax', neutral: 'focus' };
const MOOD_LINE = {
  energized: 'You said you feel energized, so a focus session is suggested.',
  focused: 'You said you feel focused, so a focus session is suggested.',
  calm: 'You said you feel calm, so a relax session is suggested.',
  tired: 'You said you feel tired, so a slower session is suggested.',
  stressed: 'You said you feel stressed, so a relax session is suggested.',
  neutral: 'A focus session is suggested; pick another below.',
};

function suggestedMode(mood, hour) {
  if (mood === 'tired') return hour >= 20 || hour < 5 ? 'sleep' : 'relax';
  if (mood && MOOD_TO_MODE[mood]) return MOOD_TO_MODE[mood];
  return hour >= 21 || hour < 5 ? 'sleep' : hour >= 17 ? 'relax' : 'focus';
}

const MODE_ICON = { focus: 'focused', relax: 'calm', sleep: 'tired' };
const MODE_TEXT = {
  focus: 'Steady pieces with an 18 Hz pulse, in 25-minute rounds with short breaks.',
  relax: 'Slower pieces with a 10 Hz pulse, in two 30-minute rounds.',
  sleep: 'The quietest pieces with a 2 Hz pulse, in one 45-minute round.',
};

export function Home({ theme, user, mood, currentId, playing, onPlay, onAlbumOpen, onSessionStart, onCategory }) {
  const data = useData();
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Still up' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const name = user && !user.isGuest && user.displayName ? `, ${user.displayName}` : '';
  const pick = suggestedMode(mood, hour);
  const cfg = SESSION_PRESETS[pick];
  const p = PRESETS[pick];
  const library = data.tracks.filter((t) => t.source === 'library');
  const mine = data.tracks.filter((t) => t.source === 'generated');

  return (
    <div className="r-main">
      <header className="r-page-title">
        <h1 className="r-h1" style={{ fontFamily: SERIF }}>{greet}{name}.</h1>
        <p className="r-lede" style={{ color: theme.colors.textDim }}>{mood ? MOOD_LINE[mood] : 'Pick a session, an album or a single track.'}</p>
      </header>

      <Panel theme={theme} className="r-hero" style={{ background: `linear-gradient(135deg, ${theme.colors.bg3}, ${theme.colors.bg4})` }}>
        <div className="r-hero-text">
          <p className="r-eyebrow" style={{ color: theme.colors.accent }}>Suggested session</p>
          <h2 className="r-hero-title" style={{ fontFamily: SERIF }}>{p.name}, {cfg.sessionLen} minutes{cfg.rounds > 1 ? ` × ${cfg.rounds}` : ''}</h2>
          <p style={{ color: theme.colors.text }}>{MODE_TEXT[pick]}</p>
        </div>
        <PrimaryButton theme={theme} onClick={() => onSessionStart(cfg)}>
          <Play size={18} aria-hidden="true" /> Set up this session
        </PrimaryButton>
      </Panel>

      <SectionTitle theme={theme}>Sessions</SectionTitle>
      <div className="r-modes">
        {['focus', 'relax', 'sleep'].map((m) => (
          <button key={m} type="button" className="r-mode" onClick={() => onSessionStart(SESSION_PRESETS[m])}
            style={{ borderColor: theme.colors.glassBorder, background: theme.colors.glass }}>
            <MoodIcon themeId={theme.id} mood={MODE_ICON[m]} color={theme.colors.accent} size={30} />
            <span className="r-mode-text">
              <span className="r-mode-name" style={{ fontFamily: SERIF }}>{PRESETS[m].name} <span style={{ color: theme.colors.textDim }}>{PRESETS[m].rateHz} Hz</span></span>
              <span style={{ color: theme.colors.textDim }}>{MODE_TEXT[m]}</span>
            </span>
          </button>
        ))}
      </div>

      <SectionTitle theme={theme} note={`${data.albums.length} albums, ${library.length} pieces`}>Albums</SectionTitle>
      <div className="r-tiles">
        {data.albums.map((a) => {
          const secs = data.tracks.filter((t) => t.albumId === a.id).reduce((s, t) => s + (t.durationSeconds || 0), 0);
          return (
            <button key={a.id} type="button" className="r-tile" onClick={() => onAlbumOpen(a)}
              style={{ borderColor: theme.colors.glassBorder, borderRadius: theme.cardRadius }}>
              <span className="r-tile-art" style={{ background: `linear-gradient(135deg, ${a.coverGradient1}, ${a.coverGradient2})` }}>
                <span className="r-eyebrow" style={{ color: '#e8f5e9', margin: 0 }}>{a.moodCategory}</span>
                <MoodIcon themeId={theme.id} mood={MODE_ICON[a.moodCategory.toLowerCase()]} color="rgba(232,245,233,0.85)" size={34} />
              </span>
              <span className="r-tile-body" style={{ background: theme.colors.glass }}>
                <span style={{ fontFamily: SERIF, fontSize: 19 }}>{a.title}</span>
                <span style={{ color: theme.colors.textDim, fontSize: 13 }}>{a.trackCount} pieces · {Math.round(secs / 60)} min</span>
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

      <SectionTitle theme={theme} note={`${library.length} pieces, ${Math.round(library.reduce((s, t) => s + (t.durationSeconds || 0), 0) / 60)} min`}>All music</SectionTitle>
      <Panel theme={theme} style={{ padding: '4px 12px' }}>
        <TrackList theme={theme} tracks={library} currentId={currentId} playing={playing} onPlay={onPlay} showMood
          empty={data.error || 'Loading the library…'} />
      </Panel>

      <SectionTitle theme={theme}>Browse by mode</SectionTitle>
      <div className="r-chip-row">
        {['focus', 'relax', 'sleep'].map((m) => (
          <button key={m} type="button" className="r-chip" onClick={() => onCategory(m)}
            style={{ borderColor: theme.colors.glassBorder, background: 'rgba(255,255,255,0.04)', color: theme.colors.text }}>
            {PRESETS[m].name}
          </button>
        ))}
      </div>
    </div>
  );
}
