/**
 * The main player, fixed at the bottom with the navigation above it.
 * Transport, position, volume, the modulation button (opens the CIM panel)
 * and the signal button (opens the signal sheet). Every control is a real
 * button or slider with a name.
 */
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, ListEnd, Pause, Play, Repeat1, Shuffle, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { TideLine } from './TideLine';
import { useEngine } from '../audio/EngineContext';
import { useSignal } from '../signal/SignalContext';
import { fmtDuration, trackMeta } from '../ui/primitives';
import { SERIF } from '../ui/type';

const SHORT_SOURCE = { recorded: 'Sample recording', simulated: 'Simulation', manual: 'Dial', headset: 'Headset', 'headset-sim': 'Simulated headset' };
const MODE_TITLES = { sequential: 'Play in order', loop: 'Repeat this track', shuffle: 'Shuffle' };

/** The real output waveform from the engine, not a decoration. */
export function PlayerBar({
  theme, audioRef, playing, currentTrack, onToggle, onPrev, onNext,
  playMode, onPlayMode, speed, onSpeed, onOpenMod, onOpenSignal, modOpen,
}) {
  const engine = useEngine();
  const signal = useSignal();
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('resonaite_volume') ?? 0.8));

  useEffect(() => {
    const a = audioRef.current;
    const t = () => { setPos(a.currentTime); setDur(Number.isFinite(a.duration) ? a.duration : 0); };
    a.addEventListener('timeupdate', t);
    a.addEventListener('loadedmetadata', t);
    a.addEventListener('emptied', t);
    return () => { a.removeEventListener('timeupdate', t); a.removeEventListener('loadedmetadata', t); a.removeEventListener('emptied', t); };
  }, [audioRef]);

  useEffect(() => {
    audioRef.current.volume = volume;
    localStorage.setItem('resonaite_volume', String(volume));
  }, [audioRef, volume]);

  const [expanded, setExpanded] = useState(false);
  const total = dur || currentTrack?.durationSeconds || 0;
  // In order plays the list once and stops; Repeat one and Shuffle carry on.
  const ModeIcon = playMode === 'loop' ? Repeat1 : playMode === 'shuffle' ? Shuffle : ListEnd;
  const modLabel = engine.active ? `${engine.preset.name} ${engine.preset.rateHz} Hz${engine.bypass ? ', bypassed' : ''}${engine.exaggerate ? ', ×4' : ''}` : 'Modulation off';

  return (
    <div className="r-player" role="region" aria-label="Player" data-expanded={expanded ? 'true' : undefined}
      style={{ background: theme.colors.bg1, borderColor: theme.colors.glassBorder }}>
      <div className="r-player-inner">
        <div className="r-player-track">
          <p className="r-player-title" style={{ fontFamily: SERIF }}>
            {currentTrack ? currentTrack.title : 'Nothing playing'}
            <button type="button" className="r-player-more" aria-expanded={expanded} aria-label={expanded ? 'Hide sound controls' : 'Show sound controls'}
              onClick={() => setExpanded((e) => !e)}><span>Sound</span>{expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</button>
          </p>
          <p className="r-player-meta" style={{ color: theme.colors.textDim }}>
            {currentTrack ? trackMeta(currentTrack) : 'Press play to start listening.'}
          </p>
        </div>

        <div className="r-player-center">
          <div className="r-transport">
            <button type="button" className="r-icon-btn r-hide-sm" onClick={onPlayMode} aria-label={MODE_TITLES[playMode]} title={MODE_TITLES[playMode]}
              aria-pressed={playMode !== 'sequential'} style={{ color: playMode === 'sequential' ? theme.colors.textDim : theme.colors.accent }}>
              <ModeIcon size={18} />
            </button>
            <button type="button" className="r-icon-btn" onClick={onPrev} aria-label="Previous track"><SkipBack size={20} /></button>
            <button type="button" className="r-play" onClick={onToggle} aria-label={playing ? 'Pause' : 'Play'}
              style={{ background: theme.colors.accent, color: theme.colors.bg1 }}>
              {playing ? <Pause size={20} /> : <Play size={20} style={{ marginLeft: 2 }} />}
            </button>
            <button type="button" className="r-icon-btn" onClick={onNext} aria-label="Next track"><SkipForward size={20} /></button>
            <button type="button" className="r-speed r-hide-sm" onClick={onSpeed} aria-label={`Playback speed ${speed} times. Change speed`}
              style={{ color: speed === 1 ? theme.colors.textDim : theme.colors.accent }}>
              {speed}×
            </button>
          </div>
          <div className="r-seek">
            <span style={{ color: theme.colors.textDim }}>{fmtDuration(pos) || '0:00'}</span>
            <input type="range" min="0" max={Math.max(1, Math.round(total))} step="1" value={Math.min(Math.round(pos), Math.round(total))}
              aria-label="Position in the track" disabled={!currentTrack}
              onChange={(e) => { if (audioRef.current.src) audioRef.current.currentTime = Number(e.target.value); }}
              style={{ '--fill': `${total ? (pos / total) * 100 : 0}%`, accentColor: theme.colors.accent }} />
            <span style={{ color: theme.colors.textDim }}>{fmtDuration(total) || '0:00'}</span>
          </div>
        </div>

        <div className="r-player-right">
          <TideLine theme={theme} playing={playing} className="r-level" />
          <label className="r-volume r-hide-sm">
            <Volume2 size={16} aria-hidden="true" color={theme.colors.textDim} />
            <span className="r-sr">Volume</span>
            <input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => setVolume(Number(e.target.value))}
              style={{ accentColor: theme.colors.accent }} />
          </label>
          <button type="button" className="r-pill" onClick={onOpenMod} aria-expanded={modOpen} aria-haspopup="dialog"
            aria-label={`Modulation: ${modLabel}. Open the modulation panel`}
            style={{ borderColor: engine.active ? theme.colors.accent : theme.colors.glassBorder, color: engine.active ? theme.colors.accent : theme.colors.textDim }}>
            <TideLine theme={theme} playing={playing} className="r-tide-icon" />
            <span>{engine.active ? `${engine.preset.name} ${engine.preset.rateHz} Hz` : 'Off'}</span>
          </button>
          <button type="button" className="r-pill" onClick={onOpenSignal} aria-haspopup="dialog"
            aria-label={`Signal: ${signal.label}. Open the signal sheet`}
            style={{ borderColor: theme.colors.glassBorder, color: theme.colors.text }}>
            <span className="r-led" data-state={signal.quality === 'good' ? 'on' : 'poor'} aria-hidden="true" />
            <span>{SHORT_SOURCE[signal.sourceId]}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
