/**
 * Environment configuration. Every value the server reads comes from here.
 */
const crypto = require('crypto');

const NODE_ENV = process.env.NODE_ENV || 'development';
const int = (name, fallback) => {
  const v = Number.parseInt(process.env[name] ?? '', 10);
  return Number.isFinite(v) ? v : fallback;
};

// Never fall back to a fixed signing key: this file is public, so a default
// secret would let anyone forge tokens. Production refuses to start without
// JWT_SECRET; development gets a random key per process.
function requireJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (NODE_ENV === 'production') {
    throw new Error('JWT_SECRET is not set. Refusing to start in production without it.');
  }
  return crypto.randomBytes(32).toString('hex');
}

module.exports = {
  PORT: process.env.PORT || 4560,
  NODE_ENV,

  JWT_SECRET: requireJwtSecret(),
  JWT_EXPIRY: process.env.JWT_EXPIRY || '30d',

  // SQLite file (sql.js). On Fly this lives on the mounted volume.
  DATABASE_PATH: process.env.DATABASE_PATH || '',
  // Generated audio downloaded from the provider.
  GENERATED_DIR: process.env.GENERATED_DIR || '',
  // The library manifest (tracks.json) the database is seeded from.
  LIBRARY_MANIFEST: process.env.LIBRARY_MANIFEST || '',

  // Suno through api.kie.ai, and Gemini for prompt shaping.
  SUNO_API_KEY: process.env.SUNO_API_KEY || '',
  SUNO_MODEL: process.env.SUNO_MODEL || 'V6_MINI',
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || '',
  GEMINI_MODEL: process.env.GEMINI_MODEL || 'gemini-2.5-flash-lite',

  // Generation limits, enforced on the server.
  GEN_PER_ACCOUNT_DAY: int('GEN_PER_ACCOUNT_DAY', 1),
  GEN_GLOBAL_DAY: int('GEN_GLOBAL_DAY', 4),
  GEN_DISABLED: process.env.GEN_DISABLED === '1',
  GEN_PROMPT_MAX: int('GEN_PROMPT_MAX', 400),

  // Per-address limits inside the app (the edge has its own).
  AUTH_PER_HOUR: int('AUTH_PER_HOUR', 30),
  GUEST_PER_HOUR: int('GUEST_PER_HOUR', 10),
  GEN_REQUESTS_PER_HOUR: int('GEN_REQUESTS_PER_HOUR', 6),

  isDevelopment() {
    return this.NODE_ENV === 'development';
  },
  isProduction() {
    return this.NODE_ENV === 'production';
  },
};
