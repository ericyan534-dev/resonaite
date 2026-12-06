const express = require('express');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { trackOut, COLUMNS } = require('./tracks');

const router = express.Router();

const albumOut = (a) => ({
  id: a.id, title: a.title, description: a.description,
  coverGradient1: a.cover_gradient_1, coverGradient2: a.cover_gradient_2,
  moodCategory: a.mood_category, trackCount: a.track_count,
});

router.get('/', authenticate, (req, res, next) => {
  try {
    res.json({ albums: getDb().prepare('SELECT * FROM albums ORDER BY sort_order ASC').all().map(albumOut) });
  } catch (err) { next(err); }
});

router.get('/:id', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    const album = db.prepare('SELECT * FROM albums WHERE id = ?').get(req.params.id);
    if (!album) return res.status(404).json({ error: 'That album does not exist.' });
    const tracks = db.prepare(`SELECT ${COLUMNS} FROM tracks WHERE album_id = ? ORDER BY sort_order ASC`).all(album.id);
    res.json({ ...albumOut(album), tracks: tracks.map((t) => trackOut(t, req.user.id)) });
  } catch (err) { next(err); }
});

module.exports = router;
