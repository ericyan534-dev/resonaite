// Shared setup: an in-memory database seeded with the real library manifest,
// the app with fake provider calls, and helpers for accounts.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-not-used-anywhere-else';
process.env.GEN_PER_ACCOUNT_DAY = process.env.GEN_PER_ACCOUNT_DAY || '1';
process.env.GEN_GLOBAL_DAY = process.env.GEN_GLOBAL_DAY || '3';
process.env.AUTH_PER_HOUR = process.env.AUTH_PER_HOUR || '1000';
process.env.GUEST_PER_HOUR = process.env.GUEST_PER_HOUR || '1000';
process.env.SUNO_API_KEY = 'fake-key';
process.env.GEN_REQUESTS_PER_HOUR = process.env.GEN_REQUESTS_PER_HOUR || '100';
process.env.GEMINI_API_KEY = 'fake-key';

const fs = require('fs');
const os = require('os');
const path = require('path');
process.env.GENERATED_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'resonaite-gen-'));

const request = require('supertest');
const { initDatabase, getDb } = require('../src/config/database');
const { seedLibrary } = require('../src/lib/library');
const { createApp } = require('../src/app');

const MANIFEST = path.join(__dirname, '../../client/public/tracks.json');
const AUDIO = Buffer.alloc(4096, 7);

/** A fake fetch for Gemini, kie.ai and the audio CDN. `provider` is mutable per test. */
function fakeProvider() {
  const calls = [];
  const state = { createCode: 200, recordState: 'success', calls };
  const json = (body) => ({ ok: true, status: 200, json: async () => body });
  state.fetch = async (url, init = {}) => {
    calls.push(String(url));
    if (String(url).includes('generativelanguage')) {
      return json({ candidates: [{ content: { parts: [{ text: '{"title":"Moss and Glass","style":"Ambient, piano, slow"}' }] } }] });
    }
    if (String(url).endsWith('/jobs/createTask')) {
      const body = JSON.parse(init.body);
      state.lastInput = body.input;
      return json(state.createCode === 200 ? { code: 200, data: { taskId: 'task-1' } } : { code: state.createCode, msg: 'no' });
    }
    if (String(url).includes('/jobs/recordInfo')) {
      return json({ code: 200, data: { state: state.recordState, response: { data: [{ id: 'clip', audio_url: 'https://cdn.test/a.mp3', duration: 151.2, title: 'Moss and Glass' }] } } });
    }
    if (String(url).startsWith('https://cdn.test/')) {
      return { ok: true, status: 200, arrayBuffer: async () => AUDIO };
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return state;
}

async function setup(appOptions = {}) {
  await initDatabase({ file: '' });
  seedLibrary(getDb(), MANIFEST);
  const provider = fakeProvider();
  const app = createApp({ edgeGuard: false, generateDeps: { fetch: provider.fetch, sleep: async () => {} }, ...appOptions });
  return { app, provider, db: getDb() };
}

async function guest(app) {
  const res = await request(app).post('/api/auth/guest').expect(201);
  return { token: res.body.token, user: res.body.user, auth: { Authorization: `Bearer ${res.body.token}` } };
}

async function waitFor(fn, tries = 50) {
  for (let i = 0; i < tries; i++) {
    const v = await fn();
    if (v) return v;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('condition not met');
}

module.exports = { request, setup, guest, waitFor, AUDIO };
