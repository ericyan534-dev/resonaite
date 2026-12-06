/**
 * SQLite through sql.js (WASM), held in memory and written to a file after
 * every change. The file is written to a temporary name and renamed, so a
 * crash mid-write cannot leave a truncated database.
 */
const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

let db = null;

function bind(stmt, params) {
  if (params.length === 1 && params[0] && typeof params[0] === 'object' && !Array.isArray(params[0])) {
    stmt.bind(params[0]);
  } else if (params.length > 0) {
    stmt.bind(params);
  }
}

class DatabaseWrapper {
  constructor(sqlDb, filePath) {
    this._db = sqlDb;
    this._path = filePath;
    this._batch = 0;
    this._dirty = false;
  }

  exec(sql) {
    this._db.run(sql);
    this._save();
  }

  prepare(sql) {
    const self = this;
    return {
      run(...params) {
        const stmt = self._db.prepare(sql);
        bind(stmt, params);
        stmt.step();
        stmt.free();
        const changes = self._db.getRowsModified();
        self._save();
        return { changes };
      },
      get(...params) {
        const stmt = self._db.prepare(sql);
        bind(stmt, params);
        const row = stmt.step() ? stmt.getAsObject() : undefined;
        stmt.free();
        return row;
      },
      all(...params) {
        const rows = [];
        const stmt = self._db.prepare(sql);
        bind(stmt, params);
        while (stmt.step()) rows.push(stmt.getAsObject());
        stmt.free();
        return rows;
      },
    };
  }

  /** Run fn with one write to disk at the end instead of one per statement. */
  transaction(fn) {
    this._batch += 1;
    this._db.run('BEGIN');
    try {
      const out = fn();
      this._db.run('COMMIT');
      return out;
    } catch (err) {
      this._db.run('ROLLBACK');
      throw err;
    } finally {
      this._batch -= 1;
      this._save();
    }
  }

  _save() {
    if (!this._path) return;
    if (this._batch > 0) { this._dirty = true; return; }
    const tmp = `${this._path}.tmp`;
    fs.writeFileSync(tmp, Buffer.from(this._db.export()));
    fs.renameSync(tmp, this._path);
    this._dirty = false;
  }

  close() {
    this._save();
    this._db.close();
  }
}

/** Columns added after the first schema; applied when missing. */
const MIGRATIONS = [
  ['users', 'is_guest', 'INTEGER DEFAULT 0'],
  ['albums', 'sort_order', 'INTEGER DEFAULT 0'],
  ['tracks', 'stream_url', 'TEXT'],
  ['tracks', 'sort_order', 'INTEGER DEFAULT 0'],
  ['generation_jobs', 'submitted', 'INTEGER DEFAULT 0'],
  ['generation_jobs', 'provider_task_id', 'TEXT'],
  ['sessions', 'rounds_completed', 'INTEGER'],
  ['sessions', 'rings_json', 'TEXT'],
  ['sessions', 'trace_json', 'TEXT'],
];

function migrate(wrapper) {
  for (const [table, column, type] of MIGRATIONS) {
    const cols = wrapper.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
    if (!cols.includes(column)) wrapper.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  }
  // Generated tracks are credited to the app's Create page, not to a vendor.
  wrapper.exec("UPDATE tracks SET artist = 'Made in Create' WHERE source = 'generated' AND artist <> 'Made in Create'");
}

/**
 * @param {object} [options]
 * @param {string} [options.file] Database file; empty keeps it in memory only (tests).
 */
async function initDatabase(options = {}) {
  const SQL = await initSqlJs();
  const file = options.file !== undefined
    ? options.file
    : (process.env.DATABASE_PATH || path.join(__dirname, '../../db/resonaite.db'));

  let sqlDb = null;
  if (file) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (fs.existsSync(file) && fs.statSync(file).size > 0) {
      sqlDb = new SQL.Database(fs.readFileSync(file));
    }
  }
  db = new DatabaseWrapper(sqlDb || new SQL.Database(), file || null);

  const schema = fs.readFileSync(path.join(__dirname, '../../db/schema.sql'), 'utf8');
  db.transaction(() => db._db.exec(schema));
  migrate(db);
  return db;
}

function getDb() {
  if (!db) throw new Error('Database not initialized. Call initDatabase() first.');
  return db;
}

module.exports = { initDatabase, getDb };
