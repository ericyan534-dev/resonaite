/**
 * Fixed-window limiter keyed by client address (or any key), held in memory.
 * It is a second line behind the edge: per-address limits that hold even if
 * the edge is bypassed, sized for one app instance.
 */
function createLimiter({ limit, windowMs, now = Date.now, name = 'rate_limited' }) {
  const hits = new Map();
  function take(key) {
    const t = now();
    const entry = hits.get(key);
    if (!entry || t - entry.start >= windowMs) {
      if (hits.size > 10_000) for (const [k, v] of hits) if (t - v.start >= windowMs) hits.delete(k);
      hits.set(key, { start: t, count: 1 });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  }
  function middleware(keyOf = (req) => req.clientIp || req.ip || 'unknown') {
    return (req, res, next) => {
      if (take(keyOf(req))) return next();
      res.set('Retry-After', String(Math.ceil(windowMs / 1000)));
      return res.status(429).json({ error: name === 'rate_limited' ? 'Too many attempts from this address. Try again later.' : name });
    };
  }
  return { take, middleware };
}

module.exports = { createLimiter };
