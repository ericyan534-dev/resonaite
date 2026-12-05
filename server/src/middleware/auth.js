const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { getDb } = require('../config/database');

function extractToken(req) {
  const header = req.get('Authorization');
  return header && header.startsWith('Bearer ') ? header.slice(7) : null;
}

function verify(token) {
  try {
    const decoded = jwt.verify(token, config.JWT_SECRET);
    const user = getDb().prepare('SELECT id, email, is_guest FROM users WHERE id = ?').get(decoded.id);
    return user ? { id: user.id, email: user.email, isGuest: user.is_guest === 1 } : null;
  } catch {
    return null;
  }
}

/** Requires a valid token for an account that still exists. */
function authenticate(req, res, next) {
  const token = extractToken(req);
  if (!token) return res.status(401).json({ error: 'Sign in to continue.' });
  const user = verify(token);
  if (!user) return res.status(401).json({ error: 'Your sign-in has expired. Sign in again.' });
  req.user = user;
  next();
}

function optionalAuth(req, res, next) {
  const token = extractToken(req);
  req.user = token ? verify(token) : null;
  next();
}

function signToken(user) {
  return jwt.sign({ id: user.id }, config.JWT_SECRET, { expiresIn: config.JWT_EXPIRY });
}

module.exports = { authenticate, optionalAuth, extractToken, signToken };
