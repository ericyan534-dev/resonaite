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
