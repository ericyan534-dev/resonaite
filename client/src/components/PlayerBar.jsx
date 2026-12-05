/**
 * The main player, fixed at the bottom with the navigation above it.
 * Transport, position, volume, the modulation button (opens the CIM panel)
 * and the signal button (opens the signal sheet). Every control is a real
 * button or slider with a name.
 */
import { useEffect, useRef, useState } from 'react';
import { Pause, Play, Repeat, Repeat1, Shuffle, SkipBack, SkipForward, Volume2 } from 'lucide-react';
import { useEngine } from '../audio/EngineContext';
import { useSignal } from '../signal/SignalContext';
import { fmtDuration, trackMeta } from '../ui/primitives';
import { usePrefersReducedMotion } from '../ui/hooks';
import { SERIF } from '../ui/type';

const SHORT_SOURCE = { recorded: 'Recorded', simulated: 'Simulated', manual: 'Manual', headset: 'Headset', 'headset-sim': 'Simulated headset' };
const MODE_TITLES = { sequential: 'Play in order', loop: 'Repeat this track', shuffle: 'Shuffle' };

/** The real output waveform from the engine, not a decoration. */
function LevelTrace({ theme, playing }) {
  const ref = useRef(null);
  const engine = useEngine();
  const reduced = usePrefersReducedMotion();
  useEffect(() => {
    const c = ref.current;
    const g = c.getContext('2d');
    const buf = new Float32Array(2048);
    let raf = 0;
    let last = 0;
    const draw = (ts) => {
      raf = requestAnimationFrame(draw);
      if (ts - last < (reduced ? 500 : 50)) return;
      last = ts;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (c.width !== w * dpr) { c.width = w * dpr; c.height = h * dpr; }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const live = engine.live.current;
      if (live && playing) live.outAnalyser.getFloatTimeDomainData(buf); else buf.fill(0);
      g.strokeStyle = theme.colors.accent;
      g.globalAlpha = playing ? 0.9 : 0.35;
      g.lineWidth = 1.5;
      g.beginPath();
      for (let x = 0; x <= w; x++) {
        const v = buf[Math.floor((x / w) * (buf.length - 1))];
        const y = h / 2 - v * h * 0.9;
        if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [engine.live, playing, reduced, theme.colors.accent]);
  return <canvas ref={ref} className="r-level" aria-hidden="true" />;
}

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
    return () => { a.removeEventListener('timeupdate', t); a.removeEventListener('loadedmetadata', t); };
  }, [audioRef]);

  useEffect(() => {
    audioRef.current.volume = volume;
    localStorage.setItem('resonaite_volume', String(volume));
  }, [audioRef, volume]);

  const total = dur || currentTrack?.durationSeconds || 0;
  const ModeIcon = playMode === 'loop' ? Repeat1 : playMode === 'shuffle' ? Shuffle : Repeat;
  const modLabel = engine.active ? `${engine.preset.name} ${engine.preset.rateHz} Hz${engine.bypass ? ', bypassed' : ''}${engine.exaggerate ? ', ×4' : ''}` : 'Modulation off';

  return (
    <div className="r-player" role="region" aria-label="Player"
      style={{ background: `${theme.colors.bg1}e6`, borderColor: theme.colors.glassBorder }}>
      <div className="r-player-inner">
        <div className="r-player-track">
          <p className="r-player-title" style={{ fontFamily: SERIF }}>{currentTrack ? currentTrack.title : 'Nothing playing'}</p>
          <p className="r-player-meta" style={{ color: theme.colors.textDim }}>
            {currentTrack ? trackMeta(currentTrack) : 'Press play to start the library from the top.'}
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
          <LevelTrace theme={theme} playing={playing} />
          <label className="r-volume r-hide-sm">
            <Volume2 size={16} aria-hidden="true" color={theme.colors.textDim} />
            <span className="r-sr">Volume</span>
            <input type="range" min="0" max="1" step="0.01" value={volume} onChange={(e) => setVolume(Number(e.target.value))}
              style={{ accentColor: theme.colors.accent }} />
          </label>
          <button type="button" className="r-pill" onClick={onOpenMod} aria-expanded={modOpen} aria-haspopup="dialog"
            aria-label={`Modulation: ${modLabel}. Open the modulation panel`}
            style={{ borderColor: engine.active ? theme.colors.accent : theme.colors.glassBorder, color: engine.active ? theme.colors.accent : theme.colors.textDim }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M2 12 Q6 6 10 12 Q14 18 18 12 Q20 10 22 12" />
            </svg>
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
