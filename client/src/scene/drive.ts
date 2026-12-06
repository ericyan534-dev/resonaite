/**
 * What the landscape takes from the engine. The water swells with the
 * music and rocks at a quarter of the pulse rate, but only while music is
 * actually sounding: a paused track, a finished session or a page that
 * merely holds a session open leaves the water to the wind alone.
 */
export interface DriveInput {
  /** The page wants the scene to listen (a track is loaded or a session is open). */
  playing: boolean;
  /** Any music is sounding through the engine right now. */
  sounding: boolean;
  active: boolean;
  bypass: boolean;
  rateHz: number;
}

export interface Drive {
  /** Read the analysers for the swell. */
  listen: boolean;
  /** Rocking frequency of the water, 0 for none. */
  pulseHz: number;
}

export function sceneDrive(d: DriveInput): Drive {
  const listen = d.playing && d.sounding;
  return { listen, pulseHz: listen && d.active && !d.bypass ? d.rateHz / 4 : 0 };
}

export interface FrameInput {
  /** Moving scenes is on and reduced motion is not asked for. */
  moving: boolean;
  /** Music is sounding (sceneDrive's listen). */
  listen: boolean;
  /** The camera is gliding to another page. */
  travelling: boolean;
  /** A swell, light or mist is still dying away. */
  settling: boolean;
  /** Something the still picture shows has changed since it was drawn. */
  changed: boolean;
}

/**
 * Whether the scene needs another frame. Only music makes the place move;
 * otherwise it finishes what it is doing (travel, settling), draws once when
 * something changes, and then sleeps: no frames are requested at all.
 */
export function frameNeed(f: FrameInput): 'animate' | 'draw' | 'sleep' {
  if ((f.moving && f.listen) || f.travelling || f.settling) return 'animate';
  return f.changed ? 'draw' : 'sleep';
}
