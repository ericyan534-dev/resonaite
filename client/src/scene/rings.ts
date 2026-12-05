export interface RingSample { depth: number; signal: number }
export interface Ring extends RingSample { fraction: number }

/** Summarise per-second samples into one ring; a full ring is sixty seconds. */
export function ringOf(samples: RingSample[]): Ring {
  if (!samples.length) return { depth: 0, signal: 0, fraction: 0 };
  const n = samples.length;
  return {
    depth: samples.reduce((s, x) => s + x.depth, 0) / n,
    signal: samples.reduce((s, x) => s + x.signal, 0) / n,
    fraction: Math.min(1, n / 60),
  };
}
