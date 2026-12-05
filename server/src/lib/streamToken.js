/**
 * Audio elements cannot send an Authorization header, so a generated track
 * is played through a signed URL: HMAC(track, user, expiry) with the server's
 * secret. The URL works for its owner's session for STREAM_TTL seconds.
 */
const crypto = require('crypto');
const config = require('../config/env');

const STREAM_TTL = 6 * 3600;

function sign(trackId, userId, exp) {
  return crypto.createHmac('sha256', config.JWT_SECRET).update(`${trackId}.${userId}.${exp}`).digest('base64url');
}

function streamUrl(trackId, userId, now = Date.now()) {
  const exp = Math.floor(now / 1000) + STREAM_TTL;
  return `/api/tracks/${trackId}/stream?u=${encodeURIComponent(userId)}&exp=${exp}&sig=${sign(trackId, userId, exp)}`;
}

/** Returns the user id the URL was issued to, or null. */
function verifyStream(trackId, query, now = Date.now()) {
  const { u, exp, sig } = query;
  if (typeof u !== 'string' || typeof sig !== 'string' || !/^\d+$/.test(String(exp))) return null;
  if (Number(exp) < Math.floor(now / 1000)) return null;
  const expected = Buffer.from(sign(trackId, u, Number(exp)));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  return u;
}

module.exports = { streamUrl, verifyStream, STREAM_TTL };
