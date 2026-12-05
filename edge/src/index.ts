/**
 * Resonaite at resonaite.liqianyan.com.
 *   /audio/*  the music library, with byte ranges (src/audio.ts)
 *   /api/*    guarded proxy to the Fly backend (src/guard.ts, the platform template)
 *   anything else is a free static asset and never runs this code
 */
import guard, { Budget, type Env as GuardEnv } from './guard';
import { serveAudio } from './audio';

export { Budget };

export default {
  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/audio/')) return serveAudio(request, env);
    return guard.fetch(request, env);
  },
} satisfies ExportedHandler<GuardEnv>;
