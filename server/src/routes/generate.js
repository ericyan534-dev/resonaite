/**
 * Music generation: the visitor's description is turned into a title and
 * style tags by Gemini, Suno renders an instrumental from them, and the
 * server downloads the audio into the account's library.
 *
 * Limits are enforced here, whatever the client does: a per-account daily
 * quota, a global daily cap, one job in flight per account, a per-address
 * request limit, a prompt length cap and a kill switch (GEN_DISABLED=1).
 * The description itself is never stored or logged.
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { createLimiter } = require('../middleware/rateLimit');
const config = require('../config/env');
const suno = require('../utils/suno');
const { generatedDir } = require('../lib/paths');
const { trackOut } = require('./tracks');

const POLL_MS = 8_000;
const MAX_WAIT_MS = 12 * 60_000;
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const KEYS = new Set(['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
  .flatMap((k) => [`${k} Major`, `${k} Minor`]));

const startOfUtcDay = (now = Date.now()) => new Date(new Date(now).toISOString().slice(0, 10)).toISOString();

/** Jobs that count against a quota: anything sent to the provider, or still on its way there. */
const COUNTED = "(submitted = 1 OR status IN ('pending', 'processing'))";

function usage(userId, now = Date.now()) {
  const db = getDb();
  const since = startOfUtcDay(now);
  const mine = db.prepare(`SELECT COUNT(*) AS c FROM generation_jobs WHERE user_id = ? AND created_at >= ? AND ${COUNTED}`).get(userId, since).c;
  const all = db.prepare(`SELECT COUNT(*) AS c FROM generation_jobs WHERE created_at >= ? AND ${COUNTED}`).get(since).c;
  const inFlight = db.prepare("SELECT id FROM generation_jobs WHERE user_id = ? AND status IN ('pending', 'processing') ORDER BY created_at DESC").get(userId);
  return {
    enabled: !config.GEN_DISABLED && Boolean(config.SUNO_API_KEY),
    perAccount: config.GEN_PER_ACCOUNT_DAY,
    usedToday: mine,
    remainingToday: Math.max(0, config.GEN_PER_ACCOUNT_DAY - mine),
    globalRemaining: Math.max(0, config.GEN_GLOBAL_DAY - all),
    inFlight: inFlight ? inFlight.id : null,
    model: suno.model(),
    resetsAt: new Date(Date.parse(startOfUtcDay(now)) + 86_400_000).toISOString(),
  };
}

// ─── Gemini: description → title and style tags ─────────
const SHAPE_PROMPT = `You turn a listener's description of the music they want into fields for an instrumental music generator.
Return only a JSON object, with no markdown, with these fields:
"title": an original title of two to five words that does not repeat the description word for word.
"style": comma-separated style tags followed by one or two plain sentences describing instruments, tempo, mood and arc, at most LIMIT characters. Match the mood the listener asked for; a happy request must not come back as slow ambient. Always instrumental: never mention vocals or lyrics.
"negativeTags": optional, a few comma-separated things to avoid.`;

async function shapeWithGemini(description, { enhance, bpm, key }, fetchImpl = fetch) {
  const limit = enhance ? 900 : 300;
  const extra = [bpm ? `Tempo: ${bpm} BPM, include it in the style.` : '', key ? `Key: ${key}, include it in the style.` : ''].filter(Boolean).join(' ');
  const res = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${config.GEMINI_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SHAPE_PROMPT.replace('LIMIT', String(limit)) }] },
      contents: [{ role: 'user', parts: [{ text: `${description}\n${extra}`.trim() }] }],
      generationConfig: { temperature: enhance ? 0.8 : 0.4, maxOutputTokens: 600, responseMimeType: 'application/json' },
    }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`Gemini returned ${res.status}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
  const parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  if (!parsed.title || !parsed.style) throw new Error('Gemini returned incomplete fields');
  return {
    title: String(parsed.title).slice(0, 80),
    style: String(parsed.style).slice(0, limit),
    negativeTags: parsed.negativeTags ? String(parsed.negativeTags).slice(0, 200) : null,
  };
}

/** Used when Gemini is unavailable: the description itself becomes the style. */
function shapeWithoutGemini(description, { bpm, key }) {
  const style = [description.replace(/\s+/g, ' ').slice(0, 260), 'instrumental', bpm ? `${bpm} BPM` : '', key || '']
    .filter(Boolean).join(', ');
  const date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  return { title: `Untitled, ${date}`, style, negativeTags: null };
}

// ─── Background work ──────────────────────────────────
async function download(url, file, fetchImpl = fetch) {
  const res = await fetchImpl(url, { signal: AbortSignal.timeout(120_000) });
  if (!res.ok) throw new Error(`Audio download failed (${res.status})`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_AUDIO_BYTES) throw new Error('Generated audio is larger than allowed');
  fs.writeFileSync(file, buf);
  return buf.length;
}

function fail(jobId, message) {
  getDb().prepare("UPDATE generation_jobs SET status = 'failed', error_message = ?, completed_at = ? WHERE id = ?")
    .run(message, new Date().toISOString(), jobId);
}

async function poll(jobId, deps) {
  const db = getDb();
  const job = db.prepare('SELECT * FROM generation_jobs WHERE id = ?').get(jobId);
  const params = JSON.parse(job.params_json || '{}');
  const started = Date.parse(job.created_at);
  for (;;) {
    if (Date.now() - started > MAX_WAIT_MS) return fail(jobId, 'The music provider took more than twelve minutes, so this attempt was stopped.');
    await deps.sleep(POLL_MS);
    let s;
    try { s = await suno.status(job.provider_task_id, deps.fetch); } catch { continue; }
    if (s.state === 'fail') return fail(jobId, 'The music provider could not make this piece. Try a different description.');
    if (s.state !== 'success') continue;
    const clip = s.clips[0];
    const trackId = uuidv4();
    const fileName = `${trackId}.mp3`;
    await download(clip.audioUrl, path.join(generatedDir(), fileName), deps.fetch);
    db.transaction(() => {
      db.prepare(`INSERT INTO tracks (id, title, artist, source, file_path, duration_seconds, bpm, mood_category, created_by,
          metadata_json, cover_gradient_1, cover_gradient_2, created_at)
        VALUES (?, ?, ?, 'generated', ?, ?, ?, 'Created', ?, ?, ?, ?, ?)`).run(
        trackId, clip.title || params.title, 'Generated with Suno', fileName, clip.duration, params.bpm || null, job.user_id,
        JSON.stringify({ style: params.style, providerTaskId: job.provider_task_id, model: params.model, license: null }),
        '#1B4332', '#52B788', new Date().toISOString());
      db.prepare('INSERT OR IGNORE INTO user_library (user_id, track_id) VALUES (?, ?)').run(job.user_id, trackId);
      db.prepare("UPDATE generation_jobs SET status = 'completed', result_track_id = ?, completed_at = ? WHERE id = ?")
        .run(trackId, new Date().toISOString(), jobId);
    });
    return undefined;
  }
}

async function run(jobId, description, deps) {
  const db = getDb();
  const job = db.prepare('SELECT * FROM generation_jobs WHERE id = ?').get(jobId);
  const params = JSON.parse(job.params_json || '{}');
  let fields;
  try {
    fields = config.GEMINI_API_KEY ? await shapeWithGemini(description, params, deps.fetch) : shapeWithoutGemini(description, params);
  } catch {
    fields = shapeWithoutGemini(description, params);
  }
  const negativeTags = params.negativePrompt || fields.negativeTags;
  let taskId;
  try {
    taskId = await suno.submit({ ...fields, negativeTags }, deps.fetch);
  } catch (err) {
    const quota = err.code === 402 ? 'The music provider account is out of credits.' : 'The music provider refused the request.';
    return fail(jobId, `${quota} This attempt did not count against your quota.`);
  }
  db.prepare("UPDATE generation_jobs SET status = 'processing', submitted = 1, provider_task_id = ?, params_json = ? WHERE id = ?")
    .run(taskId, JSON.stringify({ ...params, title: fields.title, style: fields.style, model: suno.model() }), jobId);
  return poll(jobId, deps);
}

const defaultDeps = { fetch: (...a) => fetch(...a), sleep: (ms) => new Promise((r) => setTimeout(r, ms)) };

/** Pick up jobs that were in flight when the machine stopped. */
function resumeJobs(deps = defaultDeps) {
  const db = getDb();
  const stale = db.prepare("SELECT id, provider_task_id, created_at FROM generation_jobs WHERE status IN ('pending', 'processing')").all();
  for (const j of stale) {
    if (j.provider_task_id && Date.now() - Date.parse(j.created_at) < MAX_WAIT_MS) {
      poll(j.id, deps).catch((e) => fail(j.id, `Generation stopped: ${e.message}`));
    } else if (j.provider_task_id) {
      fail(j.id, 'The music provider took more than twelve minutes, so this attempt was stopped.');
    } else {
      fail(j.id, 'The server restarted before this piece was sent. This attempt did not count against your quota.');
    }
  }
}

function jobOut(job, userId) {
  const db = getDb();
  const out = {
    jobId: job.id,
    status: job.status,
    createdAt: job.created_at,
    completedAt: job.completed_at,
    elapsedSeconds: Math.max(0, Math.round(((job.completed_at ? Date.parse(job.completed_at) : Date.now()) - Date.parse(job.created_at)) / 1000)),
  };
  if (job.error_message) out.error = job.error_message;
  if (job.result_track_id) {
    const t = db.prepare('SELECT * FROM tracks WHERE id = ?').get(job.result_track_id);
    if (t) out.track = trackOut(t, userId);
  }
  return out;
}

function createGenerateRouter(deps = defaultDeps) {
  const router = express.Router();
  const limiter = createLimiter({ limit: config.GEN_REQUESTS_PER_HOUR, windowMs: 3_600_000 }).middleware();

  router.get('/quota', authenticate, (req, res) => res.json(usage(req.user.id)));

  router.get('/history', authenticate, (req, res, next) => {
    try {
      const jobs = getDb().prepare('SELECT * FROM generation_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 10').all(req.user.id);
      res.json({ jobs: jobs.map((j) => jobOut(j, req.user.id)) });
    } catch (err) { next(err); }
  });

  router.post('/', limiter, authenticate, (req, res, next) => {
    try {
      const u = usage(req.user.id);
      if (!u.enabled) return res.status(503).json({ error: 'Music generation is switched off on this server today.', code: 'disabled', quota: u });
      if (u.inFlight) return res.status(409).json({ error: 'A piece is already being made for this account. Wait for it to finish.', code: 'in_flight', jobId: u.inFlight, quota: u });
      if (u.remainingToday <= 0) {
        return res.status(429).json({ error: `Your ${u.perAccount === 1 ? 'generation' : `${u.perAccount} generations`} for today ${u.perAccount === 1 ? 'is' : 'are'} used up. It resets at 00:00 UTC.`, code: 'account_quota', quota: u });
      }
      if (u.globalRemaining <= 0) {
        return res.status(429).json({ error: "Today's generation budget for everyone is used up. It resets at 00:00 UTC.", code: 'global_quota', quota: u });
      }
      const description = typeof req.body.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!description) return res.status(400).json({ error: 'Describe the music you want.' });
      if (description.length > config.GEN_PROMPT_MAX) {
        return res.status(400).json({ error: `Keep the description under ${config.GEN_PROMPT_MAX} characters.` });
      }
      const mode = req.body.mode === 'advanced' ? 'advanced' : 'simple';
      const bpm = mode === 'advanced' && Number.isInteger(req.body.bpm) && req.body.bpm >= 40 && req.body.bpm <= 200 ? req.body.bpm : null;
      const key = mode === 'advanced' && KEYS.has(req.body.key) ? req.body.key : null;
      const negativePrompt = mode === 'advanced' && typeof req.body.negativePrompt === 'string' ? req.body.negativePrompt.trim().slice(0, 200) : '';
      const params = { mode, enhance: Boolean(req.body.enhance), bpm, key, negativePrompt };

      const jobId = uuidv4();
      getDb().prepare("INSERT INTO generation_jobs (id, user_id, prompt, mode, params_json, status, created_at) VALUES (?, ?, '', ?, ?, 'pending', ?)")
        .run(jobId, req.user.id, mode, JSON.stringify(params), new Date().toISOString());
      run(jobId, description, deps).catch((e) => fail(jobId, `Generation stopped: ${e.message}`));
      res.status(202).json({ jobId, status: 'pending', quota: usage(req.user.id) });
    } catch (err) { next(err); }
  });

  router.get('/:jobId', authenticate, (req, res, next) => {
    try {
      const job = getDb().prepare('SELECT * FROM generation_jobs WHERE id = ? AND user_id = ?').get(req.params.jobId, req.user.id);
      if (!job) return res.status(404).json({ error: 'That generation does not exist.' });
      res.json(jobOut(job, req.user.id));
    } catch (err) { next(err); }
  });

  return router;
}

module.exports = { createGenerateRouter, resumeJobs, usage, shapeWithoutGemini, startOfUtcDay };
