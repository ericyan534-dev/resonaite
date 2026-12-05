import { BAND_NAMES, type BandPowers } from './thinkgear';

/** One second of headset output, the unit every source produces. */
export interface EegFrame {
  /** Seconds since the source started. */
  t: number;
  bands: BandPowers;
  /** NeuroSky eSense attention, 0 to 100. */
  attention: number;
  /** NeuroSky eSense meditation, 0 to 100. */
  meditation: number;
  /** NeuroSky poor-signal level: 0 is good contact, 200 is off the head. */
  poorSignal: number;
}

export interface Metrics {
  /** beta / (alpha + theta), dimensionless. */
  engagement: number;
  /** alpha / sum of all eight bands, 0 to 1. */
  alphaShare: number;
  /** eSense meditation scaled to 0 to 1. */
  meditation: number;
  /** Each band as a share of the total, 0 to 1. */
  shares: BandPowers;
}

export type SignalQuality = 'good' | 'poor' | 'off';

export function signalQuality(poorSignal: number): SignalQuality {
  if (poorSignal >= 200) return 'off';
  if (poorSignal > 50) return 'poor';
  return 'good';
}

export function deriveMetrics(f: Pick<EegFrame, 'bands' | 'meditation'>): Metrics {
  const b = f.bands;
  const pos = (v: number): number => Math.max(v, 0);
  const total = BAND_NAMES.reduce((s, n) => s + pos(b[n]), 0) || 1;
  const alpha = pos(b.lowAlpha) + pos(b.highAlpha);
  const beta = pos(b.lowBeta) + pos(b.highBeta);
  const theta = pos(b.theta);
  const shares = {} as BandPowers;
  for (const n of BAND_NAMES) shares[n] = pos(b[n]) / total;
  return {
    engagement: alpha + theta > 0 ? beta / (alpha + theta) : 0,
    alphaShare: alpha / total,
    meditation: Math.min(Math.max(f.meditation, 0), 100) / 100,
    shares,
  };
}

/**
 * Exponential moving average with a time constant in seconds, so the
 * smoothing does not depend on the frame rate.
 */
export class Ema {
  private v: number | null = null;
  constructor(private readonly tauSeconds: number) {}

  update(x: number, dtSeconds: number): number {
    if (this.v === null) {
      this.v = x;
    } else {
      const a = 1 - Math.exp(-dtSeconds / this.tauSeconds);
      this.v += a * (x - this.v);
    }
    return this.v;
  }

  get value(): number | null {
    return this.v;
  }

  reset(): void {
    this.v = null;
  }
}
