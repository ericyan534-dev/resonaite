/**
 * Offline measurement of the engine (development only; not in the build).
 * Each case renders SECONDS of a track through CimEngine in an
 * OfflineAudioContext with the engine bypassed, on, and on x4, then measures
 * the modulation index of the band envelope at the preset rate, with the same
 * envelope follower and spectrum the live display uses.
 */
import { CimEngine, bufferModulation, type EngineState } from '../src/engine/cim';
import { ENVELOPE_RATE, EnvelopeFollower, envelopeRatio, modulationAt, modulationSpectrum } from '../src/engine/analysis';
import { PRESETS, type ModeId } from '../src/engine/presets';
import { initialState, targetsFor } from '../src/control/law';

const SR = 48000;
const SECONDS = 30;
const OFFSET = 60;
const SETTLE = 3;

const CASES: { mode: ModeId; track: string; file: string }[] = [
  { mode: 'focus', track: 'Heliograph (Chris Zabriskie)', file: 'audio/chris-zabriskie-heliograph.m4a' },
  { mode: 'focus', track: 'Sleep (Scott Buckley)', file: 'audio/scott-buckley-sleep.m4a' },
  { mode: 'relax', track: 'Solace (Scott Buckley)', file: 'audio/scott-buckley-solace.m4a' },
  { mode: 'relax', track: 'Dream Culture (Kevin MacLeod)', file: 'audio/kevin-macleod-dream-culture.m4a' },
  { mode: 'sleep', track: 'There Is A Place (Scott Buckley)', file: 'audio/scott-buckley-there-is-a-place.m4a' },
  { mode: 'sleep', track: 'Calmant (Kevin MacLeod)', file: 'audio/kevin-macleod-calmant.m4a' },
];

async function decode(file: string): Promise<AudioBuffer> {
  const bytes = await (await fetch(`/${file}`)).arrayBuffer();
  return new OfflineAudioContext(2, SR, SR).decodeAudioData(bytes);
}

async function render(buf: AudioBuffer, state: EngineState): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const engine = new CimEngine(ctx, src, ctx.destination, state, 7, bufferModulation(ctx, state.preset, 7, SECONDS));
  engine.scheduleOrganic(0, SECONDS);
  src.start(0, OFFSET);
  return ctx.startRendering();
}

async function bandEnvelope(buf: AudioBuffer, band: [number, number]): Promise<number[]> {
  const ctx = new OfflineAudioContext(1, buf.length, SR);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  let n: AudioNode = src;
  for (const [type, f] of [['highpass', band[0]], ['highpass', band[0]], ['lowpass', band[1]], ['lowpass', band[1]]] as const) {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = Math.SQRT1_2;
    n.connect(b);
    n = b;
  }
  n.connect(ctx.destination);
  src.start();
  const out = await ctx.startRendering();
  const env: number[] = [];
  new EnvelopeFollower(SR).process(out.getChannelData(0).subarray(SR * SETTLE), (v) => env.push(v));
  return env;
}

async function envelopeFor(buf: AudioBuffer, mode: ModeId, bypass: boolean, exaggerate: boolean): Promise<number[]> {
  const preset = PRESETS[mode];
  const state: EngineState = { preset, targets: targetsFor(preset, initialState()), bypass, exaggerate };
  return bandEnvelope(await render(buf, state), preset.band);
}

function indexAt(env: ArrayLike<number>, mode: ModeId): number {
  const p = PRESETS[mode];
  const spec = modulationSpectrum(env, ENVELOPE_RATE, 8192);
  return modulationAt(spec, p.rateHz, Math.max(1, p.rateHz * p.organic.jitter + 0.5));
}

/** Largest sample difference between a bypassed render and the plain input. */
async function bypassDifference(buf: AudioBuffer): Promise<number> {
  const preset = PRESETS.focus;
  const out = await render(buf, { preset, targets: targetsFor(preset, initialState()), bypass: true, exaggerate: false });
  const ctx = new OfflineAudioContext(2, SR * SECONDS, SR);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.connect(ctx.destination);
  src.start(0, OFFSET);
  const ref = await ctx.startRendering();
  let max = 0;
  for (let ch = 0; ch < 2; ch++) {
    const a = out.getChannelData(ch);
    const b = ref.getChannelData(ch);
    for (let i = SR * SETTLE; i < a.length; i++) max = Math.max(max, Math.abs((a[i] as number) - (b[i] as number)));
  }
  return max;
}

async function main(): Promise<void> {
  const rows = [];
  for (const c of CASES) {
    const buf = await decode(c.file);
    // A bypassed render is the input itself, so its envelope is "before".
    const before = await envelopeFor(buf, c.mode, true, false);
    const on = await envelopeFor(buf, c.mode, false, false);
    const x4 = await envelopeFor(buf, c.mode, false, true);
    rows.push({
      mode: PRESETS[c.mode].name, track: c.track, rateHz: PRESETS[c.mode].rateHz,
      music: indexAt(before, c.mode),
      bypass: indexAt(envelopeRatio(before, before), c.mode),
      on: indexAt(envelopeRatio(on, before), c.mode),
      exaggerated: indexAt(envelopeRatio(x4, before), c.mode),
      outputOn: indexAt(on, c.mode),
      outputX4: indexAt(x4, c.mode),
    });
    document.getElementById('out')!.textContent = JSON.stringify(rows, null, 1);
  }
  const bypassMaxDifference = await bypassDifference(await decode(CASES[0]!.file));
  const result = {
    bypassMaxDifference,
    rendered: new Date().toISOString().slice(0, 10),
    seconds: SECONDS,
    method: `Each figure is the modulation index at the preset rate (summed over the jitter range) of the middle band's envelope after the engine divided by its envelope before it, so the music's own movement cancels. ${SECONDS} s were rendered from ${OFFSET} s into each track at the preset depth with the controller at rest, and the dB figure is the equivalent peak-to-trough level change.`,
    rows,
  };
  (window as unknown as { __measure: unknown }).__measure = result;
  document.getElementById('out')!.textContent = JSON.stringify(result, null, 1);
}

void main();
