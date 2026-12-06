/**
 * The CIM panel, opened from the player: the preset, Bypass and ×4, and the
 * live display of the modulation the engine applies and the pulse measured
 * in the sound. It replaces the old 200 px "CIM v0.5" popover with 7 px labels.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useEngine } from '../audio/EngineContext';
import { MODE_IDS, PRESETS } from '../engine/presets';
import { GainScope, PulseScope, Readouts, usePulseReadout } from './ModulationDisplay';
import { SourceLine } from './SignalSheet';
import { Chip } from '../ui/primitives';
import { useDialogFocus, useEscape } from '../ui/hooks';
import { SERIF } from '../ui/type';

export function EffectKeys({ theme }) {
  const engine = useEngine();
  return (
    <div className="r-keys" role="group" aria-label="Listening aids">
      <button type="button" className="r-key" aria-pressed={engine.bypass} onClick={() => engine.setBypass(!engine.bypass)}
        disabled={!engine.active} title="B" style={{ color: theme.colors.text }}>
        <span className="r-lamp" aria-hidden="true" />Bypass
      </button>
      <button type="button" className="r-key" aria-pressed={engine.exaggerate} onClick={() => engine.setExaggerate(!engine.exaggerate)}
        disabled={!engine.active} title="X" style={{ color: theme.colors.text }}>
        <span className="r-lamp" aria-hidden="true" />×4
      </button>
    </div>
  );
}

/** The two live scopes with their headers; used in this panel and on the session screen. */
export function LiveScopes({ theme, playing, height = 110 }) {
  const [gain, setGain] = useState(null);
  const [pulse, setPulse] = usePulseReadout();
  const engine = useEngine();
  return (
    <div className="r-scopes">
      <div>
        <p className="r-scope-head">
          <b>Band gain applied</b>
          <span style={{ color: theme.colors.textDim }}>
            {gain ? `${gain.lo.toFixed(1).replace('-', '−')} to ${gain.hi.toFixed(1)} dB at ${engine.preset.rateHz} Hz` : 'shows while music plays'}
          </span>
        </p>
        <GainScope height={height} playing={playing} onReadout={setGain} />
      </div>
      <div>
        <p className="r-scope-head">
          <b>Pulse measured in the sound</b>
          <span style={{ color: theme.colors.textDim }}>{pulse}</span>
        </p>
        <PulseScope height={height} onReadout={setPulse} />
      </div>
    </div>
  );
}

export function ModulationPanel({ theme, show, onClose, onOpenSignal, playing }) {
  const engine = useEngine();
  const ref = useRef(null);
  const close = useCallback(() => onClose(), [onClose]);
  // First, so it records what opened the sheet before focus moves into it.
  useDialogFocus(ref, show);
  useEscape(show, close);
  useEffect(() => { if (show) ref.current?.querySelector('button')?.focus(); }, [show]);
  if (!show) return null;

  return (
    <>
      <div className="r-backdrop r-backdrop-light" onClick={close} aria-hidden="true" />
      <section ref={ref} className="r-shore r-shore-mod" role="dialog" aria-modal="true" aria-labelledby="mod-title"
        style={{ color: theme.colors.text }}>
        <div className="r-shore-in">
          <div className="r-shore-controls">
            <header className="r-sheet-head">
              <h2 id="mod-title" className="r-h2" style={{ fontFamily: SERIF }}>Modulation</h2>
              <button type="button" className="r-icon-btn" onClick={close} aria-label="Close the modulation panel"><X size={18} /></button>
            </header>
            <p className="r-note">
              The engine adds the music&apos;s middle band back on top of it and swings its level at the preset rate.
              Bypass plays the original; ×4 makes the swing four times deeper so it is easy to hear.
            </p>
            <div className="r-chip-row" role="group" aria-label="Preset" style={{ marginTop: 14 }}>
              <Chip theme={theme} on={!engine.active} onClick={() => engine.setActive(false)}>Off</Chip>
              {MODE_IDS.map((id) => (
                <Chip key={id} theme={theme} on={engine.active && engine.mode === id}
                  onClick={() => { engine.setMode(id); engine.setActive(true); }}>
                  {PRESETS[id].name} {PRESETS[id].rateHz} Hz
                </Chip>
              ))}
            </div>
            <div className="r-modpanel-row">
              <EffectKeys theme={theme} />
              <button type="button" className="r-linkbtn" onClick={onOpenSignal}>Signal and control law</button>
            </div>
            <SourceLine theme={theme} />
            <Readouts theme={theme} />
          </div>
          <div className="r-shore-scopes">
            <LiveScopes theme={theme} playing={playing && engine.active} />
          </div>
        </div>
      </section>
    </>
  );
}
