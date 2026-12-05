/**
 * The three modes as places in the current world: Focus in morning light,
 * Relax at dusk, Sleep at night. As a radio group it chooses a session's
 * mode; with onOpen each card opens that mode's session instead.
 */
import { PRESETS } from '../engine/presets';
import { coverBackground } from '../scene/stills';
import { SERIF } from '../ui/type';

export const MODE_LINE = {
  focus: 'Steady pieces, a quick 18 Hz pulse. Four 25-minute rounds with short breaks.',
  relax: 'Slower pieces, a 10 Hz pulse. Two 30-minute rounds.',
  sleep: 'The quietest pieces, a slow 2 Hz pulse. One 45-minute round.',
};

export function ModePicker({ theme, value, onChange, onOpen }) {
  const asRadio = !onOpen;
  return (
    <div className="r-modepick" role={asRadio ? 'radiogroup' : undefined} aria-label={asRadio ? 'Mode' : undefined}>
      {['focus', 'relax', 'sleep'].map((m) => {
        const on = value === m;
        return (
          <button key={m} type="button" className="r-modecard" role={asRadio ? 'radio' : undefined} aria-checked={asRadio ? on : undefined}
            onClick={() => (asRadio ? onChange(m) : onOpen(m))} data-on={on ? 'true' : undefined}>
            <span className="r-modecard-art" style={{ background: coverBackground(theme, m, theme.colors.bg3, { width: 360, height: 200 }) }} aria-hidden="true" />
            <span className="r-modecard-body">
              <span className="r-modecard-name" style={{ fontFamily: SERIF }}>{PRESETS[m].name} <span className="r-modecard-hz">{PRESETS[m].rateHz} Hz</span></span>
              <span className="r-modecard-line">{MODE_LINE[m]}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
