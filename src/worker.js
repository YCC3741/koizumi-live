import { refresh, readStatus } from './status.js';

const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };

export default {
  async scheduled(_event, env) {
    await refresh(env.DB);
  },

  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/api/status') {
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'GET') {
      return new Response(null, { status: 405, headers: { Allow: 'GET' } });
    }
    try {
      return Response.json(await readStatus(env.DB), { headers });
    } catch {
      return Response.json({ state: 'unknown' }, { status: 503, headers });
    }
  },
};
