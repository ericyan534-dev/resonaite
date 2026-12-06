const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../config/database');
const config = require('../config/env');
const { authenticate, signToken } = require('../middleware/auth');
const { createLimiter } = require('../middleware/rateLimit');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const GUEST_DOMAIN = 'guest.resonaite.invalid';
const BCRYPT_COST = 12;

function publicUser(row) {
  const guest = row.is_guest === 1;
  return {
    id: row.id,
    email: guest ? null : row.email,
    displayName: row.display_name,
    theme: row.theme,
    isGuest: guest,
    createdAt: row.created_at,
  };
}

function loadUser(id) {
  return getDb().prepare(
    'SELECT id, email, display_name, theme, mood, preferences_json, is_guest, created_at FROM users WHERE id = ?',
  ).get(id);
}

function validateCredentials(email, password) {
  if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
    return 'Enter an email address and a password.';
  }
  if (email.length > 200 || !EMAIL.test(email)) return 'That email address does not look right.';
  if (password.length < 8) return 'Use a password of at least 8 characters.';
  if (password.length > 200) return 'That password is too long.';
  return null;
}

function cleanName(name, fallback) {
  const n = typeof name === 'string' ? name.trim().slice(0, 60) : '';
  return n || fallback;
}

function createAuthRouter() {
  const router = express.Router();
  const authLimit = createLimiter({ limit: config.AUTH_PER_HOUR, windowMs: 3_600_000 }).middleware();
  const guestLimit = createLimiter({ limit: config.GUEST_PER_HOUR, windowMs: 3_600_000 }).middleware();

  router.post('/register', authLimit, async (req, res, next) => {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const { password } = req.body;
      const problem = validateCredentials(email, password);
      if (problem) return res.status(400).json({ error: problem });
      const db = getDb();
      if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
        return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
      }
      const id = uuidv4();
      const hash = await bcrypt.hash(password, BCRYPT_COST);
      db.prepare(
        'INSERT INTO users (id, email, password_hash, display_name, theme, preferences_json, is_guest, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
      ).run(id, email, hash, cleanName(req.body.displayName, email.split('@')[0]), 'forest', '{}', new Date().toISOString());
      res.status(201).json({ token: signToken({ id }), user: publicUser(loadUser(id)) });
    } catch (err) { next(err); }
  });

  router.post('/login', authLimit, async (req, res, next) => {
    try {
      const email = String(req.body.email || '').trim().toLowerCase();
      const { password } = req.body;
      if (!email || typeof password !== 'string' || !password) {
        return res.status(400).json({ error: 'Enter your email address and password.' });
      }
      const row = getDb().prepare('SELECT id, password_hash, is_guest FROM users WHERE email = ?').get(email);
      const ok = row && row.is_guest !== 1 && await bcrypt.compare(password, row.password_hash);
      if (!ok) return res.status(401).json({ error: 'That email and password do not match an account.' });
      res.json({ token: signToken({ id: row.id }), user: publicUser(loadUser(row.id)) });
    } catch (err) { next(err); }
  });

  /**
   * One click into the app: a real account with a random identity and no
   * password anyone knows. It keeps library, playlists and sessions like any
   * other account, and can be saved later with an email and password.
   */
  router.post('/guest', guestLimit, async (req, res, next) => {
    try {
      const id = uuidv4();
      const email = `${id}@${GUEST_DOMAIN}`;
      const hash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 8);
      getDb().prepare(
        'INSERT INTO users (id, email, password_hash, display_name, theme, preferences_json, is_guest, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      ).run(id, email, hash, 'Guest', 'forest', '{}', new Date().toISOString());
      res.status(201).json({ token: signToken({ id }), user: publicUser(loadUser(id)) });
    } catch (err) { next(err); }
  });

  /** Turn the guest account in use into a normal one, keeping everything in it. */
  router.post('/claim', authLimit, authenticate, async (req, res, next) => {
    try {
      if (!req.user.isGuest) return res.status(400).json({ error: 'This account already has an email address.' });
      const email = String(req.body.email || '').trim().toLowerCase();
      const problem = validateCredentials(email, req.body.password);
      if (problem) return res.status(400).json({ error: problem });
      const db = getDb();
      if (db.prepare('SELECT id FROM users WHERE email = ?').get(email)) {
        return res.status(409).json({ error: 'An account with that email already exists.' });
      }
      const hash = await bcrypt.hash(req.body.password, BCRYPT_COST);
      db.prepare(
        'UPDATE users SET email = ?, password_hash = ?, display_name = ?, is_guest = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
      ).run(email, hash, cleanName(req.body.displayName, email.split('@')[0]), req.user.id);
      res.json({ token: signToken({ id: req.user.id }), user: publicUser(loadUser(req.user.id)) });
    } catch (err) { next(err); }
  });

  router.get('/me', authenticate, (req, res) => {
    res.json(publicUser(loadUser(req.user.id)));
  });

  router.post('/change-password', authLimit, authenticate, async (req, res, next) => {
    try {
      if (req.user.isGuest) return res.status(400).json({ error: 'Save this guest account with an email address first.' });
      const { currentPassword, newPassword } = req.body;
      if (typeof newPassword !== 'string' || newPassword.length < 8) {
        return res.status(400).json({ error: 'Use a new password of at least 8 characters.' });
      }
      const db = getDb();
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
      if (typeof currentPassword !== 'string' || !(await bcrypt.compare(currentPassword, row.password_hash))) {
        return res.status(401).json({ error: 'The current password is not right.' });
      }
      db.prepare('UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
        .run(await bcrypt.hash(newPassword, BCRYPT_COST), req.user.id);
      res.json({ success: true });
    } catch (err) { next(err); }
  });

  return router;
}

module.exports = { createAuthRouter, publicUser, GUEST_DOMAIN };
