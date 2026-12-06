/**
 * A hashed build file that is not there (a page from just before a deploy
 * asking for the old stylesheet) must not be answered with the app's page:
 * that answer would be cached for a year as the stylesheet and leave the
 * app unstyled. It gets a plain 404 that nothing keeps.
 */
export function missingAsset(url: URL, res: Response): boolean {
  return url.pathname.startsWith('/assets/') && (res.headers.get('content-type') ?? '').includes('text/html');
}

export function notFound(): Response {
  return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}


/** A person opening an address in the browser (not a script asking for a file). */
export function wantsPage(request: Request, url: URL): boolean {
  return request.method === 'GET' && !url.pathname.startsWith('/assets/') && (request.headers.get('accept') ?? '').includes('text/html');
}

/** The page: a charset on its type, and no-transform so the edge injects nothing the policy would block. */
export function pageHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set('content-type', 'text/html; charset=utf-8');
  out.headers.set('cache-control', 'public, max-age=0, must-revalidate, no-transform');
  return out;
}
