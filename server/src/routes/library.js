const express = require('express');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { trackOut, VISIBLE } = require('./tracks');

const router = express.Router();

router.get('/', authenticate, (req, res, next) => {
  try {
    const rows = getDb().prepare(`
      SELECT t.*, ul.added_at, ul.liked, ul.play_count, ul.last_played
      FROM user_library ul JOIN tracks t ON ul.track_id = t.id
      WHERE ul.user_id = ? ORDER BY ul.added_at DESC
    `).all(req.user.id);
    res.json({
      tracks: rows.map((r) => ({
        track: trackOut(r, req.user.id), addedAt: r.added_at, liked: r.liked === 1,
        playCount: r.play_count, lastPlayed: r.last_played,
      })),
    });
  } catch (err) { next(err); }
});

function canSee(trackId, userId) {
  return getDb().prepare(`SELECT id FROM tracks WHERE id = ? AND ${VISIBLE}`).get(trackId, userId);
}

router.post('/:trackId', authenticate, (req, res, next) => {
  try {
    if (!canSee(req.params.trackId, req.user.id)) return res.status(404).json({ error: 'That track does not exist.' });
    const db = getDb();
    const exists = db.prepare('SELECT id FROM user_library WHERE user_id = ? AND track_id = ?').get(req.user.id, req.params.trackId);
    if (exists) return res.status(200).json({ success: true, trackId: req.params.trackId, already: true });
    db.prepare('INSERT INTO user_library (user_id, track_id) VALUES (?, ?)').run(req.user.id, req.params.trackId);
    res.status(201).json({ success: true, trackId: req.params.trackId });
  } catch (err) { next(err); }
});

/** Like or unlike a track; liking adds it to the library if it is not there yet. */
router.put('/:trackId/like', authenticate, (req, res, next) => {
  try {
    if (!canSee(req.params.trackId, req.user.id)) return res.status(404).json({ error: 'That track does not exist.' });
    const liked = req.body.liked ? 1 : 0;
    const db = getDb();
    const exists = db.prepare('SELECT id FROM user_library WHERE user_id = ? AND track_id = ?').get(req.user.id, req.params.trackId);
    if (exists) db.prepare('UPDATE user_library SET liked = ? WHERE user_id = ? AND track_id = ?').run(liked, req.user.id, req.params.trackId);
    else if (liked) db.prepare('INSERT INTO user_library (user_id, track_id, liked) VALUES (?, ?, 1)').run(req.user.id, req.params.trackId);
    res.json({ success: true, liked: liked === 1 });
  } catch (err) { next(err); }
});

/** Count a play: called once a track has played for a while. */
router.post('/:trackId/play', authenticate, (req, res, next) => {
  try {
    const db = getDb();
    db.prepare('UPDATE user_library SET play_count = play_count + 1, last_played = CURRENT_TIMESTAMP WHERE user_id = ? AND track_id = ?')
      .run(req.user.id, req.params.trackId);
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.delete('/:trackId', authenticate, (req, res, next) => {
  try {
    const result = getDb().prepare('DELETE FROM user_library WHERE user_id = ? AND track_id = ?').run(req.user.id, req.params.trackId);
    if (!result.changes) return res.status(404).json({ error: 'That track is not in your library.' });
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = router;
