/**
 * One answer to "is anything sounding?", shared by everything that shows or
 * drives the engine. The audio graph keeps running only while one of the
 * attached <audio> elements is actually playing; everything that moves with
 * the engine (the pulse, the noise, the meters and tide, the water, the
 * signal replay and the control law) follows this one flag.
 */

/** The parts of an HTMLMediaElement this needs: events and the paused/ended flags. */
export interface MediaLike extends EventTarget {
  readonly paused: boolean;
  readonly ended: boolean;
}

const STARTS = ['playing'];
const STOPS = ['pause', 'ended', 'emptied', 'error', 'abort'];

export class PlaybackMonitor {
  private readonly playing = new Set<MediaLike>();
  private readonly watched = new WeakSet<MediaLike>();
  private readonly listeners = new Set<(sounding: boolean) => void>();

  get sounding(): boolean {
    return this.playing.size > 0;
  }

  watch(el: MediaLike): void {
    if (this.watched.has(el)) return;
    this.watched.add(el);
    for (const type of STARTS) el.addEventListener(type, () => this.update(el, true));
    for (const type of STOPS) el.addEventListener(type, () => this.update(el, false));
    if (!el.paused && !el.ended) this.update(el, true);
  }

  subscribe(fn: (sounding: boolean) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private update(el: MediaLike, on: boolean): void {
    const before = this.sounding;
    if (on && !el.paused && !el.ended) this.playing.add(el);
    else this.playing.delete(el);
    if (this.sounding !== before) for (const fn of this.listeners) fn(this.sounding);
  }
}

export interface IdleHooks {
  /** Bring the engine's levels down to nothing, smoothly. */
  silence(): void;
  /** Restore the engine's levels. */
  wake(): void;
  /** Stop and start the main-thread organic loop. */
  stopLoop(): void;
  startLoop(): void;
  /** Suspend and resume the audio context, which stops every node and the worklet. */
  suspend(): Promise<void> | void;
  resume(): Promise<void> | void;
}

/**
 * What the audio graph does when sound stops and starts: levels fall at once,
 * the loop stops, and after a short grace (so a skip to the next track does
 * not bounce the context) the context is suspended. Playing again resumes it.
 */
export class IdleController {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private idle = false;

  constructor(private readonly hooks: IdleHooks, private readonly graceMs = 4000) {}

  get isIdle(): boolean {
    return this.idle;
  }

  set(sounding: boolean): void {
    clearTimeout(this.timer);
    if (sounding) {
      if (this.idle) {
        this.idle = false;
        void this.hooks.resume();
        this.hooks.startLoop();
      }
      this.hooks.wake();
      return;
    }
    this.hooks.silence();
    this.timer = setTimeout(() => {
      this.idle = true;
      this.hooks.stopLoop();
      void this.hooks.suspend();
    }, this.graceMs);
  }

  dispose(): void {
    clearTimeout(this.timer);
  }
}
