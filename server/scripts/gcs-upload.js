#!/usr/bin/env node

/**
 * Resonaite GCS Upload Script
 *
 * Uploads all local audio files to Google Cloud Storage,
 * then updates the database so tracks point to GCS paths.
 *
 * Usage:
 *   node server/scripts/gcs-upload.js              # upload & update DB
 *   node server/scripts/gcs-upload.js --dry-run     # preview only
 *   node server/scripts/gcs-upload.js --list        # list bucket contents
 *
 * Prerequisites:
 *   1. npm install @google-cloud/storage
 *   2. Set GCS_BUCKET and GCS_PROJECT_ID in .env
 *   3. Either:
 *      a. Set GCS_KEY_PATH to service account JSON key, OR
 *      b. Run: gcloud auth application-default login
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Storage } = require('@google-cloud/storage');
const initSqlJs = require('sql.js');

// ── Config ──────────────────────────────────────────
const BUCKET_NAME = process.env.GCS_BUCKET;
const PROJECT_ID = process.env.GCS_PROJECT_ID;
const KEY_PATH = process.env.GCS_KEY_PATH;
const DB_PATH = process.env.DATABASE_PATH || path.join(__dirname, '../db/resonaite.db');

const GCS_PREFIX = 'tracks/';  // all audio goes under tracks/ in the bucket

// ── CLI args ────────────────────────────────────────
const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const LIST_ONLY = args.includes('--list');

// ── Init GCS ────────────────────────────────────────
function initStorage() {
  const opts = { projectId: PROJECT_ID };
  if (KEY_PATH && fs.existsSync(KEY_PATH)) {
    opts.keyFilename = KEY_PATH;
    console.log(`Auth: service account key (${KEY_PATH})`);
  } else {
    console.log('Auth: Application Default Credentials');
  }
  return new Storage(opts);
}

// ── List bucket contents ────────────────────────────
async function listBucket() {
  const storage = initStorage();
  const [files] = await storage.bucket(BUCKET_NAME).getFiles({ prefix: GCS_PREFIX });
  console.log(`\nBucket: ${BUCKET_NAME}`);
  console.log(`Prefix: ${GCS_PREFIX}`);
  console.log(`Files:  ${files.length}\n`);
  for (const f of files) {
    const [meta] = await f.getMetadata();
    const sizeMB = (parseInt(meta.size) / 1024 / 1024).toFixed(1);
    console.log(`  ${f.name.padEnd(60)} ${sizeMB} MB  ${meta.contentType}`);
  }
  return files;
}

// ── Upload all tracks ───────────────────────────────
async function uploadAll() {
  if (!BUCKET_NAME || !PROJECT_ID) {
    console.error('ERROR: Set GCS_BUCKET and GCS_PROJECT_ID in .env');
    process.exit(1);
  }

  console.log('═══════════════════════════════════════════');
  console.log('  Resonaite GCS Upload');
  console.log('═══════════════════════════════════════════');
  console.log(`Bucket:   ${BUCKET_NAME}`);
  console.log(`Project:  ${PROJECT_ID}`);
  console.log(`DB:       ${DB_PATH}`);
  console.log(`Dry run:  ${DRY_RUN}`);
  console.log('');

  // Open database
  const SQL = await initSqlJs();
  if (!fs.existsSync(DB_PATH)) {
    console.error('ERROR: Database not found. Run the server first to auto-seed.');
    process.exit(1);
  }
  const buf = fs.readFileSync(DB_PATH);
  const db = new SQL.Database(buf);

  // Get all tracks with local file_path
  const tracks = db.exec('SELECT id, title, file_path, bpm, album_id FROM tracks');
  if (!tracks.length || !tracks[0].values.length) {
    console.log('No tracks in database. Run the server first to auto-seed.');
    process.exit(0);
  }

  const rows = tracks[0].values;
  console.log(`Found ${rows.length} tracks in database\n`);

  const storage = initStorage();
  const bucket = storage.bucket(BUCKET_NAME);

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;
  let updated = 0;

  for (const [id, title, filePath, bpm, albumId] of rows) {
    // Skip if already a GCS path
    if (filePath.startsWith('gcs://') || filePath.startsWith('gs://')) {
      console.log(`  SKIP  ${title} (already in GCS)`);
      skipped++;
      continue;
    }

    // Resolve local path
    let localPath = filePath;
    if (!path.isAbsolute(localPath)) {
      localPath = path.join(__dirname, '..', localPath);
    }

    if (!fs.existsSync(localPath)) {
      console.log(`  MISS  ${title} — file not found: ${localPath}`);
      failed++;
      continue;
    }

    // Build GCS destination: tracks/<filename>
    const filename = path.basename(localPath);
    const gcsPath = GCS_PREFIX + filename;

    if (DRY_RUN) {
      console.log(`  PLAN  ${title}`);
      console.log(`        ${localPath}`);
      console.log(`        → gs://${BUCKET_NAME}/${gcsPath}`);
      uploaded++;
      continue;
    }

    // Check if already exists in bucket
    const file = bucket.file(gcsPath);
    const [exists] = await file.exists();
    if (exists) {
      console.log(`  EXISTS ${title} (already uploaded, updating DB)`);
    } else {
      // Upload
      process.stdout.write(`  UP    ${title}... `);
      const ext = path.extname(filename).toLowerCase();
      const contentType = ext === '.wav' ? 'audio/wav' : ext === '.ogg' ? 'audio/ogg' : 'audio/mpeg';

      await bucket.upload(localPath, {
        destination: gcsPath,
        metadata: {
          contentType,
          metadata: {
            trackId: id,
            bpm: String(bpm),
            albumId: albumId || '',
          },
        },
      });
      console.log('done');
      uploaded++;
    }

    // Update database to point to GCS path
    const newPath = `gcs://${gcsPath}`;
    db.run('UPDATE tracks SET file_path = ? WHERE id = ?', [newPath, id]);
    updated++;
  }

  // Save updated database
  if (!DRY_RUN && updated > 0) {
    const data = db.export();
    fs.writeFileSync(DB_PATH, Buffer.from(data));
    console.log(`\nDatabase updated (${updated} tracks now point to GCS)`);
  }

  db.close();

  console.log('\n═══════════════════════════════════════════');
  console.log(`  Upload:  ${uploaded} files`);
  console.log(`  Skipped: ${skipped} (already GCS)`);
  console.log(`  Failed:  ${failed}`);
  console.log(`  DB rows: ${updated} updated`);
  console.log('═══════════════════════════════════════════\n');
}

// ── Main ────────────────────────────────────────────
async function main() {
  try {
    if (LIST_ONLY) {
      await listBucket();
    } else {
      await uploadAll();
    }
  } catch (err) {
    console.error('\nFATAL:', err.message);
    if (err.message.includes('Could not load the default credentials')) {
      console.error('\nFix: Run one of these:');
      console.error('  1. gcloud auth application-default login');
      console.error('  2. Set GCS_KEY_PATH in .env to your service account JSON key');
    }
    process.exit(1);
  }
}

main();
