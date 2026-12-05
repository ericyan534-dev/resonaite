/**
 * The signal sheet: which source drives the engine, what it is reading, and
 * the control law that turns the reading into depth. It replaces the old
 * BCI sheet, which only worked with a local bridge process.
 */
import { useCallback, useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useSignal } from '../signal/SignalContext';
import { useEngine, useControl } from '../audio/EngineContext';
import { BandBars, LawPlot } from './ModulationDisplay';
import { Dial } from './Dial';
import { useEscape } from '../ui/hooks';
import { contactWords } from './HeadsetFlow';
import { Meadow } from './Meadow';
import { PrimaryButton } from '../ui/primitives';

const SOURCES = [
  { id: 'recorded', name: 'Sample recording', note: 'Twelve minutes of brain-signal readings, made by the simulation and replayed once a second.' },
  { id: 'simulated', name: 'Simulation', note: 'Readings made up live in this page, drifting slowly as a real signal does.' },
  { id: 'manual', name: 'Dial', note: 'You set the reading yourself with the dial.' },
];
const NOTES = {
  ...Object.fromEntries(SOURCES.map((s) => [s.id, s.note])),
  headset: 'A NeuroSky MindWave, connected in this browser.',
  'headset-sim': 'A stand-in port sending the packets a MindWave sends, built from the simulator.',
};

const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const DIRECTION = { deepening: 'deepening the pulse', holding: 'holding the preset', easing: 'easing the pulse' };

export function SourceLine({ theme, compact = false }) {
  const signal = useSignal();
  const poor = signal.quality !== 'good';
  let meta = '';
  if (signal.sourceId === 'recorded' && signal.length) meta = `replay ${fmtClock(signal.position)} of ${fmtClock(signal.length)}`;
  else if (signal.sourceId === 'simulated') meta = 'generated in your browser';
  else if (signal.sourceId === 'manual') meta = 'set by the dial';
  else if (signal.sourceId.startsWith('headset')) meta = signal.headset ? contactWords(signal.headset.poorSignal).toLowerCase() : 'opening the port';
  return (
    <p className="r-source" aria-live="polite" style={{ color: theme.colors.textDim }}>
      <span className="r-led" data-state={poor ? 'poor' : 'on'} aria-hidden="true" />
      <span className="r-source-k">Signal</span>
      <strong style={{ color: theme.colors.text }}>{signal.label}</strong>
      {!compact && meta && <span>{meta}</span>}
      {poor && <span style={{ color: '#ffb199' }}>poor contact, holding the last setting</span>}
    </p>
  );
}

export function SignalSheet({ show, onClose, theme, onConnectHeadset }) {
  const signal = useSignal();
  const engine = useEngine();
  const { controller, direction } = useControl();
  const sheetRef = useRef(null);
  const close = useCallback(() => onClose(), [onClose]);
  useEscape(show, close);

  useEffect(() => {
    if (show) sheetRef.current?.querySelector('button, [role="slider"]')?.focus();
  }, [show]);

  if (!show) return null;
  const spec = engine.preset.control;
  const value = signal.metricFor(engine.mode);

  return (
    <>
      <div className="r-backdrop" onClick={close} aria-hidden="true" />
      <section ref={sheetRef} className="r-sheet" role="dialog" aria-modal="true" aria-labelledby="sig-title"
        style={{ background: theme.colors.bg2, borderColor: theme.colors.glassBorder, color: theme.colors.text }}>
        <header className="r-sheet-head">
          <h2 id="sig-title" className="r-h2">Signal</h2>
          <button type="button" className="r-icon-btn" onClick={close} aria-label="Close the signal sheet">
            <X size={18} />
          </button>
        </header>

        <SourceLine theme={theme} />
        {signal.status && <p className="r-note" role="status">{signal.status}</p>}

        <fieldset className="r-seg" aria-label="Signal source">
          {SOURCES.map((src) => {
            const on = signal.sourceId === src.id;
            return (
              <button key={src.id} type="button" className="r-seg-btn" aria-pressed={on}
                onClick={() => signal.selectSource(src.id)}
                style={{ background: on ? theme.colors.accent : 'transparent', color: on ? theme.colors.bg1 : theme.colors.text, borderColor: theme.colors.glassBorder }}>
                {src.name}
              </button>
            );
          })}
        </fieldset>
        <p className="r-note">{NOTES[signal.sourceId]}</p>
        <div className="r-headset-row">
          <PrimaryButton theme={theme} onClick={onConnectHeadset}>
            {signal.sourceId.startsWith('headset') ? 'Headset connection' : 'Connect a headset'}
          </PrimaryButton>
          <span className="r-note" style={{ margin: 0 }}>
            {signal.headsetAvailable ? 'A NeuroSky MindWave can connect in this browser.' : 'This browser cannot connect a headset; Chrome and Edge on a computer can. A simulated headset works anywhere.'}
          </span>
        </div>

        <label className="r-switch-row">
          <span>
            <span className="r-switch-label">Let the signal set the depth</span>
            <span className="r-note">When this is off, the preset plays at its fixed depth.</span>
          </span>
          <button type="button" role="switch" aria-checked={engine.adaptive} className="r-switch"
            onClick={() => engine.setAdaptive(!engine.adaptive)}
            style={{ background: engine.adaptive ? theme.colors.accent : theme.colors.glassBorder }}>
            <span className="r-switch-knob" />
          </button>
        </label>

        <Meadow theme={theme} />

        <div className="r-sheet-grid">
          <div>
            <h3 className="r-h3">{signal.sourceId === 'manual' ? 'Input' : 'Band power'}</h3>
            {signal.sourceId === 'manual' ? (
              <Dial theme={theme} mode={engine.mode} />
            ) : (
              <>
                <BandBars shares={signal.shares} height={128} />
                <p className="r-note">
                  {value === null
                    ? 'Waiting for the first reading.'
                    : `${spec.metricLabel} ${value.toFixed(2)} (${spec.metricFormula}, 5 s average). Each bar is one band's share of the total.`}
                </p>
              </>
            )}
          </div>
          <div>
            <h3 className="r-h3">Control law, {engine.preset.name} {engine.preset.rateHz} Hz</h3>
            <LawPlot height={128} hold={signal.quality !== 'good'} />
            <p className="r-note">{spec.summary}</p>
            <p className="r-note" style={{ color: theme.colors.text }}>
              {engine.adaptive
                ? `Now ${DIRECTION[direction]}: depth ×${controller.depthMul.toFixed(2)}.`
                : 'The preset holds at its fixed depth, ×1.00.'}
            </p>
          </div>
        </div>
      </section>
    </>
  );
}
