/**
 * Backend half of the edge guard, adapted to CommonJS from the platform
 * template (backend-snippets/node/edge-guard.js). The Cloudflare Worker in
 * front of this app adds x-edge-secret and x-client-ip; anything that did
 * not come through it is refused, except /healthz and /api/status.
 *
 * Environment: EDGE_SECRET (required when the guard is on), KILL_SWITCH=1,
 * RATE_LIMIT_PER_MIN (default 240), MAX_BODY_BYTES (default 65536).
 */
const { createHash, timingSafeEqual } = require('crypto');

const sha256 = (v) => createHash('sha256').update(v).digest();

function secretMatches(given, expected) {
  if (!given || !expected) return false;
  return timingSafeEqual(sha256(given), sha256(expected));
}

function createGuard(options = {}) {
  const env = process.env;
  const edgeSecret = options.edgeSecret ?? env.EDGE_SECRET ?? '';
  const killSwitch = options.killSwitch ?? env.KILL_SWITCH === '1';
  const ratePerMinute = options.ratePerMinute ?? Number(env.RATE_LIMIT_PER_MIN ?? 240);
  const maxBodyBytes = options.maxBodyBytes ?? Number(env.MAX_BODY_BYTES ?? 65536);
  const exempt = new Set(options.exempt ?? ['/healthz', '/api/status']);
  const now = options.now ?? Date.now;
  const windows = new Map();

  function withinRate(address) {
    const t = now();
    const entry = windows.get(address);
    if (!entry || t - entry.start >= 60_000) {
      if (windows.size > 10_000) for (const [k, v] of windows) if (t - v.start >= 60_000) windows.delete(k);
      windows.set(address, { start: t, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= ratePerMinute;
  }

  function check(path, header) {
    if (exempt.has(path)) return null;
    if (!edgeSecret) return { status: 500, error: 'edge_misconfigured' };
    if (!secretMatches(header('x-edge-secret'), edgeSecret)) return { status: 403, error: 'forbidden' };
    if (killSwitch) return { status: 503, error: 'demo_off' };
    const clientIp = header('x-client-ip') || 'unknown';
    if (!withinRate(clientIp)) return { status: 429, error: 'rate_limited' };
    if (Number(header('content-length') ?? 0) > maxBodyBytes) return { status: 413, error: 'body_too_large' };
    return { clientIp };
  }

  return {
    check,
    killSwitch,
    express() {
      return (req, res, next) => {
        const result = check(req.path, (name) => req.get(name));
        if (result && 'error' in result) return res.status(result.status).json({ error: result.error });
        if (result) req.clientIp = result.clientIp;
        next();
      };
    },
  };
}

module.exports = { createGuard, secretMatches };
