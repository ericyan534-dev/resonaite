const express = require('express');
const fs = require('fs');
const path = require('path');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { generatedDir } = require('../lib/paths');
const { streamUrl, verifyStream } = require('../lib/streamToken');

const COLUMNS = `id, title, artist, bpm, mood_category, source, stream_url, cover_gradient_1, cover_gradient_2,
  album_id, duration_seconds, metadata_json, created_at, created_by`;

/** The shape every route returns for a track; userId signs generated-audio URLs. */
function trackOut(t, userId) {
  let meta = {};
  try { meta = JSON.parse(t.metadata_json || '{}'); } catch { meta = {}; }
  return {
    id: t.id,
    title: t.title,
    artist: t.artist,
    bpm: t.bpm,
    moodCategory: t.mood_category,
    source: t.source,
    streamUrl: t.stream_url || (userId ? streamUrl(t.id, userId) : null),
    coverGradient1: t.cover_gradient_1,
    coverGradient2: t.cover_gradient_2,
    albumId: t.album_id,
    durationSeconds: t.duration_seconds,
    createdAt: t.created_at,
    license: meta.license || null,
    licenseUrl: meta.licenseUrl || null,
    sourceUrl: meta.sourceUrl || null,
    style: meta.style || null,
  };
}

/** A track is visible to everyone when it belongs to the library, otherwise only to its owner. */
const VISIBLE = '(created_by IS NULL OR created_by = ?)';

function visibleTrack(id, userId) {
  return getDb().prepare(`SELECT ${COLUMNS}, file_path FROM tracks WHERE id = ? AND ${VISIBLE}`).get(id, userId);
}

const router = express.Router();

router.get('/', authenticate, (req, res, next) => {
  try {
    const { mood, source } = req.query;
    let sql = `SELECT ${COLUMNS} FROM tracks WHERE ${VISIBLE}`;
    const params = [req.user.id];
    if (mood) { sql += ' AND mood_category = ?'; params.push(String(mood)); }
    if (source) { sql += ' AND source = ?'; params.push(String(source)); }
    sql += ' ORDER BY created_by IS NULL, sort_order ASC, created_at DESC';
    res.json({ tracks: getDb().prepare(sql).all(...params).map((t) => trackOut(t, req.user.id)) });
  } catch (err) { next(err); }
});

router.get('/:id', authenticate, (req, res, next) => {
  try {
    const t = visibleTrack(req.params.id, req.user.id);
    if (!t) return res.status(404).json({ error: 'That track does not exist.' });
    res.json(trackOut(t, req.user.id));
  } catch (err) { next(err); }
});

/**
 * Generated audio, kept on the server's volume. Library tracks are static
 * files and never reach this route. Express answers Range requests itself.
 */
router.get('/:id/stream', (req, res, next) => {
  try {
    const userId = verifyStream(req.params.id, req.query);
    if (!userId) return res.status(403).json({ error: 'This audio link has expired. Reload the page.' });
    const t = visibleTrack(req.params.id, userId);
    if (!t) return res.status(404).json({ error: 'That track does not exist.' });
    if (t.source === 'library' && t.stream_url) return res.redirect(302, t.stream_url);
    const file = path.join(generatedDir(), path.basename(t.file_path || ''));
    if (!t.file_path || !fs.existsSync(file)) return res.status(404).json({ error: 'The audio for this track is missing.' });
    res.sendFile(file, { acceptRanges: true, cacheControl: false, headers: { 'Cache-Control': 'private, max-age=86400' } });
  } catch (err) { next(err); }
});

module.exports = { router, trackOut, VISIBLE, COLUMNS };
