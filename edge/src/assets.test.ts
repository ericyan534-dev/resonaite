import { describe, expect, it } from 'vitest';
import { missingAsset, notFound, pageHeaders, wantsPage } from './missing';

const html = new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } });
const css = new Response('body{}', { headers: { 'content-type': 'text/css' } });

describe('missing build files', () => {
  it('turns the page served in place of a missing /assets/ file into a 404 nothing caches', () => {
    expect(missingAsset(new URL('https://x.test/assets/index-old.css'), html)).toBe(true);
    const r = notFound();
    expect(r.status).toBe(404);
    expect(r.headers.get('cache-control')).toBe('no-store');
  });
  it('leaves real files and pages alone', () => {
    expect(missingAsset(new URL('https://x.test/assets/index-new.css'), css)).toBe(false);
    expect(missingAsset(new URL('https://x.test/library'), html)).toBe(false);
  });

  it('still shows the page for any other address opened in the browser', () => {
    const nav = new Request('https://x.test/library', { headers: { accept: 'text/html' } });
    expect(wantsPage(nav, new URL(nav.url))).toBe(true);
    const file = new Request('https://x.test/assets/x.css', { headers: { accept: 'text/css' } });
    expect(wantsPage(file, new URL(file.url))).toBe(false);
  });

  it('sends the page with a charset, and leaves it open to the edge analytics beacon', () => {
    const r = pageHeaders(new Response('<!doctype html>', { headers: { 'content-type': 'text/html', 'cache-control': 'public, max-age=0' } }));
    expect(r.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(r.headers.get('cache-control')).toBe('public, max-age=0, must-revalidate');
    expect(r.headers.get('cache-control')).not.toContain('no-transform');
  });
});
