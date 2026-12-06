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
import { useDialogFocus, useEscape } from '../ui/hooks';
import { SERIF } from '../ui/type';
import { contactWords } from './HeadsetFlow';
import { Meadow } from './Meadow';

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

export function SourceLine({ theme, compact = false, named = true }) {
  const signal = useSignal();
  const poor = signal.quality !== 'good';
  let meta = '';
  // Stand-in signals rest with the music, and say so.
  if (signal.sourceId === 'recorded' && signal.length) meta = `${signal.resting ? 'paused with the music at' : 'replay'} ${fmtClock(signal.position)} of ${fmtClock(signal.length)}`;
  else if (signal.sourceId === 'simulated') meta = signal.resting ? 'paused with the music' : 'generated in your browser';
  else if (signal.sourceId === 'manual') meta = 'set by the dial';
  else if (signal.sourceId.startsWith('headset')) meta = signal.quality === 'none' ? '' : signal.headset ? contactWords(signal.headset.poorSignal).toLowerCase() : 'opening the port';
  return (
    <p className="r-source" aria-live="polite" style={{ color: theme.colors.textDim }}>
      <span className="r-led" data-state={poor ? 'poor' : signal.resting && !signal.sourceId.startsWith('headset') ? 'paused' : 'on'} aria-hidden="true" />
      {named && <span className="r-source-k">Signal</span>}
      <strong style={{ color: theme.colors.text }}>{signal.label}</strong>
      {!compact && meta && <span>{meta}</span>}
      {poor && <span style={{ color: '#ffb199' }}>{signal.quality === 'none' ? 'no contact: the depth holds, then eases back to the preset' : 'poor contact, holding the last setting'}</span>}
    </p>
  );
}

export function SignalSheet({ show, onClose, theme, onConnectHeadset }) {
  const signal = useSignal();
  const engine = useEngine();
  const { controller, direction, spec: lawSpec, baseline, calibration } = useControl();
  const sheetRef = useRef(null);
  const close = useCallback(() => onClose(), [onClose]);
  useEscape(show, close);

  // First, so it records what opened the sheet before focus moves into it.
  useDialogFocus(sheetRef, show);
  useEffect(() => {
    if (show) sheetRef.current?.querySelector('button, [role="slider"]')?.focus();
  }, [show]);

  if (!show) return null;
  const spec = lawSpec;
  const value = signal.metricFor(engine.mode);

  return (
    <>
      <div className="r-backdrop r-backdrop-light" onClick={close} aria-hidden="true" />
      <section ref={sheetRef} className="r-shore r-shore-signal" role="dialog" aria-modal="true" aria-labelledby="sig-title"
        style={{ color: theme.colors.text }}>
        <div className="r-shore-in">
          <div className="r-shore-controls">
            <header className="r-sheet-head">
              <h2 id="sig-title" className="r-h2" style={{ fontFamily: SERIF }}>Signal</h2>
              <button type="button" className="r-icon-btn" onClick={close} aria-label="Close the signal sheet">
                <X size={18} />
              </button>
            </header>
            <SourceLine theme={theme} named={false} />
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
              <button type="button" className="r-linkbtn" onClick={onConnectHeadset}>
                {signal.sourceId.startsWith('headset') ? 'Headset connection' : 'Connect a headset'}
              </button>
              <span className="r-note" style={{ margin: 0 }}>
                {signal.headsetAvailable ? 'A NeuroSky MindWave can connect in this browser.' : 'This browser cannot reach a headset; Chrome and Edge on a computer can. A simulated headset works anywhere.'}
              </span>
            </div>

            <div className="r-setrow">
              <span>
                <span className="r-switch-label">Let the signal set the depth</span>
                <span className="r-note">When this is off, the preset plays at its fixed depth.</span>
              </span>
              <button type="button" role="switch" aria-checked={engine.adaptive} aria-label="Let the signal set the depth" className="r-switch"
                onClick={() => engine.setAdaptive(!engine.adaptive)}
                style={{ background: engine.adaptive ? theme.colors.accent : theme.colors.glassBorder }}>
                <span className="r-switch-knob" />
              </button>
            </div>
          </div>

          <div className="r-shore-scopes">
            <Meadow theme={theme} />
            <div className="r-sheet-grid">
              <div>
                <h3 className="r-h3">{signal.sourceId === 'manual' ? 'Input' : 'Band power'}</h3>
                {signal.sourceId === 'manual' ? (
                  <Dial theme={theme} mode={engine.mode} />
                ) : (
                  <>
                    <BandBars shares={signal.shares} height={132} />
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
                <LawPlot height={132} hold={signal.quality !== 'good' || Boolean(calibration)} />
                <p className="r-note">
                  {calibration
                    ? `Learning your baseline: ${calibration.of - calibration.seconds} s to go. The preset holds meanwhile.`
                    : baseline
                      ? `Centred on your baseline: your ${spec.metricLabel.toLowerCase()} usually sits near ${baseline.median.toFixed(2)} (from ${baseline.samples} readings). Below ${spec.anchors[0].x.toFixed(2)} the pulse deepens; above ${spec.anchors[spec.anchors.length - 1].x.toFixed(2)} it eases.`
                      : spec.summary}
                </p>
                <p className="r-note" style={{ color: theme.colors.text }}>
                  {engine.adaptive
                    ? `Now ${DIRECTION[direction]}: depth ×${controller.depthMul.toFixed(2)}.`
                    : 'The preset holds at its fixed depth, ×1.00.'}
                </p>
                {signal.sourceId !== 'manual' && engine.adaptive && (
                  <p className="r-law-actions">
                    {!calibration && <button type="button" className="r-linkbtn" onClick={() => engine.startCalibration()} disabled={!engine.sounding}
                      title={engine.sounding ? undefined : 'Play some music first: the baseline is learned while you listen.'}>
                      {baseline ? 'Learn my baseline again' : 'Learn my baseline (one minute)'}
                    </button>}
                    {baseline && !calibration && <button type="button" className="r-linkbtn" onClick={() => engine.clearBaseline()}>Use the preset instead</button>}
                    {!engine.sounding && !calibration && <span className="r-note">The baseline is learned while music plays.</span>}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
