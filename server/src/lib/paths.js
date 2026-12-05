const path = require('path');
const fs = require('fs');
const config = require('../config/env');

/** Where generated audio is kept: the volume in production, server/uploads/generated locally. */
function generatedDir() {
  const dir = config.GENERATED_DIR || path.join(__dirname, '../../uploads/generated');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** The library manifest the database is seeded from. */
function libraryManifest() {
  return config.LIBRARY_MANIFEST || path.join(__dirname, '../../../client/public/tracks.json');
}

module.exports = { generatedDir, libraryManifest };
