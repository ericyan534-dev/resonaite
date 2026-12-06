/**
 * The browser half of the parity test. Renders a fixed test signal through
 * the browser engine (OfflineAudioContext from node-web-audio-api, the
 * modulator from a buffer) for each mode, at rest, and writes the input and
 * the outputs as raw float32 for server/python/tests/test_parity.py, which
 * renders the same signal with the Python engine and compares.
 *
 *   npm run parity   (renders, then runs the Python test)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { OfflineAudioContext } from 'node-web-audio-api';
import { CimEngine, bufferModulation, type EngineState } from '../src/engine/cim';
import { MODE_IDS, PRESETS } from '../src/engine/presets';

const SR = 44100;
const SECONDS = 6;
const OUT = new URL('./out/parity/', import.meta.url);

/** A chord with a slow swell and a little seeded noise: energy across the bed's band. */
function testSignal(): Float32Array<ArrayBuffer> {
  const n = SR * SECONDS;
  const x = new Float32Array(n);
  let s = 99;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    s = (s * 16807) % 2147483647;
    const noise = (s / 2147483647) * 2 - 1;
    x[i] = 0.12 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 330 * t) + 0.7 * Math.sin(2 * Math.PI * 1320 * t))
      * (0.75 + 0.25 * Math.sin(2 * Math.PI * 0.3 * t)) + 0.02 * noise;
  }
  return x;
}

async function render(x: Float32Array<ArrayBuffer>, state: EngineState): Promise<Float32Array> {
  const ctx = new OfflineAudioContext(2, x.length, SR);
  const buf = ctx.createBuffer(2, x.length, SR);
  buf.copyToChannel(x, 0);
  buf.copyToChannel(x, 1);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const base = ctx as unknown as BaseAudioContext;
  new CimEngine(base, src as unknown as AudioNode, ctx.destination as unknown as AudioNode, state, 7,
    bufferModulation(base, state.preset, 7, SECONDS));
  src.start(0);
  const out = await ctx.startRendering();
  const l = out.getChannelData(0);
  const r = out.getChannelData(1);
  const inter = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { inter[2 * i] = l[i] as number; inter[2 * i + 1] = r[i] as number; }
  return inter;
}

mkdirSync(OUT, { recursive: true });
const x = testSignal();
writeFileSync(new URL('input.f32', OUT), Buffer.from(x.buffer));
for (const id of MODE_IDS) {
  const p = PRESETS[id];
  const state: EngineState = { preset: p, targets: { depth: p.depth, bedDb: p.bedDb, noiseDb: p.noiseDb }, bypass: false, exaggerate: false };
  const y = await render(x, state);
  writeFileSync(new URL(`${id}.f32`, OUT), Buffer.from(y.buffer));
}
writeFileSync(new URL('manifest.json', OUT), JSON.stringify({ sampleRate: SR, seconds: SECONDS, seed: 7, modes: MODE_IDS }, null, 2));
process.stdout.write(`Rendered ${MODE_IDS.length} modes to ${OUT.pathname}\n`);
