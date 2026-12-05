const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const config = require('./config/env');
const { initDatabase, getDb } = require('./config/database');
const { seedLibrary } = require('./lib/library');
const { libraryManifest } = require('./lib/paths');
const { pruneGuests } = require('./lib/maintenance');
const { resumeJobs } = require('./routes/generate');
const { createApp } = require('./app');

async function start() {
  await initDatabase();
  const n = seedLibrary(getDb(), libraryManifest());
  console.log(`[start] library: ${n} tracks`);
  pruneGuests();
  setInterval(pruneGuests, 6 * 3600_000).unref();
  resumeJobs();
  const app = createApp();
  app.listen(config.PORT, () => console.log(`[start] Resonaite API on port ${config.PORT} (${config.NODE_ENV})`));
}

start().catch((err) => {
  console.error('[start] failed:', err.message);
  process.exit(1);
});
