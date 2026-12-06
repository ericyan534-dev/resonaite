import { useEffect, useRef } from 'react';
import { useEngine, useControl } from '../audio/EngineContext';
import { usePrefersReducedMotion } from '../ui/hooks';
import { subscribe } from '../ui/frameBus';
import { sceneDrive } from './drive';
import { useStillScene } from './LivingScene';
import { PRESETS } from '../engine/presets';
import { useSignal } from '../signal/SignalContext';
import { readAudio } from './signals';
import { PRINTS, plateURL } from './prints';
import { mountPrintShader } from './printShader';

export function ListeningPrint({ theme, playing, camera }) {
  const engine = useEngine();
  const { applied } = useControl();
  const signal = useSignal();
  const [still] = useStillScene();
  const reduced = usePrefersReducedMotion();
  const imgRef = useRef(null);
  const layer = useRef(null);
  const id = theme.id;
  const drive = sceneDrive({ playing, sounding: engine.sounding, active: engine.active,
    bypass: engine.bypass || engine.resting, rateHz: engine.preset.rateHz });
  const animate = drive.listen && !still && !reduced;
  const focal = Math.max(0, Math.min(1, PRINTS[id].focus + ((camera?.pan || 0) - 1) * .012));
  const frameSettings = useRef({});
  const control = PRESETS[engine.mode].control;
  const [low, high] = control.range;
  const reading = signal.sourceId === 'manual' ? signal.manual[engine.mode] : signal.metrics?.[control.metric];
  const wind = Number.isFinite(reading) ? Math.max(0, Math.min(1, (reading - low) / (high - low))) : 0.35;
  frameSettings.current = { focal, bed: applied.bed, hz: drive.pulseHz, wind };
  useEffect(() => {
    if (!animate) return;
    const img = imgRef.current;
    const canvas = document.createElement('canvas');
    let closed = false;
    let bus;
    let painter;
    function wake() { if (!document.hidden) bus?.wake(); }
    async function start() {
      try { await img.decode(); } catch { return; }
      if (closed) return;
      painter = mountPrintShader(canvas, img);
      if (!painter) return;
      layer.current.appendChild(canvas);
      const buf = new Float32Array(4096), level = new Float32Array(1024);
      let time = 0, last = 0, energy = 0;
      const place = Object.keys(PRINTS).indexOf(id);
      bus = subscribe((now) => {
        if (document.hidden) {
          last = 0;
          return false;
        }
        if (now - last < 48) return true;
        const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
        last = now;
        const frame = frameSettings.current;
        time += dt * (0.7 + frame.wind * 0.8);
        const audio = readAudio(engine.live.current, frame.bed, buf, level);
        const target = Math.min(1, audio.level + audio.swingDb * 0.12);
        energy += (target - energy) * (1 - Math.exp(-dt * 2));
        const scale = Math.min(devicePixelRatio, 1.5, 1920 / Math.max(1, canvas.clientWidth));
        painter.draw({
          width: Math.max(1, Math.round(canvas.clientWidth * scale)),
          height: Math.max(1, Math.round(canvas.clientHeight * scale)),
          focal: frame.focal,
          place, time, energy,
          beat: Math.sin(time * frame.hz * 2 * Math.PI),
        });
        return true;
      });
      wake();
    }
    const lost = () => { canvas.hidden = true; bus?.stop(); };
    canvas.addEventListener('webglcontextlost',lost);
    document.addEventListener('visibilitychange',wake);
    void start();
    return () => {
      closed = true;
      bus?.stop();
      document.removeEventListener('visibilitychange',wake);
      canvas.removeEventListener('webglcontextlost',lost);
      painter?.dispose();
      canvas.remove();
    };
  }, [animate, id, engine.live]);
  return <div className="r-listening-print" ref={layer} aria-hidden="true">
    <img key={id} ref={imgRef} src={plateURL(id)} style={{objectPosition:`${focal*100}% 50%`}} alt="" />
    <span className="r-print-light" />
  </div>;
}
