/**
 * Resonaite at resonaite.liqianyan.com.
 *   /audio/*  the music library, with byte ranges (src/audio.ts)
 *   /api/*    guarded proxy to the Fly backend (src/guard.ts, the platform template)
 *   /assets/* a built file; one that does not exist is a 404, never the page
 *   anything else is a free static asset and never runs this code
 */
import guard, { Budget, type Env as GuardEnv } from './guard';
import { serveAudio } from './audio';
import { missingAsset, notFound, pageHeaders, wantsPage } from './missing';

export { Budget };

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/audio/')) return serveAudio(request, env);
    const res = await guard.fetch(request, env);
    if (missingAsset(url, res)) return notFound();
    // The app has one page; any other address a person opens shows it.
    if (res.status === 404 && wantsPage(request, url)) return pageHeaders(await env.ASSETS.fetch(new Request(new URL('/', url), request)));
    return res;
  },
} satisfies ExportedHandler<GuardEnv>;
