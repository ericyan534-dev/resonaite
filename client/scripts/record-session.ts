/**
 * Writes public/sessions/simulated-01.json: twelve minutes of the in-browser
 * simulator, stored as a recording. No headset recording exists yet; when
 * one does, export it in the same format and it replaces this file.
 *
 * Usage: npm run record-session
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { EegSimulator } from '../src/signal/simulator';
import { SESSION_COLUMNS, frameToRow, type SessionFile } from '../src/signal/session';

const SEED = 2026;
const SECONDS = 12 * 60;

const sim = new EegSimulator(SEED);
const frames: number[][] = [];
for (let i = 0; i < SECONDS; i++) frames.push(frameToRow(sim.next()));

const session: SessionFile = {
  format: 'resonaite-session/1',
  label: 'Simulated session, recorded',
  provenance: `Twelve minutes of the Resonaite EEG simulator (seed ${SEED}), saved as a recording. It is not data from a person.`,
  createdAt: '2026-12-05',
  rateHz: 1,
  columns: SESSION_COLUMNS,
  frames,
};

const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'sessions');
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'simulated-01.json'), JSON.stringify(session) + '\n');
process.stdout.write(`Wrote ${frames.length} frames to ${join(out, 'simulated-01.json')}\n`);
