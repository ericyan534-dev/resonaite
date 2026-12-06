/**
 * The three modes, set as words on the landscape. Choosing one changes the
 * engine's mode at once, so the light of the place shifts with it (Focus
 * clear, Relax warm, Sleep dim) and every label in the app agrees.
 */
import { PRESETS } from '../engine/presets';
import { SERIF } from '../ui/type';

export const MODE_LINE = {
  focus: 'Steady pieces, a quick pulse. Rounds of 25 minutes with short breaks.',
  relax: 'Slower pieces, a gentler pulse. Two rounds of 30 minutes.',
  sleep: 'The quietest pieces, a slow pulse. One round of 45 minutes.',
};

export function ModePicker({ value, onChange, onOpen, label = 'Mode' }) {
  const asRadio = !onOpen;
  return (
    <div className="r-modes-text" role={asRadio ? 'radiogroup' : undefined} aria-label={asRadio ? label : undefined}>
      {['focus', 'relax', 'sleep'].map((m) => {
        const on = value === m;
        return (
          <button key={m} type="button" className="r-modeword" role={asRadio ? 'radio' : undefined} aria-checked={asRadio ? on : undefined}
            data-on={on ? 'true' : undefined} onClick={() => (asRadio ? onChange(m) : onOpen(m))}>
            <span className="r-modeword-name" style={{ fontFamily: SERIF }}>{PRESETS[m].name}</span>
            <span className="r-modeword-hz">{PRESETS[m].rateHz} Hz</span>
            <span className="r-modeword-line">{MODE_LINE[m]}</span>
          </button>
        );
      })}
    </div>
  );
}
