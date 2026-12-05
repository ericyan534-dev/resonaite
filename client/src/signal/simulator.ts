import type { BandPowers } from './thinkgear';
import type { EegFrame } from './metrics';

/** Small, fast, seedable PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussian(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  const v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/**
 * A stand-in for a NeuroSky headset, at one frame per second.
 *
 * One hidden "arousal" value z wanders as an Ornstein-Uhlenbeck process
 * (time constant 45 s) on top of a slow six-minute swing. Engagement rises
 * with z; alpha share and meditation fall with it, which is the usual
 * direction of those measures. Band powers are then built so that the
 * derived metrics land on those values, with 15 % independent noise per
 * band, and the total power drifts like a real recording. Contact is good
 * except for short, rare dropouts.
 *
 * This replaces DemoEEGSource in server/eeg-bridge.js, whose output never
 * crossed the Relax or Sleep thresholds.
 */
export class EegSimulator {
  private readonly rand: () => number;
  private t = 0;
  private z = 0;
  private logTotal = Math.log(400_000);
  private thetaRatio = 0.9;
  private dropout = 0;

  constructor(seed: number) {
    this.rand = mulberry32(seed);
    this.z = gaussian(this.rand) * 0.5;
  }

  next(): EegFrame {
    const r = this.rand;
    const tau = 45;
    this.t += 1;
    this.z += (-this.z / tau) + Math.sqrt(2 / tau) * gaussian(r);
    const zEff = this.z * 0.85 + 0.7 * Math.sin((2 * Math.PI * this.t) / 360);

    const engagement = clamp(0.55 * Math.exp(0.32 * zEff), 0.15, 1.4);
    const alphaShare = clamp(0.27 * Math.exp(-0.26 * zEff), 0.08, 0.5);
    const meditation = clamp(Math.round(62 - 15 * zEff + 5 * gaussian(r)), 1, 100);
    const attention = clamp(Math.round(52 + 17 * zEff + 7 * gaussian(r)), 1, 100);

    this.thetaRatio = clamp(this.thetaRatio + 0.03 * gaussian(r), 0.6, 1.3);
    let theta = alphaShare * this.thetaRatio;
    if (alphaShare + theta + engagement * (alphaShare + theta) > 0.8) {
      theta = Math.max(0.03, (0.8 - alphaShare * (1 + engagement)) / (1 + engagement));
    }
    const beta = engagement * (alphaShare + theta);
    const rest = Math.max(0.05, 1 - alphaShare - theta - beta);

    this.logTotal = clamp(this.logTotal + 0.04 * gaussian(r), Math.log(80_000), Math.log(2_000_000));
    const total = Math.exp(this.logTotal);
    const noisy = (share: number): number => Math.round(total * share * Math.exp(0.15 * gaussian(r)));
    const alphaLowPart = 0.45 + 0.1 * r();
    const betaLowPart = 0.6 + 0.1 * r();
    const bands: BandPowers = {
      delta: noisy(rest * 0.72),
      theta: noisy(theta),
      lowAlpha: noisy(alphaShare * alphaLowPart),
      highAlpha: noisy(alphaShare * (1 - alphaLowPart)),
      lowBeta: noisy(beta * betaLowPart),
      highBeta: noisy(beta * (1 - betaLowPart)),
      lowGamma: noisy(rest * 0.18),
      highGamma: noisy(rest * 0.1),
    };

    if (this.dropout > 0) this.dropout -= 1;
    else if (r() < 1 / 240) this.dropout = 2 + Math.floor(r() * 3);
    const poorSignal = this.dropout > 0 ? 80 + Math.floor(r() * 60) : 0;

    return { t: this.t, bands, attention, meditation, poorSignal };
  }
}
