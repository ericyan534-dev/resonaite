const fs = require('fs');
const path = require('path');
const { generatedDir } = require('./paths');

/** Delete an account with its library, playlists, sessions, jobs and generated audio. */
function deleteAccount(db, id) {
  const files = db.prepare('SELECT file_path FROM tracks WHERE created_by = ?').all(id).map((r) => r.file_path);
  db.transaction(() => {
    db.prepare('DELETE FROM playlist_tracks WHERE playlist_id IN (SELECT id FROM playlists WHERE user_id = ?)').run(id);
    db.prepare('DELETE FROM playlists WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM playlist_tracks WHERE track_id IN (SELECT id FROM tracks WHERE created_by = ?)').run(id);
    db.prepare('DELETE FROM user_library WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM user_library WHERE track_id IN (SELECT id FROM tracks WHERE created_by = ?)').run(id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM generation_jobs WHERE user_id = ?').run(id);
    db.prepare('DELETE FROM tracks WHERE created_by = ?').run(id);
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
  });
  for (const f of files) {
    try { fs.unlinkSync(path.join(generatedDir(), path.basename(f))); } catch { /* already gone */ }
  }
}

module.exports = { deleteAccount };
