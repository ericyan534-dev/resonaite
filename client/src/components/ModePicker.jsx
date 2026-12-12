/**
 * The three modes, set as words on the landscape. Choosing one changes the
 * engine's mode at once, so the light of the place shifts with it (Focus
 * clear, Relax warm, Sleep dim) and every label in the app agrees.
 */
import { PRESETS } from '../engine/presets';
import { SERIF } from '../ui/type';

export const MODE_LINE = {
  focus: 'Steady pieces, a quick pulse.',
  relax: 'Slower pieces, a gentler pulse.',
  sleep: 'The quietest pieces, a slow pulse.',
};

export function ModePicker({ value, onChange, onOpen, label = 'Mode' }) {
  const asRadio = !onOpen;
  const modes = ['focus', 'relax', 'sleep'];
  function move(event, i) {
    const step = {ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[event.key];
    if (!asRadio || !step) return;
    event.preventDefault();
    const next = (i + step + modes.length) % modes.length;
    event.currentTarget.parentElement.children[next].focus();
    onChange(modes[next]);
  }
  return (
    <div className="r-modes-text" role={asRadio ? 'radiogroup' : undefined} aria-label={asRadio ? label : undefined}>
      {modes.map((m, i) => {
        const on = value === m;
        return (
          <button key={m} type="button" className="r-modeword" role={asRadio ? 'radio' : undefined} aria-checked={asRadio ? on : undefined}
            tabIndex={asRadio && !on ? -1 : 0} onKeyDown={e => move(e,i)} data-on={on ? 'true' : undefined} onClick={() => (asRadio ? onChange(m) : onOpen(m))}>
            <span className="r-modeword-name" style={{ fontFamily: SERIF }}>{PRESETS[m].name}</span>
            <span className="r-modeword-hz">{PRESETS[m].rateHz} Hz</span>
            <span className="r-modeword-line">{MODE_LINE[m]}</span>
          </button>
        );
      })}
    </div>
  );
}
