/**
 * The engine adds nothing when no music is sounding: no noise, no bed,
 * no swing. Before this, pausing the music (or ending a session) left the
 * noise layer audible and the pulse running in the meters and the water.
 */
import { describe, expect, it } from 'vitest';
import { OfflineAudioContext } from 'node-web-audio-api';
import { CimEngine, appliedValues, type EngineState } from './cim';
import { PRESETS } from './presets';

const base: EngineState = {
  preset: PRESETS.relax,
  targets: { depth: 0.08, bedDb: -12, noiseDb: -24 },
  bypass: false,
  exaggerate: false,
};

function rms(data: Float32Array, from: number): number {
  let s = 0;
  for (let i = from; i < data.length; i++) s += (data[i] as number) ** 2;
  return Math.sqrt(s / (data.length - from));
}

async function renderSilence(state: EngineState): Promise<{ out: number }> {
  const SR = 8000;
  const ctx = new OfflineAudioContext(1, SR * 2, SR);
  const input = ctx.createGain();
  const out = ctx.createGain();
  out.connect(ctx.destination);
  // Typed against the browser's Web Audio; node-web-audio-api implements the same interfaces.
  new CimEngine(ctx as unknown as BaseAudioContext, input as unknown as AudioNode, out as unknown as AudioNode, state, 3);
  const buf = await ctx.startRendering();
  return { out: rms(buf.getChannelData(0), SR) };
}

describe('the engine with no music sounding', () => {
  it('applies nothing', () => {
    expect(appliedValues({ ...base, sounding: false })).toEqual({ bed: 0, depth: 0, noise: 0 });
    expect(appliedValues({ ...base, sounding: false, exaggerate: true })).toEqual({ bed: 0, depth: 0, noise: 0 });
  });

  it('is still on while music sounds, and when nothing says otherwise', () => {
    expect(appliedValues({ ...base, sounding: true }).noise).toBeGreaterThan(0);
    expect(appliedValues(base).noise).toBeGreaterThan(0);
  });

  it('is silent at the output, noise included', async () => {
    const on = await renderSilence({ ...base, sounding: true });
    const off = await renderSilence({ ...base, sounding: false });
    expect(on.out).toBeGreaterThan(1e-3);
    expect(off.out).toBeLessThan(1e-5);
  });
});
