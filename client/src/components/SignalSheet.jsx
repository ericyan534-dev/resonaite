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

const SOURCES = [
  { id: 'recorded', name: 'Recorded', note: 'A stored band-power recording, replayed once a second.' },
  { id: 'simulated', name: 'Simulated', note: 'The simulator, running live in this page.' },
  { id: 'manual', name: 'Manual', note: 'You set the input with the dial.' },
  { id: 'headset', name: 'Headset', note: 'A NeuroSky MindWave over Web Serial.' },
];

const fmtClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const DIRECTION = { deepening: 'deepening the pulse', holding: 'holding the preset', easing: 'easing the pulse' };

export function SourceLine({ theme, compact = false }) {
  const signal = useSignal();
  const poor = signal.quality !== 'good';
  let meta = '';
  if (signal.sourceId === 'recorded' && signal.length) meta = `replay ${fmtClock(signal.position)} of ${fmtClock(signal.length)}`;
  else if (signal.sourceId === 'simulated') meta = 'generated in your browser';
  else if (signal.sourceId === 'manual') meta = 'set by the dial';
  else if (signal.sourceId === 'headset') meta = signal.frames ? `${signal.frames} readings` : 'waiting for the first reading';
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

export function SignalSheet({ show, onClose, theme }) {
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
          {SOURCES.map((s) => {
            const disabled = s.id === 'headset' && !signal.headsetAvailable;
            const on = signal.sourceId === s.id;
            return (
              <button key={s.id} type="button" className="r-seg-btn" aria-pressed={on} disabled={disabled}
                onClick={() => signal.selectSource(s.id)}
                style={{ background: on ? theme.colors.accent : 'transparent', color: on ? theme.colors.bg1 : theme.colors.text, borderColor: theme.colors.glassBorder }}>
                {s.name}
              </button>
            );
          })}
        </fieldset>
        <p className="r-note">
          {SOURCES.find((s) => s.id === signal.sourceId)?.note}
          {!signal.headsetAvailable && ' The headset needs Web Serial, which Chrome and Edge offer on a computer.'}
        </p>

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
