const API_URL = 'https://api.cricapi.com/v1/currentMatches';
const CACHE_SECONDS = 900;

const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
});

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/matches') {
      if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405, { allow: 'GET' });
      if (!env.CRICKETDATA_API_KEY) {
        return json({ error: 'Live scores need a Cricket Data API key. Set CRICKETDATA_API_KEY as a Worker secret.' }, 503);
      }

      const upstreamUrl = new URL(API_URL);
      upstreamUrl.searchParams.set('apikey', env.CRICKETDATA_API_KEY);
      upstreamUrl.searchParams.set('offset', '0');
      try {
        const upstream = await fetch(upstreamUrl, {
          headers: { accept: 'application/json' },
          cf: { cacheEverything: true, cacheTtl: CACHE_SECONDS },
        });
        if (!upstream.ok) return json({ error: `Cricket Data returned HTTP ${upstream.status}.` }, 502);
        const payload = await upstream.json();
        if (payload.status !== 'success' || !Array.isArray(payload.data)) {
          return json({ error: payload.reason || payload.message || 'The cricket data provider returned an unexpected response.' }, 502);
        }
        return json({ matches: payload.data, fetchedAt: new Date().toISOString() }, 200, {
          'cache-control': `public, max-age=0, s-maxage=${CACHE_SECONDS}, stale-while-revalidate=60`,
        });
      } catch {
        return json({ error: 'Could not reach the cricket score provider. Please try again.' }, 502);
      }
    }
    return env.ASSETS.fetch(request);
  },
};

