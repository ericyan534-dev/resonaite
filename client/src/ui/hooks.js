import { useEffect, useState, useCallback, useRef } from 'react';

export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduced, setReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

export function useMediaQuery(query) {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return match;
}

/** Calls onEscape when Escape is pressed while `active` is true. */
export function useEscape(active, onEscape) {
  useEffect(() => {
    if (!active) return undefined;
    const h = (e) => { if (e.key === 'Escape') { e.stopPropagation(); onEscape(); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [active, onEscape]);
}

/**
 * An animation loop that sleeps. `frame(now)` draws and returns true while
 * it needs another frame (music moving, an easing still settling) and false
 * once the picture is still; the loop then stops asking the browser for
 * frames until something changes. It wakes on every render (props changed)
 * and when the element given to `watch` changes size.
 */
export function useFrames(frame, watchRef) {
  const fr = useRef(frame);
  fr.current = frame;
  const st = useRef({ raf: 0, on: false });
  const wake = useCallback(() => {
    const s = st.current;
    if (s.on) return;
    s.on = true;
    const tick = (now) => {
      if (fr.current(now)) s.raf = requestAnimationFrame(tick);
      else s.on = false;
    };
    s.raf = requestAnimationFrame(tick);
  }, []);
  useEffect(() => { wake(); });
  useEffect(() => {
    const el = watchRef?.current;
    const ro = el ? new ResizeObserver(() => wake()) : null;
    if (ro) ro.observe(el);
    const s = st.current;
    return () => { ro?.disconnect(); cancelAnimationFrame(s.raf); s.on = false; };
  }, [wake, watchRef]);
  return wake;
}

/**
 * Listen to a media element's events with handlers that may change every
 * render. The listeners are attached once per element and call the latest
 * handler, so they are never removed and re-added in the middle of an
 * event. (Re-subscribing in an effect is not safe here: an earlier listener
 * on the same event can make React render and run effects synchronously,
 * and a listener removed during dispatch is skipped; that lost the player's
 * pause and the next-track step at the end of a piece.)
 */
export function useMediaEvents(el, handlers) {
  const h = useRef(handlers);
  h.current = handlers;
  const types = Object.keys(handlers).sort().join(',');
  useEffect(() => {
    if (!el) return undefined;
    const bound = types.split(',').filter(Boolean).map((type) => {
      const fn = (e) => h.current[type]?.(e);
      el.addEventListener(type, fn);
      return [type, fn];
    });
    return () => { for (const [type, fn] of bound) el.removeEventListener(type, fn); };
  }, [el, types]);
}

/**
 * A modal sheet's keyboard contract: focus moves into it when it opens,
 * Tab and Shift+Tab stay inside it, and when it closes focus goes back to
 * whatever opened it (the chip in the player bar, a link on the page).
 */
export function useDialogFocus(ref, open) {
  useEffect(() => {
    if (!open) return undefined;
    const opener = document.activeElement;
    const el = ref.current;
    const items = () => [...(el?.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select, textarea, summary, [tabindex]:not([tabindex="-1"])') || [])]
      .filter((n) => n.offsetParent !== null);
    const onKey = (e) => {
      if (e.key !== 'Tab' || !el) return;
      const list = items();
      if (!list.length) return;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === first || !el.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !el.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (opener && opener instanceof HTMLElement && document.contains(opener)) opener.focus();
    };
  }, [ref, open]);
}
