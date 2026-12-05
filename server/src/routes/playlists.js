const express = require('express');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { trackOut, VISIBLE } = require('./tracks');

const MAX_PLAYLISTS = 50;
const MAX_TRACKS = 200;
const router = express.Router();

function own(playlistId, userId) {
  return getDb().prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?').get(playlistId, userId);
}

function cleanName(name) {
  return typeof name === 'string' ? name.trim().slice(0, 80) : '';
}

router.get('/', authenticate, (req, res, next) => {
  try {
    const rows = getDb().prepare(`
      SELECT p.id, p.name, p.created_at, COUNT(pt.track_id) AS track_count, COALESCE(SUM(t.duration_seconds), 0) AS seconds
      FROM playlists p
      LEFT JOIN playlist_tracks pt ON pt.playlist_id = p.id
      LEFT JOIN tracks t ON t.id = pt.track_id
      WHERE p.user_id = ? GROUP BY p.id ORDER BY p.created_at DESC
    `).all(req.user.id);
    res.json({ playlists: rows.map((p) => ({ id: p.id, name: p.name, trackCount: p.track_count, durationSeconds: p.seconds, createdAt: p.created_at })) });
  } catch (err) { next(err); }
});

router.post('/', authenticate, (req, res, next) => {
  try {
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Give the playlist a name.' });
    const db = getDb();
    const count = db.prepare('SELECT COUNT(*) AS c FROM playlists WHERE user_id = ?').get(req.user.id).c;
    if (count >= MAX_PLAYLISTS) return res.status(400).json({ error: `An account can keep up to ${MAX_PLAYLISTS} playlists.` });
    const id = uuidv4();
    db.prepare('INSERT INTO playlists (id, user_id, name) VALUES (?, ?, ?)').run(id, req.user.id, name);
    res.status(201).json({ id, name, trackCount: 0, durationSeconds: 0 });
  } catch (err) { next(err); }
});

router.get('/:id', authenticate, (req, res, next) => {
  try {
    const p = own(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ error: 'That playlist does not exist.' });
    const tracks = getDb().prepare(`
      SELECT t.* FROM playlist_tracks pt JOIN tracks t ON t.id = pt.track_id
      WHERE pt.playlist_id = ? ORDER BY pt.position ASC
    `).all(p.id);
    res.json({ id: p.id, name: p.name, createdAt: p.created_at, tracks: tracks.map((t) => trackOut(t, req.user.id)) });
  } catch (err) { next(err); }
});

router.patch('/:id', authenticate, (req, res, next) => {
  try {
    const p = own(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ error: 'That playlist does not exist.' });
    const name = cleanName(req.body.name);
    if (!name) return res.status(400).json({ error: 'Give the playlist a name.' });
    getDb().prepare('UPDATE playlists SET name = ? WHERE id = ?').run(name, p.id);
    res.json({ id: p.id, name });
  } catch (err) { next(err); }
});

router.delete('/:id', authenticate, (req, res, next) => {
  try {
    const p = own(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ error: 'That playlist does not exist.' });
    const db = getDb();
    db.transaction(() => {
      db.prepare('DELETE FROM playlist_tracks WHERE playlist_id = ?').run(p.id);
      db.prepare('DELETE FROM playlists WHERE id = ?').run(p.id);
    });
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.post('/:id/tracks', authenticate, (req, res, next) => {
  try {
    const p = own(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ error: 'That playlist does not exist.' });
    const trackId = String(req.body.trackId || '');
    const db = getDb();
    if (!db.prepare(`SELECT id FROM tracks WHERE id = ? AND ${VISIBLE}`).get(trackId, req.user.id)) {
      return res.status(404).json({ error: 'That track does not exist.' });
    }
    if (db.prepare('SELECT 1 FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?').get(p.id, trackId)) {
      return res.json({ success: true, already: true });
    }
    const n = db.prepare('SELECT COUNT(*) AS c, COALESCE(MAX(position), -1) AS m FROM playlist_tracks WHERE playlist_id = ?').get(p.id);
    if (n.c >= MAX_TRACKS) return res.status(400).json({ error: `A playlist can hold up to ${MAX_TRACKS} tracks.` });
    db.prepare('INSERT INTO playlist_tracks (playlist_id, track_id, position) VALUES (?, ?, ?)').run(p.id, trackId, n.m + 1);
    res.status(201).json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/:id/tracks/:trackId', authenticate, (req, res, next) => {
  try {
    const p = own(req.params.id, req.user.id);
    if (!p) return res.status(404).json({ error: 'That playlist does not exist.' });
    getDb().prepare('DELETE FROM playlist_tracks WHERE playlist_id = ? AND track_id = ?').run(p.id, req.params.trackId);
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
