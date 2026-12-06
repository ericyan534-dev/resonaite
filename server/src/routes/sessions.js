const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { MOODS } = require('./users');

const MODES = ['focus', 'relax', 'sleep'];
/** Seconds of allowance for clock differences between client and server. */
const SLACK = 30;
const router = express.Router();

/**
 * A session's growth rings: one per minute played, each the mean pulse depth
 * (0 to 8) and where the signal sat (0 to 1). Numbers only; anything else is dropped.
 */
function cleanRings(raw) {
  if (!Array.isArray(raw)) return null;
  const out = raw.slice(0, 240).map((r) => ({
    d: Math.round(Math.min(8, Math.max(0, Number(r?.depth ?? r?.d) || 0)) * 100) / 100,
    s: Math.round(Math.min(1, Math.max(0, Number(r?.signal ?? r?.s) || 0)) * 100) / 100,
  }));
  return out.length ? JSON.stringify(out) : null;
}

/**
 * A session's trace for its chart: at most 600 points of [seconds, reading
 * (or null without one), depth multiplier]. Numbers only, clamped; anything
 * else is dropped. The client downsamples before sending.
 */
const TRACE_MAX = 600;
function cleanTrace(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const p of raw.slice(0, TRACE_MAX)) {
    if (!Array.isArray(p)) continue;
    const t = Math.round(Math.min(86400, Math.max(0, Number(p[0]) || 0)));
    const m = p[1] === null || p[1] === undefined || !Number.isFinite(Number(p[1])) ? null : Math.round(Math.min(2, Math.max(0, Number(p[1]))) * 1000) / 1000;
    const d = Math.round(Math.min(8, Math.max(0, Number(p[2]) || 0)) * 100) / 100;
    out.push([t, m, d]);
  }
  return out.length ? JSON.stringify(out) : null;
}

const mood = (m) => (m === null || m === undefined ? null : MOODS.includes(m) ? m : undefined);

router.post('/', authenticate, (req, res, next) => {
  try {
    const preset = MODES.includes(req.body.presetName) ? req.body.presetName : null;
    const before = mood(req.body.moodBefore);
    if (before === undefined) return res.status(400).json({ error: 'Unknown mood.' });
    const id = uuidv4();
    getDb().prepare('INSERT INTO sessions (id, user_id, preset_name, mood_before, started_at) VALUES (?, ?, ?, ?, ?)')
      .run(id, req.user.id, preset, before, new Date().toISOString());
    res.status(201).json({ sessionId: id });
  } catch (err) { next(err); }
});

/**
 * Close a session. durationSeconds is the time the client counted while the
 * session ran; it is capped at the wall-clock time since the session started,
 * so the record can never claim more time than passed.
 */
router.patch('/:id', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const s = db.prepare('SELECT id, started_at FROM sessions WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!s) return res.status(404).json({ error: 'That session does not exist.' });
    const after = mood(req.body.moodAfter);
    if (after === undefined) return res.status(400).json({ error: 'Unknown mood.' });
    const elapsed = Math.max(0, Math.floor((Date.now() - Date.parse(s.started_at)) / 1000));
    const claimed = Number(req.body.durationSeconds);
    const duration = Number.isFinite(claimed) && claimed >= 0 ? Math.min(Math.floor(claimed), elapsed + SLACK) : null;
    const rounds = Number.isInteger(req.body.roundsCompleted) && req.body.roundsCompleted >= 0 ? Math.min(req.body.roundsCompleted, 12) : null;
    db.prepare(`UPDATE sessions SET ended_at = ?, duration_seconds = COALESCE(?, duration_seconds),
      rounds_completed = COALESCE(?, rounds_completed), mood_after = COALESCE(?, mood_after),
      rings_json = COALESCE(?, rings_json), trace_json = COALESCE(?, trace_json) WHERE id = ?`)
      .run(new Date().toISOString(), duration, rounds, after, cleanRings(req.body.rings), cleanTrace(req.body.trace), s.id);
    res.json({ success: true, durationSeconds: duration });
  } catch (err) { next(err); }
});

router.get('/stats', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const uid = req.user.id;
    const totals = db.prepare(`SELECT COUNT(*) AS n, COALESCE(SUM(duration_seconds), 0) AS secs
      FROM sessions WHERE user_id = ? AND duration_seconds IS NOT NULL`).get(uid);
    const recent = db.prepare(`SELECT id, preset_name, started_at, duration_seconds, rounds_completed, mood_before, mood_after, rings_json
      FROM sessions WHERE user_id = ? AND duration_seconds IS NOT NULL ORDER BY started_at DESC LIMIT 24`).all(uid);
    res.json({
      totalSessions: totals.n,
      totalSeconds: totals.secs,
      totalMinutes: Math.round(totals.secs / 60),
      libraryCount: db.prepare('SELECT COUNT(*) AS c FROM user_library WHERE user_id = ?').get(uid).c,
      generatedCount: db.prepare('SELECT COUNT(*) AS c FROM tracks WHERE created_by = ?').get(uid).c,
      recentSessions: recent.map((s) => ({
        id: s.id, presetName: s.preset_name, startedAt: s.started_at, durationSeconds: s.duration_seconds,
        roundsCompleted: s.rounds_completed, moodBefore: s.mood_before, moodAfter: s.mood_after,
        rings: s.rings_json ? JSON.parse(s.rings_json).map((r) => ({ depth: r.d, signal: r.s })) : [],
      })),
    });
  } catch (err) { next(err); }
});

/** One session's trace, for its chart in the history. */
router.get('/:id/trace', authenticate, (req, res, next) => {
  try {
    const row = getDb().prepare('SELECT trace_json FROM sessions WHERE id = ? AND user_id = ?').get(req.params.id, req.user.id);
    if (!row) return res.status(404).json({ error: 'Session not found.' });
    res.json({ trace: row.trace_json ? JSON.parse(row.trace_json) : [] });
  } catch (err) { next(err); }
});

module.exports = router;
