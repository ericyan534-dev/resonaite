import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { useControl, useEngine } from '../audio/EngineContext';
import { PRESETS } from '../engine/presets';
import { useSignal } from '../signal/SignalContext';
import { usePrefersReducedMotion } from '../ui/hooks';
import { useStillScene } from './LivingScene';
import { PRINTS, plateURL } from './prints';
import { readAudio } from './signals';

const ROOM_EVENT = 'resonaite:landscape-room';

export function notifyLandscapeRoom() {
  window.dispatchEvent(new Event(ROOM_EVENT));
}

function playPlate(video, id) {
  if (!video.getAttribute('src')) video.src = `/landscapes/${id}-motion.mp4`;
  return video.play();
}

// One native decoder for the visible print. In particular, the mounted scene
// behind the gallery stops decoding while a different print is on the wall.
export function MovingPrint({ id, focal = PRINTS[id].focus, view = 'entry', playing = false, motionSlot }) {
  const print = PRINTS[id];
  const videoRef = useRef(null);
  const [still, toggleStill] = useStillScene();
  const reduced = usePrefersReducedMotion();
  const [visible, setVisible] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState(false);
  const engine = useEngine();
  const { applied } = useControl();
  const signal = useSignal();
  const audioSettings = useRef({});
  const control = PRESETS[engine.mode].control;
  const reading = signal.sourceId === 'manual' ? signal.manual[engine.mode] : signal.metrics?.[control.metric];
  const [low, high] = control.range;
  const wind = Number.isFinite(reading) ? Math.max(0, Math.min(1, (reading - low) / (high - low))) : 0.35;
  audioSettings.current = { bed: applied.bed, wind };
  const active = visible && !still && !reduced;

  useEffect(() => {
    const video = videoRef.current;
    let intersects = false;
    const update = () => setVisible(intersects && !document.hidden &&
      (view === 'gallery' || !document.querySelector('.r-print-room[open]')));
    const observer = new IntersectionObserver(([entry]) => {
      intersects = entry.isIntersecting;
      update();
    });
    observer.observe(video);
    window.addEventListener(ROOM_EVENT, update);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener(ROOM_EVENT, update);
    };
  }, [view]);

  useEffect(() => {
    const video = videoRef.current;
    if (!active) return;
    let current = true;
    playPlate(video, id).catch(error => {
      if (current && error.name !== 'AbortError') setBlocked(true);
    });
    return () => {
      current = false;
      video.pause();
    };
  }, [active, id]);

  // Ambient movement starts on arrival. The actual audio graph and selected
  // signal can gently accelerate its pace during a track or listening session.
  useEffect(() => {
    const video = videoRef.current;
    if (!active || !playing || !engine.sounding) return;
    const modulation = new Float32Array(4096);
    const levels = new Float32Array(1024);
    const update = () => {
      const { bed, wind } = audioSettings.current;
      const { swingDb, level } = readAudio(engine.live.current, bed, modulation, levels);
      const target = 1 + 0.17 * wind + 0.25 * Math.min(1, level + swingDb * 0.12);
      video.playbackRate += (target - video.playbackRate) * 0.3;
    };
    update();
    const timer = window.setInterval(update, 250);
    return () => {
      window.clearInterval(timer);
      video.playbackRate = 1;
    };
  }, [active, playing, engine.sounding, engine.live]);

  const changeMotion = () => {
    const video = videoRef.current;
    if (still || blocked || failed) {
      if (failed) {
        setFailed(false);
        video.load();
      }
      // Keep a user gesture available on devices which disallow muted autoplay.
      playPlate(video, id).catch(error => {
        if (error.name !== 'AbortError') setBlocked(true);
      });
      if (still) toggleStill();
    } else {
      video.pause();
      toggleStill();
    }
  };
  const start = still || blocked || failed;
  const label = failed ? 'Retry motion' : start ? 'Play motion' : 'Pause motion';
  const controlButton = (
      <button type="button" className="r-plate-motion" onClick={changeMotion}>
        {start ? <Play size={14} aria-hidden="true" /> : <Pause size={14} aria-hidden="true" />}
        {label}
      </button>
  );
  return <div className={`r-moving-print r-moving-${view}`} style={{ '--print-position': `${focal * 100}% 50%` }}>
    <img className="r-print-poster" width="1672" height="941" src={plateURL(id)}
      alt={view === 'stage' ? '' : print.alt} fetchPriority={view === 'entry' ? 'high' : 'auto'} />
    <video ref={videoRef} className="r-print-film" data-ready={hasFrame && !failed && !reduced ? true : undefined}
      muted loop playsInline preload="none" disablePictureInPicture aria-hidden="true"
      onPlaying={() => { setHasFrame(true); setBlocked(false); }}
      onError={() => { setFailed(true); setHasFrame(false); }} />
    {!reduced && (view === 'stage' ? motionSlot && createPortal(controlButton, motionSlot) : controlButton)}
  </div>;
}

export function ListeningPrint({ theme, playing, camera, motionSlot }) {
  const id = theme.id;
  const focal = Math.max(0, Math.min(1, PRINTS[id].focus + ((camera?.pan || 0) - 1) * .012));
  return <div className="r-listening-print" aria-hidden="true">
    <MovingPrint key={id} id={id} focal={focal} view="stage" motionSlot={motionSlot} playing={playing} />
    <span className="r-print-light" />
  </div>;
}
