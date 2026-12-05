/**
 * Resonaite edge: static assets, plus byte-range support for /audio/*.
 *
 * Workers Static Assets answer a Range request with the whole file and
 * status 200. Safari will not play media served that way and seeking is
 * unreliable elsewhere, so only /audio/* runs this code (run_worker_first);
 * every other path is a plain static asset that never reaches it.
 */
import { parseRange, sliceStream } from './range';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }
    const plain = new Request(req.url, { method: req.method, headers: { 'Accept-Encoding': 'identity' } });
    const asset = await env.ASSETS.fetch(plain);
    if (!asset.ok || !asset.body) return asset;

    const headers = new Headers(asset.headers);
    headers.set('Accept-Ranges', 'bytes');
    headers.delete('Content-Encoding');
    // The assets binding streams without a Content-Length, so a range
    // request reads the file (at most 25 MiB) to learn its size.
    const declared = Number(asset.headers.get('Content-Length') || NaN);
    const wantsRange = req.headers.has('Range');
    let body: ReadableStream<Uint8Array> | ArrayBuffer = asset.body;
    let size = declared;
    if (!Number.isFinite(size) && wantsRange) {
      body = await asset.arrayBuffer();
      size = body.byteLength;
    }
    if (!Number.isFinite(size) || size <= 0) return new Response(asset.body, { status: 200, headers });

    const range = parseRange(req.headers.get('Range'), size);
    if (range === null) {
      headers.set('Content-Length', String(size));
      return new Response(req.method === 'HEAD' ? null : body, { status: 200, headers });
    }
    if (range === 'unsatisfiable') {
      if (!(body instanceof ArrayBuffer)) await body.cancel();
      headers.set('Content-Range', `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set('Content-Range', `bytes ${range.start}-${range.end}/${size}`);
    headers.set('Content-Length', String(range.end - range.start + 1));
    if (req.method === 'HEAD') {
      if (!(body instanceof ArrayBuffer)) await body.cancel();
      return new Response(null, { status: 206, headers });
    }
    const part = body instanceof ArrayBuffer
      ? body.slice(range.start, range.end + 1)
      : sliceStream(body, range.start, range.end);
    return new Response(part, { status: 206, headers });
  },
};
