/**
 * One animation loop for the whole app. The scene, the tides, the grove and
 * the meadow each subscribe; a frame is requested only while at least one of
 * them still wants one, and every subscriber that is awake is served from that
 * same frame. So while music plays the page asks for one frame per display
 * refresh, not one per picture, and when everything is still it asks for none.
 */
type Frame = (now: number) => boolean;
interface Sub { fn: Frame; awake: boolean }
export interface FrameHandle { wake(): void; stop(): void; setFn(next: Frame): void }

const subs = new Set<Sub>();
let raf = 0;

function tick(now: number): void {
  raf = 0;
  let more = false;
  for (const s of [...subs]) {
    if (!s.awake) continue;
    if (s.fn(now)) more = true;
    else s.awake = false;
  }
  if (more && !raf) raf = requestAnimationFrame(tick);
}

/** fn(now) draws and returns true while it wants another frame. */
export function subscribe(fn: Frame): FrameHandle {
  const s: Sub = { fn, awake: false };
  subs.add(s);
  return {
    wake() {
      if (s.awake) return;
      s.awake = true;
      if (!raf) raf = requestAnimationFrame(tick);
    },
    stop() {
      subs.delete(s);
      if (!subs.size && raf) { cancelAnimationFrame(raf); raf = 0; }
    },
    setFn(next: Frame) { s.fn = next; },
  };
}
