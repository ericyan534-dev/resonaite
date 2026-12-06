/**
 * Connecting a NeuroSky MindWave: pair it in the system, choose its port in
 * the browser, put it on and wait for contact. Each step says what to do and
 * what the app sees; the simulated headset runs the same steps on a stand-in
 * port, labelled as such.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useSignal } from '../signal/SignalContext';
import { useDialogFocus, useEscape } from '../ui/hooks';
import { HOLD_SECONDS } from '../control/law';
import { GhostButton, PrimaryButton } from '../ui/primitives';
import { SERIF } from '../ui/type';
import { Meadow } from './Meadow';

const STEPS = ['Pair', 'Choose the port', 'Put it on', 'Connected'];

/** Contact in plain words, from NeuroSky's poor-signal value. */
export function contactWords(poor) {
  if (poor === null || poor === undefined) return 'No reading yet';
  if (poor >= 200) return 'Not touching the skin';
  if (poor > 50) return 'Settling';
  if (poor > 0) return 'Almost there';
  return 'Good contact';
}

/** Roots that reach down as contact improves: 200 is none, 0 is fully grown. */
function Roots({ poor, theme }) {
  const grown = poor === null || poor === undefined ? 0 : Math.max(0, Math.min(1, (200 - poor) / 200));
  const paths = [
    'M60 40 C58 60 50 70 40 92', 'M60 40 C62 62 72 74 82 96', 'M60 40 C60 66 60 80 60 104',
    'M60 52 C52 64 40 70 28 74', 'M60 52 C68 64 82 70 94 72',
  ];
  return (
    <svg viewBox="0 0 120 110" width="132" height="120" aria-hidden="true">
      <path d="M60 40 C54 30 48 22 44 12 M60 40 C66 30 72 22 78 14 M60 40 L60 18" stroke={theme.colors.accent} strokeWidth="3" fill="none" strokeLinecap="round" />
      <line x1="10" y1="40" x2="110" y2="40" stroke={theme.colors.textDim} strokeWidth="1" strokeDasharray="3 4" />
      {paths.map((d, i) => (
        <path key={d} d={d} pathLength="1" stroke={theme.colors.accentSoft} strokeWidth={2.4 - i * 0.3} fill="none" strokeLinecap="round"
          strokeDasharray="1" strokeDashoffset={1 - Math.max(0, Math.min(1, grown * 1.25 - i * 0.12))}
          style={{ transition: 'stroke-dashoffset 600ms ease-out' }} />
      ))}
    </svg>
  );
}

export function HeadsetFlow({ theme, show, onClose, startSimulated = false }) {
  const signal = useSignal();
  const [simulated, setSimulated] = useState(startSimulated || signal.sourceId === 'headset-sim');
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const ref = useRef(null);
  const close = useCallback(() => onClose(), [onClose]);
  // First, so it records what opened the sheet before focus moves into it.
  useDialogFocus(ref, show);
  useEscape(show, close);
  const supported = signal.headsetAvailable;
  const hs = signal.headset;
  const sourceIsHeadset = signal.sourceId === (simulated ? 'headset-sim' : 'headset');
  // A dropout after connecting: the flow says so, live, instead of still reading "Connected".
  const dropped = sourceIsHeadset && ['lost', 'reconnecting', 'failed'].includes(hs?.stage);
  const heading = dropped ? (hs.stage === 'failed' ? 'The headset did not come back' : 'Connection lost') : STEPS[step];

  useEffect(() => {
    if (!show) return;
    // Reopened while the simulated headset is connected, the flow is about that headset.
    setSimulated(startSimulated || signal.sourceId === 'headset-sim');
    setError('');
    const connected = signal.sourceId.startsWith('headset') && signal.headset?.stage === 'streaming';
    setStep(connected ? 3 : startSimulated ? 1 : 0);
  }, [show, startSimulated]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (show) ref.current?.querySelector('h2')?.focus(); }, [show, step]);

  // Good contact held for three seconds moves the flow on.
  useEffect(() => {
    if (step !== 2) return undefined;
    if (!sourceIsHeadset || hs?.stage !== 'streaming') return undefined;
    const id = setTimeout(() => setStep(3), 3000);
    return () => clearTimeout(id);
  }, [step, hs?.stage, sourceIsHeadset]);

  if (!show) return null;

  const choose = async () => {
    setError('');
    const ok = await signal.selectSource(simulated ? 'headset-sim' : 'headset');
    if (ok) setStep(2);
    else setError(simulated ? 'The simulated port could not be opened.' : 'No port was opened. Choose the port again, and check the headset is paired and switched on.');
  };

  const useSimulated = () => { setSimulated(true); setStep(1); setError(''); };
  const disconnect = async () => { await signal.selectSource('recorded'); close(); };

  const unsupported = !supported && !simulated;
  const showStage = sourceIsHeadset && hs && step >= 2;

  return (
    <>
      <div className="r-backdrop" onClick={close} aria-hidden="true" />
      <section ref={ref} className="r-shore r-shore-flow" role="dialog" aria-modal="true" aria-labelledby="hs-title"
        style={{ color: theme.colors.text }}>
        <div className="r-shore-in">
        <header className="r-sheet-head">
          <div>
            <p className="r-eyebrow" style={{ color: theme.colors.accent, margin: 0 }}>
              {simulated ? 'Simulated headset' : 'NeuroSky MindWave'}{unsupported ? '' : ` · step ${step + 1} of ${STEPS.length}`}
            </p>
            <h2 id="hs-title" tabIndex={-1} className="r-h2" style={{ fontFamily: SERIF }}>
              {unsupported ? 'This browser cannot reach a headset' : heading}
            </h2>
          </div>
          <button type="button" className="r-icon-btn" onClick={close} aria-label="Close"><X size={18} /></button>
        </header>

        {!unsupported && (
          <ol className="r-steps" aria-label="Steps">
            {STEPS.map((s, i) => (
              <li key={s} aria-current={i === step ? 'step' : undefined}
                style={{ background: i <= step ? theme.colors.accent : theme.colors.glassBorder }}><span className="r-sr">{s}</span></li>
            ))}
          </ol>
        )}

        {unsupported && (
          <div className="r-flow-body">
            <p>Chrome and Edge on a computer, and recent Chrome on Android, can talk to a headset. This browser cannot, so the headset cannot connect here.</p>
            <p>You can still drive the engine with the recorded session, the live simulation or the dial, or walk through the pairing with a simulated headset that sends the same packets a MindWave does.</p>
            <div className="r-flow-actions">
              <PrimaryButton theme={theme} onClick={useSimulated}>Try a simulated headset</PrimaryButton>
              <GhostButton theme={theme} onClick={close}>Close</GhostButton>
            </div>
          </div>
        )}

        {!unsupported && step === 0 && (
          <div className="r-flow-body">
            <p><strong>MindWave Mobile 2:</strong> switch it on, then pair it in your computer’s Bluetooth settings, where it appears as “MindWave Mobile”. Once paired, the system gives it a serial port.</p>
            <p><strong>MindWave with a USB dongle:</strong> plug the dongle in and switch the headset on.</p>
            <div className="r-flow-actions">
              <PrimaryButton theme={theme} onClick={() => setStep(1)}>It is paired</PrimaryButton>
              <GhostButton theme={theme} onClick={useSimulated}>Use a simulated headset</GhostButton>
            </div>
          </div>
        )}

        {!unsupported && step === 1 && (
          <div className="r-flow-body">
            {simulated
              ? <p>A stand-in headset sends the same kind of readings a MindWave does, so every step works as it would.</p>
              : <p>Your browser lists what it can connect to. Choose the headset: on a Mac it is usually called <code>cu.MindWaveMobile</code>, on Windows a COM port.</p>}
            {error && <p className="r-error" role="alert">{error}</p>}
            {!simulated && (
              <details className="r-disclose">
                <summary>Not finding it?</summary>
                <ul className="r-tips">
                  <li>Switch the headset on; its light should be blue. Charge it if it is red.</li>
                  <li>Pair it first: on a Mac in System Settings, Bluetooth; on Windows in Settings, Bluetooth, Add a device. It appears as “MindWave Mobile”.</li>
                  <li>With the USB dongle, plug it in before choosing.</li>
                  <li>Close any other app that is using the headset, then choose again.</li>
                </ul>
              </details>
            )}
            <div className="r-flow-actions">
              <PrimaryButton theme={theme} onClick={choose}>{simulated ? 'Open the simulated port' : 'Choose the port'}</PrimaryButton>
              <GhostButton theme={theme} onClick={() => setStep(simulated ? 1 : 0)} disabled={simulated}>Back</GhostButton>
            </div>
          </div>
        )}

        {!unsupported && step >= 2 && (
          <div className="r-flow-body">
            {step === 2 && <p>Put the headset on: the sensor flat on your forehead above one eyebrow, the clip on your earlobe. Sit still for a moment while it finds contact.</p>}
            {step === 3 && dropped && <p>No readings are arriving. The music plays on; the depth holds its last setting for {HOLD_SECONDS} seconds, then eases back to the preset until contact returns.</p>}
            {step === 3 && !dropped && <p>The {simulated ? 'simulated headset' : 'headset'} is driving the engine now, and the signal label reads “{signal.label}”. Its readings move the canopy in the scenes and set the depth through the control law.</p>}
            {showStage && (
              <div className="r-contact" role="status" aria-live="polite">
                <Roots poor={hs.poorSignal} theme={theme} />
                <div>
                  <p className="r-contact-word" style={{ fontFamily: SERIF }}>{dropped ? 'No contact' : contactWords(hs.poorSignal)}</p>
                  <p className="r-note">Contact value {hs.poorSignal ?? '–'} of 200 (0 is best) · {hs.packets} {hs.packets === 1 ? 'reading' : 'readings'} · {hs.rejected} damaged {hs.rejected === 1 ? 'packet' : 'packets'} dropped</p>
                  <p className="r-note" style={{ color: theme.colors.text }}>{hs.message}</p>
                </div>
              </div>
            )}
            {sourceIsHeadset && !hs && <p className="r-note">Opening the port…</p>}
            {step === 3 && sourceIsHeadset && <Meadow theme={theme} height={96} />}
            <div className="r-flow-actions">
              {step === 3
                ? <PrimaryButton theme={theme} onClick={close}>Done</PrimaryButton>
                : <PrimaryButton theme={theme} onClick={() => setStep(3)} disabled={hs?.stage !== 'streaming'}>Continue</PrimaryButton>}
              {hs?.stage === 'failed' && <GhostButton theme={theme} onClick={() => setStep(1)}>Connect again</GhostButton>}
              {simulated && step === 3 && hs?.stage === 'streaming' && (
                <GhostButton theme={theme} onClick={() => signal.simulateDrop()}>Switch it off for 10 seconds</GhostButton>
              )}
              <GhostButton theme={theme} onClick={disconnect}>Disconnect and use the recording</GhostButton>
            </div>
          </div>
        )}
        </div>
      </section>
    </>
  );
}
