/**
 * Measurement of amplitude modulation, shared by the live display (through
 * the envelope worklet), the offline measurement page and the tests.
 *
 * The envelope of a band-passed signal is taken by full-wave rectification
 * and a one-pole low-pass, then decimated to ENVELOPE_RATE. The modulation
 * spectrum is the FFT of a Hann-windowed stretch of that envelope with its
 * mean removed, scaled so that a pure tone carrying sinusoidal AM of index m
 * (gain 1 + m sin) reads m at the modulation frequency.
 */

export const ENVELOPE_RATE = 200;

export class EnvelopeFollower {
  private y = 0;
  private acc = 0;
  private n = 0;
  private readonly a: number;
  private readonly decim: number;

  constructor(sampleRate: number, cutoffHz = 40, outRate = ENVELOPE_RATE) {
    this.a = 1 - Math.exp((-2 * Math.PI * cutoffHz) / sampleRate);
    this.decim = Math.max(1, Math.round(sampleRate / outRate));
  }

  /** Feed samples; calls emit for each decimated envelope sample. */
  process(x: Float32Array, emit: (v: number) => void): void {
    for (let i = 0; i < x.length; i++) {
      this.y += this.a * (Math.abs(x[i] as number) - this.y);
      this.acc += this.y;
      if (++this.n === this.decim) {
        emit(this.acc / this.n);
        this.acc = 0;
        this.n = 0;
      }
    }
  }
}

/** In-place iterative radix-2 FFT. re and im must have the same power-of-two length. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  if (n !== im.length || (n & (n - 1)) !== 0) throw new Error('FFT length must be a power of two');
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j] as number, re[i] as number];
      [im[i], im[j]] = [im[j] as number, im[i] as number];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k;
        const b = a + len / 2;
        const xr = (re[b] as number) * cr - (im[b] as number) * ci;
        const xi = (re[b] as number) * ci + (im[b] as number) * cr;
        re[b] = (re[a] as number) - xr;
        im[b] = (im[a] as number) - xi;
        re[a] = (re[a] as number) + xr;
        im[a] = (im[a] as number) + xi;
        const t = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = t;
      }
    }
  }
}

export interface ModulationSpectrum {
  /** Bin spacing, Hz. */
  binHz: number;
  /** Bin spacing before zero padding, Hz. */
  nativeBinHz: number;
  /** Modulation index per bin, from 0 Hz. */
  index: Float64Array;
}

/**
 * Modulation spectrum of an envelope sampled at rate fs. Uses the last
 * power-of-two number of samples that fits, zero-padded to `pad` points.
 */
export function modulationSpectrum(env: ArrayLike<number>, fs: number, pad = 0): ModulationSpectrum {
  let n = 1;
  while (n * 2 <= env.length) n *= 2;
  const size = Math.max(n, pad);
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  const start = env.length - n;
  let mean = 0;
  for (let i = 0; i < n; i++) mean += env[start + i] as number;
  mean /= n || 1;
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1 || 1));
    wsum += w;
    re[i] = ((env[start + i] as number) - mean) * w;
  }
  fft(re, im);
  const half = size / 2;
  const index = new Float64Array(half);
  const scale = mean > 0 && wsum > 0 ? 2 / (wsum * mean) : 0;
  for (let k = 0; k < half; k++) index[k] = Math.hypot(re[k] as number, im[k] as number) * scale;
  return { binHz: fs / size, nativeBinHz: fs / n, index };
}

/**
 * Modulation index in a band around f: the root-sum-square of the bins
 * within +/- halfWidth Hz. A Hann window spreads a pure line over bins whose
 * squares sum to 1.5 times the peak squared at native resolution, and zero
 * padding multiplies the bins per native bin; both are divided out, so a
 * steady line reads its true index and a jittered line its total.
 */
export function modulationAt(spec: ModulationSpectrum, f: number, halfWidth: number): number {
  const lo = Math.max(1, Math.floor((f - halfWidth) / spec.binHz));
  const hi = Math.min(spec.index.length - 1, Math.ceil((f + halfWidth) / spec.binHz));
  let e = 0;
  for (let k = lo; k <= hi; k++) e += (spec.index[k] as number) ** 2;
  return Math.sqrt(e / 1.5 / (spec.nativeBinHz / spec.binHz));
}

/** Peak-to-trough level change for a modulation index m, dB. */
export function swingDbFromIndex(m: number): number {
  const c = Math.min(Math.max(m, 0), 0.999);
  return 20 * Math.log10((1 + c) / (1 - c));
}

/**
 * Envelope after the engine divided by the envelope before it, sample by
 * sample. The music's own movement cancels, leaving the gain the engine
 * applied as heard in the sound. Quiet stretches (below 5 % of the mean
 * input envelope) are held at the previous ratio so they cannot blow up.
 */
export function envelopeRatio(after: ArrayLike<number>, before: ArrayLike<number>, out?: Float64Array): Float64Array {
  const n = Math.min(after.length, before.length);
  const r = out && out.length === n ? out : new Float64Array(n);
  let mean = 0;
  for (let i = 0; i < n; i++) mean += before[i] as number;
  mean /= n || 1;
  const floor = mean * 0.05;
  let prev = 1;
  for (let i = 0; i < n; i++) {
    const b = before[i] as number;
    if (b > floor && b > 0) prev = (after[i] as number) / b;
    r[i] = prev;
  }
  return r;
}
