// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { act, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { useMediaEvents } from './hooks';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

/**
 * The DOM's rule for listeners, written out: dispatch walks a snapshot of the
 * listeners, skips any removed during the dispatch, and does not call any
 * added during it. (Browsers and Node follow it; the test DOM may not.)
 */
class SpecTarget {
  constructor() { this.list = []; }
  addEventListener(type, fn) { this.list.push({ type, fn, removed: false }); }
  removeEventListener(type, fn) {
    const i = this.list.findIndex((l) => l.type === type && l.fn === fn);
    if (i >= 0) { this.list[i].removed = true; this.list.splice(i, 1); }
  }
  dispatchEvent(e) {
    for (const l of [...this.list]) if (l.type === e.type && !l.removed) l.fn(e);
    return true;
  }
}

/**
 * The shape of the bug: something else listening to the same element makes
 * React render synchronously in the middle of the event (as a discrete
 * 'pause' does when the engine's "sounding" flag flips), and the render
 * changes a value the player's listener depends on.
 */
function harness(Player) {
  const el = new SpecTarget();
  let bump = () => {};
  el.addEventListener('pause', () => flushSync(() => bump()));
  function Root() {
    const [n, setN] = useState(0);
    bump = () => setN((v) => v + 1);
    return <Player el={el} n={n} />;
  }
  const div = document.createElement('div');
  const root = createRoot(div);
  act(() => root.render(<Root />));
  return { el, div, root };
}

function Resubscribing({ el, n }) {
  const [playing, setPlaying] = useState(true);
  useEffect(() => {
    const off = () => setPlaying(false);
    el.addEventListener('pause', off);
    return () => el.removeEventListener('pause', off);
  }, [el, n]);
  return <span>{playing ? 'Pause' : 'Play'}</span>;
}

function Stable({ el, n }) {
  const [playing, setPlaying] = useState(true);
  useMediaEvents(el, { pause: () => { void n; setPlaying(false); } });
  return <span>{playing ? 'Pause' : 'Play'}</span>;
}

/** A real event, not wrapped in act, so React schedules as it does in the browser. */
function dispatchOutsideAct(el) {
  globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  flushSync(() => { el.dispatchEvent(new Event('pause')); });
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
}

describe('useMediaEvents', () => {
  it('reproduces the lost pause with a re-subscribing effect', () => {
    const { el, div, root } = harness(Resubscribing);
    dispatchOutsideAct(el);
    expect(div.textContent).toBe('Pause');
    act(() => root.unmount());
  });

  it('keeps the pause when listeners are attached once', () => {
    const { el, div, root } = harness(Stable);
    dispatchOutsideAct(el);
    expect(div.textContent).toBe('Play');
    act(() => root.unmount());
  });
});
