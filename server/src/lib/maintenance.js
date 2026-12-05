const { getDb } = require('../config/database');
const { deleteAccount } = require('./accounts');

/** Guest accounts are kept for 30 days after they were made, then removed with their data. */
const GUEST_DAYS = 30;

function pruneGuests(now = Date.now()) {
  const db = getDb();
  const cutoff = new Date(now - GUEST_DAYS * 86_400_000).toISOString();
  const old = db.prepare('SELECT id FROM users WHERE is_guest = 1 AND created_at < ?').all(cutoff);
  for (const u of old) deleteAccount(db, u.id);
  return old.length;
}

module.exports = { pruneGuests, GUEST_DAYS };
