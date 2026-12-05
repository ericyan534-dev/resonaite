/**
 * The shared music library: fifteen CC BY pieces from Wikimedia Commons,
 * described in client/public/tracks.json (built by client/scripts/build_tracks.py)
 * and served as static files at /audio/<id>.m4a. This module seeds the
 * albums and tracks tables from that manifest; running it again updates
 * rows in place.
 */
const fs = require('fs');

// Three albums, one per session mode. The grouping is by character: pieces
// with a steady pulse for Focus, slow pieces for Relax, the quietest for Sleep.
const ALBUMS = [
  {
    id: 'album-focus',
    title: 'Steady Ground',
    mood: 'Focus',
    description: 'Six pieces with a steady pulse and little drama, for long stretches of work.',
    c1: '#1B4332', c2: '#40916C',
    tracks: ['chris-zabriskie-heliograph', 'chris-zabriskie-candlepower', 'chris-zabriskie-cylinder-two',
      'chris-zabriskie-oxygen-garden', 'scott-buckley-snowfall', 'scott-buckley-chasing-daylight'],
  },
  {
    id: 'album-relax',
    title: 'Slow Water',
    mood: 'Relax',
    description: 'Five unhurried pieces of piano, strings and synth pads.',
    c1: '#14303a', c2: '#2d6a6a',
    tracks: ['scott-buckley-petrichor', 'scott-buckley-reverie', 'scott-buckley-solace',
      'kevin-macleod-dream-culture', 'kevin-macleod-windswept'],
  },
  {
    id: 'album-sleep',
    title: 'Low Light',
    mood: 'Sleep',
    description: 'Four of the quietest pieces in the library, for the end of the day.',
    c1: '#0d1b1e', c2: '#2a3f45',
    tracks: ['scott-buckley-sleep', 'scott-buckley-there-is-a-place', 'scott-buckley-undertow', 'kevin-macleod-calmant'],
  },
];

function loadManifest(file) {
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!Array.isArray(raw.tracks)) throw new Error('Library manifest has no tracks array');
  return raw.tracks;
}

/** Tempo is stored only where the beat tracker found a steady beat. */
function steadyTempo(t) {
  return typeof t.pulseClarity === 'number' && t.pulseClarity >= 0.5 ? Math.round(t.tempoBpm) : null;
}

function seedLibrary(db, manifestFile) {
  const tracks = loadManifest(manifestFile);
  const byId = new Map(tracks.map((t) => [t.id, t]));
  db.transaction(() => {
    ALBUMS.forEach((album, ai) => {
      const present = album.tracks.filter((id) => byId.has(id));
      db.prepare(`
        INSERT INTO albums (id, title, description, cover_gradient_1, cover_gradient_2, mood_category, track_count, sort_order)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET title=excluded.title, description=excluded.description,
          cover_gradient_1=excluded.cover_gradient_1, cover_gradient_2=excluded.cover_gradient_2,
          mood_category=excluded.mood_category, track_count=excluded.track_count, sort_order=excluded.sort_order
      `).run(album.id, album.title, album.description, album.c1, album.c2, album.mood, present.length, ai);

      present.forEach((id, ti) => {
        const t = byId.get(id);
        const meta = {
          license: t.license, licenseUrl: t.licenseUrl, sourceUrl: t.sourceUrl,
          dateChecked: t.dateChecked, changes: t.changes,
        };
        db.prepare(`
          INSERT INTO tracks (id, title, artist, duration_seconds, bpm, mood_category, source, file_path, stream_url,
                              cover_gradient_1, cover_gradient_2, album_id, metadata_json, sort_order, created_by)
          VALUES (?, ?, ?, ?, ?, ?, 'library', ?, ?, ?, ?, ?, ?, ?, NULL)
          ON CONFLICT(id) DO UPDATE SET title=excluded.title, artist=excluded.artist,
            duration_seconds=excluded.duration_seconds, bpm=excluded.bpm, mood_category=excluded.mood_category,
            source='library', file_path=excluded.file_path, stream_url=excluded.stream_url,
            cover_gradient_1=excluded.cover_gradient_1, cover_gradient_2=excluded.cover_gradient_2,
            album_id=excluded.album_id, metadata_json=excluded.metadata_json, sort_order=excluded.sort_order
        `).run(id, t.title, t.artist, t.durationSeconds, steadyTempo(t), album.mood, t.file, `/${t.file}`,
          album.c1, album.c2, album.id, JSON.stringify(meta), ai * 100 + ti);
      });
    });
  });
  return tracks.length;
}

module.exports = { seedLibrary, ALBUMS };
