const express = require('express');
const { getDb } = require('../config/database');
const { authenticate } = require('../middleware/auth');
const { publicUser } = require('./auth');
const { deleteAccount } = require('../lib/accounts');

const THEMES = ['forest', 'ocean', 'mountain', 'desert'];
const MOODS = ['energized', 'focused', 'calm', 'tired', 'stressed', 'neutral'];

const router = express.Router();

router.patch('/me', authenticate, (req, res, next) => {
  try {
    const { displayName, theme, mood } = req.body;
    const updates = [];
    const params = [];
    if (displayName !== undefined) {
      const name = String(displayName).trim().slice(0, 60);
      if (!name) return res.status(400).json({ error: 'A name cannot be empty.' });
      updates.push('display_name = ?'); params.push(name);
    }
    if (theme !== undefined) {
      if (!THEMES.includes(theme)) return res.status(400).json({ error: 'Unknown theme.' });
      updates.push('theme = ?'); params.push(theme);
    }
    if (mood !== undefined) {
      if (mood !== null && !MOODS.includes(mood)) return res.status(400).json({ error: 'Unknown mood.' });
      updates.push('mood = ?'); params.push(mood);
    }
    if (!updates.length) return res.status(400).json({ error: 'Nothing to update.' });
    const db = getDb();
    db.prepare(`UPDATE users SET ${updates.join(', ')}, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(...params, req.user.id);
    res.json(publicUser(db.prepare('SELECT id, email, display_name, theme, is_guest, created_at FROM users WHERE id = ?').get(req.user.id)));
  } catch (err) { next(err); }
});

/** Delete the account and everything that belongs to it. */
router.delete('/me', authenticate, (req, res, next) => {
  try {
    deleteAccount(getDb(), req.user.id);
    res.json({ success: true });
  } catch (err) { next(err); }
});

module.exports = { router, THEMES, MOODS };
