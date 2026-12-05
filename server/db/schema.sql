-- Resonaite database schema (SQLite through sql.js).
-- Columns added after the first release are applied as migrations in
-- src/config/database.js, so existing databases keep working.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  display_name TEXT,
  theme TEXT DEFAULT 'forest',
  mood TEXT,
  preferences_json TEXT DEFAULT '{}',
  is_guest INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS albums (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  cover_gradient_1 TEXT,
  cover_gradient_2 TEXT,
  mood_category TEXT,
  track_count INTEGER DEFAULT 0,
  sort_order INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Library tracks have created_by NULL and are visible to everyone. Generated
-- tracks belong to the account that made them and are visible only to it.
CREATE TABLE IF NOT EXISTS tracks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  artist TEXT,
  description TEXT,
  duration_seconds REAL,
  bpm INTEGER,
  mood_category TEXT,
  source TEXT DEFAULT 'library',
  file_path TEXT NOT NULL,
  stream_url TEXT,
  cover_gradient_1 TEXT,
  cover_gradient_2 TEXT,
  album_id TEXT,
  metadata_json TEXT DEFAULT '{}',
  sort_order INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  created_by TEXT,
  FOREIGN KEY (album_id) REFERENCES albums(id),
  FOREIGN KEY (created_by) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS user_library (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  last_played DATETIME,
  play_count INTEGER DEFAULT 0,
  position_seconds REAL DEFAULT 0,
  liked INTEGER DEFAULT 0,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (track_id) REFERENCES tracks(id),
  UNIQUE (user_id, track_id)
);

CREATE TABLE IF NOT EXISTS playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS playlist_tracks (
  playlist_id TEXT NOT NULL,
  track_id TEXT NOT NULL,
  position INTEGER NOT NULL,
  added_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (playlist_id, track_id),
  FOREIGN KEY (playlist_id) REFERENCES playlists(id),
  FOREIGN KEY (track_id) REFERENCES tracks(id)
);

-- The visitor's own words are never stored: a job keeps only the title and
-- style tags the prompt was turned into, which the account sees on its track.
CREATE TABLE IF NOT EXISTS generation_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  prompt TEXT NOT NULL DEFAULT '',
  mode TEXT DEFAULT 'simple',
  params_json TEXT DEFAULT '{}',
  status TEXT DEFAULT 'pending',
  submitted INTEGER DEFAULT 0,
  provider_task_id TEXT,
  result_track_id TEXT,
  error_message TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  completed_at DATETIME,
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (result_track_id) REFERENCES tracks(id)
);

-- duration_seconds is time actually spent in the session, measured by the
-- client and capped on the server at the wall-clock time since started_at.
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  track_id TEXT,
  preset_name TEXT,
  started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  ended_at DATETIME,
  duration_seconds INTEGER,
  rounds_completed INTEGER,
  rings_json TEXT,
  mood_before TEXT,
  mood_after TEXT,
  notes TEXT,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE INDEX IF NOT EXISTS idx_tracks_album ON tracks(album_id);
CREATE INDEX IF NOT EXISTS idx_tracks_mood ON tracks(mood_category);
CREATE INDEX IF NOT EXISTS idx_tracks_owner ON tracks(created_by);
CREATE INDEX IF NOT EXISTS idx_user_library_user ON user_library(user_id);
CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists(user_id);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_user ON generation_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_generation_jobs_status ON generation_jobs(status);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
