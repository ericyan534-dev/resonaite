/**
 * The Resonaite API. In production it sits behind the Cloudflare Worker at
 * resonaite.liqianyan.com, which serves the front end and the music library
 * as static files and forwards /api/* here with x-edge-secret.
 */
const express = require('express');
const config = require('./config/env');
const { createGuard } = require('./middleware/edgeGuard');
const { createAuthRouter } = require('./routes/auth');
const { router: trackRoutes } = require('./routes/tracks');
const albumRoutes = require('./routes/albums');
const libraryRoutes = require('./routes/library');
const playlistRoutes = require('./routes/playlists');
const { router: userRoutes } = require('./routes/users');
const sessionRoutes = require('./routes/sessions');
const { createGenerateRouter, usage } = require('./routes/generate');
const errorHandler = require('./middleware/errorHandler');

const VERSION = process.env.APP_VERSION || 'dev';

/**
 * @param {object} [options]
 * @param {boolean} [options.edgeGuard] Require x-edge-secret (default: on in production).
 * @param {object} [options.generateDeps] Fetch and sleep, injectable for tests.
 */
function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', false);
  const guardOn = options.edgeGuard ?? config.isProduction();
  const guard = createGuard(options.guard || {});

  app.use(express.json({ limit: '64kb' }));

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/api/status', (req, res) => {
    const u = usage('-');
    res.json({
      ok: true,
      version: VERSION,
      mode: guard.killSwitch ? 'off' : 'live',
      generation: { enabled: u.enabled, perAccountPerDay: u.perAccount, globalRemainingToday: u.globalRemaining },
      checkedAt: new Date().toISOString(),
    });
  });

  if (guardOn) app.use(guard.express());
  else app.use((req, res, next) => { req.clientIp = req.socket.remoteAddress || 'local'; next(); });

  app.use('/api/auth', createAuthRouter());
  app.use('/api/tracks', trackRoutes);
  app.use('/api/albums', albumRoutes);
  app.use('/api/library', libraryRoutes);
  app.use('/api/playlists', playlistRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/generate', createGenerateRouter(options.generateDeps));

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
