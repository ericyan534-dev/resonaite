/** Fetch wrapper: adds the token, and turns failures into errors with a sentence a person can act on. */
export const TOKEN_KEY = 'resonaite_token';

export async function api(path, options = {}) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res;
  try {
    res = await fetch(path, { ...options, headers });
  } catch {
    throw new ApiError('The server could not be reached. Check your connection and try again.', 0);
  }
  if (res.status === 401) localStorage.removeItem(TOKEN_KEY);
  return res;
}

/**
 * A request that outlives the page (closing the tab, leaving the site):
 * fire and forget, with the token, kept alive by the browser.
 */
export function apiKeepalive(path, method, body) {
  const token = localStorage.getItem(TOKEN_KEY);
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  try { void fetch(path, { method, headers, body: JSON.stringify(body), keepalive: true }).catch(() => {}); } catch { /* the page is going */ }
}

export class ApiError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/** Codes the edge Worker answers with, in words. */
const EDGE_CODES = {
  rate_limited: 'Too many requests from this address. Wait a few seconds and try again.',
  demo_budget_reached: "Today's request budget for this demo is used up. It resets at 00:00 UTC.",
  demo_off: 'The app is switched off for maintenance right now.',
  backend_unreachable: 'The server is starting up or unreachable. Try again in a few seconds.',
  budget_unavailable: 'The server is starting up or unreachable. Try again in a few seconds.',
};

export function messageFor(body, status) {
  const e = body?.error;
  if (e && EDGE_CODES[e]) return EDGE_CODES[e];
  if (e) return e;
  return status === 429 ? EDGE_CODES.rate_limited : `The server answered ${status}.`;
}

/** api() plus JSON parsing; throws ApiError with the server's message on failure. */
export async function apiJson(path, options = {}) {
  const res = await api(path, options);
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  if (!res.ok) {
    throw new ApiError(messageFor(body, res.status), res.status, body);
  }
  return body;
}
