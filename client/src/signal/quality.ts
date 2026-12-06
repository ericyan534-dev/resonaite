import type { HeadsetStage } from './headset';
import type { SignalQuality } from './metrics';

/**
 * Signal quality as the rest of the app should read it. Frames carry their
 * own contact value, but while a headset is lost or reconnecting no frames
 * arrive at all, so the last frame's "good" must not stand: the NeuroSky
 * protocol stops updating its values without contact, and so must we.
 */
export type Quality = SignalQuality | 'none';

export const DROPPED: HeadsetStage[] = ['lost', 'reconnecting', 'failed'];

export function qualityFor(frameQuality: Quality, stage: HeadsetStage | null | undefined): Quality {
  if (stage && DROPPED.includes(stage)) return 'none';
  return frameQuality;
}
