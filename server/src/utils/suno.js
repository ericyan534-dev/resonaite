/**
 * Suno music generation through api.kie.ai (Market API, checked against
 * https://docs.kie.ai/suno-api/generate-music on 2026-12-06):
 *
 *   POST /api/v1/jobs/createTask  { model: 'ai-music-api/generate', input: {...} }
 *   GET  /api/v1/jobs/recordInfo?taskId=...   state: waiting | queuing | generating | success | fail
 *
 * Results are polled, so no public callback URL is needed. Generated files
 * are kept by the provider for 14 days, so the server downloads the audio.
 */
const config = require('../config/env');

const BASE = 'https://api.kie.ai/api/v1';
// V3_5 to V5_5 are listed as discontinued in the current documentation.
const CURRENT_MODELS = new Set(['V6', 'V6_MINI', 'V6_WILD']);

class ProviderError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function model() {
  return CURRENT_MODELS.has(config.SUNO_MODEL) ? config.SUNO_MODEL : 'V6_MINI';
}

async function call(path, init = {}, fetchImpl = fetch) {
  const res = await fetchImpl(`${BASE}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${config.SUNO_API_KEY}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
    signal: AbortSignal.timeout(30_000),
  });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  // The HTTP status is 200 even on failure; the code field carries the result.
  if (!res.ok || !body || body.code !== 200) {
    const code = body?.code ?? res.status;
    throw new ProviderError(`Music provider refused the request (code ${code}).`, code);
  }
  return body.data;
}

/** Start an instrumental generation. Returns the provider's task id. */
async function submit({ title, style, negativeTags }, fetchImpl) {
  if (!config.SUNO_API_KEY) throw new ProviderError('Music generation is not configured on this server.', 'no_key');
  const input = {
    custom_mode: true,
    instrumental: true,
    model: model(),
    title: String(title).slice(0, 80),
    style: String(style).slice(0, 1000),
  };
  if (negativeTags) input.negative_tags = String(negativeTags).slice(0, 200);
  const data = await call('/jobs/createTask', { method: 'POST', body: JSON.stringify({ model: 'ai-music-api/generate', input }) }, fetchImpl);
  if (!data?.taskId) throw new ProviderError('Music provider returned no task id.', 'no_task');
  return data.taskId;
}

/** Normalise one generated clip from either the documented or older field names. */
function clipOf(c) {
  return {
    id: c.id ?? null,
    audioUrl: c.audio_url ?? c.audioUrl ?? null,
    imageUrl: c.image_url ?? c.imageUrl ?? null,
    duration: Number(c.duration) || null,
    title: c.title ?? null,
    tags: c.tags ?? null,
  };
}

/**
 * Read a task. Returns { state, clips } where state is one of
 * pending | success | fail, and clips lists finished audio.
 */
async function status(taskId, fetchImpl) {
  const data = await call(`/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`, {}, fetchImpl);
  let response = data.response;
  if (!response && data.resultJson) {
    try { response = JSON.parse(data.resultJson); } catch { response = null; }
  }
  const list = response?.data ?? response?.sunoData ?? response?.resultUrls ?? [];
  const clips = (Array.isArray(list) ? list : []).map((c) => (typeof c === 'string' ? { audioUrl: c } : clipOf(c)))
    .filter((c) => c.audioUrl);
  const state = data.state === 'success' ? (clips.length ? 'success' : 'pending')
    : data.state === 'fail' ? 'fail' : 'pending';
  return { state, clips, failMsg: data.failMsg || null };
}

module.exports = { submit, status, model, ProviderError, CURRENT_MODELS };
