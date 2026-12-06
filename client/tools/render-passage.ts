/**
 * Renders one passage of a library track through the CIM engine twice, once
 * bypassed and once with the pulse on, and writes both as WAV files for the
 * README's spectrogram (tools/figure.py). It runs the browser engine itself,
 * in Node, on the Web Audio implementation from node-web-audio-api.
 *
 *   npm run figure
 *
 * Needs the library audio (python3 scripts/build_tracks.py) and ffmpeg.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { OfflineAudioContext } from 'node-web-audio-api';
import { CimEngine, bufferModulation, type EngineState } from '../src/engine/cim';
import { PRESETS, type ModeId } from '../src/engine/presets';
import { initialState, targetsFor } from '../src/control/law';

const SR = 48000;
const TRACK = 'public/audio/scott-buckley-solace.m4a';
const MODE: ModeId = 'relax';
const OFFSET = 70; // seconds into the track
const SECONDS = 20;
const OUT = 'tools/out';

/** Decode a stretch of the track to stereo float samples with ffmpeg. */
function decode(file: string, offset: number, seconds: number): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(offset), '-t', String(seconds), '-i', file,
    '-f', 'f32le', '-ac', '2', '-ar', String(SR), 'pipe:1'], { maxBuffer: 1 << 28 });
  const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const n = all.length / 2;
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) { l[i] = all[2 * i]!; r[i] = all[2 * i + 1]!; }
  return [l, r];
}

async function render([l, r]: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>], state: EngineState): Promise<[Float32Array, Float32Array]> {
  const ctx = new OfflineAudioContext(2, l.length, SR);
  const buf = ctx.createBuffer(2, l.length, SR);
  buf.copyToChannel(l, 0);
  buf.copyToChannel(r, 1);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  // The engine is typed against the browser's Web Audio; node-web-audio-api implements the same interfaces.
  const base = ctx as unknown as BaseAudioContext;
  const engine = new CimEngine(base, src as unknown as AudioBufferSourceNode,
    ctx.destination as unknown as AudioNode, state, 7, bufferModulation(base, state.preset, 7, l.length / SR));
  engine.scheduleOrganic(0, l.length / SR);
  src.start(0);
  const out = await ctx.startRendering();
  return [out.getChannelData(0), out.getChannelData(1)];
}

/** 16-bit PCM WAV. */
function wav([l, r]: [Float32Array, Float32Array]): Buffer {
  const n = l.length;
  const b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVE', 8);
  b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l[i]!)) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r[i]!)) * 32767), 46 + i * 4);
  }
  return b;
}

const preset = PRESETS[MODE];
const input = decode(TRACK, OFFSET, SECONDS);
const base = { preset, targets: targetsFor(preset, initialState()) };
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/bypass.wav`, wav(await render(input, { ...base, bypass: true, exaggerate: false })));
writeFileSync(`${OUT}/pulse.wav`, wav(await render(input, { ...base, bypass: false, exaggerate: false })));
writeFileSync(`${OUT}/pulse-x4.wav`, wav(await render(input, { ...base, bypass: false, exaggerate: true })));
writeFileSync(`${OUT}/passage.json`, JSON.stringify({ track: 'Solace, Scott Buckley', mode: preset.name, rateHz: preset.rateHz, band: preset.band, offset: OFFSET, seconds: SECONDS }));
process.stdout.write(`Rendered ${SECONDS} s of Solace from ${OFFSET} s through ${preset.name} (${preset.rateHz} Hz): ${OUT}/bypass.wav, pulse.wav, pulse-x4.wav\n`);
