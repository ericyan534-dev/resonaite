/**
 * A rotary dial for the Manual source. role="slider": drag, scroll, arrow
 * keys, Page Up/Down, Home and End all move it.
 */
import { useRef } from 'react';
import { useSignal } from '../signal/SignalContext';
import { PRESETS } from '../engine/presets';

const SWEEP = 270;

export function Dial({ theme, mode, size = 132 }) {
  const signal = useSignal();
  const spec = PRESETS[mode].control;
  const [lo, hi] = spec.range;
  const value = signal.manual[mode];
  const u = (value - lo) / (hi - lo);
  const ang = -SWEEP / 2 + u * SWEEP;
  const drag = useRef(null);

  const set = (v) => signal.setManual(mode, Math.round(v * 100) / 100);
  const nudge = (d) => set(value + d * (hi - lo));

  const pt = (a) => {
    const r = ((a - 90) * Math.PI) / 180;
    return `${(60 + 46 * Math.cos(r)).toFixed(2)} ${(60 + 46 * Math.sin(r)).toFixed(2)}`;
  };
  const a0 = -SWEEP / 2;

  const onKey = (e) => {
    const steps = { ArrowUp: 0.02, ArrowRight: 0.02, ArrowDown: -0.02, ArrowLeft: -0.02, PageUp: 0.1, PageDown: -0.1 };
    if (e.key in steps) { e.preventDefault(); e.stopPropagation(); nudge(steps[e.key]); }
    else if (e.key === 'Home') { e.preventDefault(); set(lo); }
    else if (e.key === 'End') { e.preventDefault(); set(hi); }
  };

  return (
    <div className="r-dial-wrap">
      <div
        className="r-dial"
        role="slider"
        tabIndex={0}
        aria-label={`${spec.metricLabel}, manual input`}
        aria-valuemin={lo}
        aria-valuemax={hi}
        aria-valuenow={value}
        aria-valuetext={`${spec.metricLabel} ${value.toFixed(2)}`}
        style={{ width: size, height: size }}
        onKeyDown={onKey}
        onWheel={(e) => { e.preventDefault(); nudge(e.deltaY < 0 ? 0.02 : -0.02); }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, v: value }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const d = ((e.clientX - drag.current.x) - (e.clientY - drag.current.y)) / 180;
          set(Math.min(hi, Math.max(lo, drag.current.v + d * (hi - lo))));
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="46" fill="none" stroke={theme.colors.glassBorder} strokeWidth="8" />
          <path d={`M ${pt(a0)} A 46 46 0 ${ang - a0 > 180 ? 1 : 0} 1 ${pt(ang)}`} fill="none" stroke={theme.colors.accent} strokeWidth="8" strokeLinecap="round" />
          <g transform={`rotate(${ang} 60 60)`}>
            <circle cx="60" cy="60" r="34" fill={theme.colors.bg2} stroke={theme.colors.glassBorder} strokeWidth="1.5" />
            <line x1="60" y1="32" x2="60" y2="44" stroke={theme.colors.text} strokeWidth="3" strokeLinecap="round" />
          </g>
        </svg>
      </div>
      <div>
        <p className="r-note">{spec.metricLabel} ({spec.metricFormula})</p>
        <p className="r-dial-value" style={{ color: theme.colors.accent }}>{value.toFixed(2)}</p>
        <p className="r-note">Drag, scroll or use the arrow keys. The engine treats this number as it treats a headset's.</p>
      </div>
    </div>
  );
}
