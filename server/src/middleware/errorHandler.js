/**
 * JSON errors. Internal messages are shown only in development; production
 * clients get a generic sentence, and logs carry no request content.
 */
function errorHandler(err, req, res, _next) {
  const status = err.status || err.statusCode || 500;
  const dev = process.env.NODE_ENV === 'development';
  if (status >= 500) console.error(`[error] ${req.method} ${req.baseUrl || ''} ${status}: ${err.message}`);
  const expose = status < 500 || dev;
  res.status(status).json({ error: expose ? err.message : 'Something went wrong on the server. Try again in a moment.' });
}

module.exports = errorHandler;
