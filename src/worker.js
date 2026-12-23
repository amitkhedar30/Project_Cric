import { DurableObject } from 'cloudflare:workers';
import { listTtl, readFeed, canOpenScorecard, normalise } from './feed.js';
import { SESSION_DAYS } from './game.js';
export { Game } from './game.js';

export class Feed extends DurableObject {
  inflight = new Map();

  async matches() {
    return this.shared('scores', () => readFeed({
      store: this.ctx.storage, env: this.env, key: 'scores', path: 'cricScore',
      map: normalise, ttl: listTtl, limit: 95,
    }));
  }

  async scorecard(id) {
    const list = await this.ctx.storage.get('scores');
    if (!canOpenScorecard(list?.data, id)) return { data: null, error: 'Scorecard not available for this match.' };
    return this.shared(`card:${id}`, () => readFeed({
      store: this.ctx.storage, env: this.env, key: `card:${id}`, path: 'match_scorecard', params: { id },
      ttl: () => 10 * 60_000, limit: 95, cardLimit: 30,
    }));
  }

  // Many visitors arriving at once share a single upstream request.
  shared(key, run) {
    if (!this.inflight.has(key)) this.inflight.set(key, run().finally(() => this.inflight.delete(key)));
    return this.inflight.get(key);
  }
}

export default {
  async scheduled(controller, env) {
    await env.GAME.get(env.GAME.idFromName('global')).settle();
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/game/')) return game(request, env, url.pathname.slice('/api/game/'.length));
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const feed = env.FEED.get(env.FEED.idFromName('global'));
    if (url.pathname === '/api/matches') return json(await feed.matches());
    if (url.pathname === '/api/scorecard') return json(await feed.scorecard(url.searchParams.get('id') || ''));
    return json({ error: 'Not found' }, 404);
  },
};

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

async function game(request, env, action) {
  const stub = env.GAME.get(env.GAME.idFromName('global'));
  const token = request.headers.get('cookie')?.match(/(?:^|;\s*)session=([0-9a-f]{64})/)?.[1] ?? '';
  const ip = request.headers.get('cf-connecting-ip') ?? 'local';
  const post = request.method === 'POST';
  // Requiring JSON stops other sites' plain forms from acting for a signed-in player.
  if (post && !request.headers.get('content-type')?.startsWith('application/json')) return json({ error: 'Send JSON.' }, 415);
  const body = post ? await request.json().catch(() => null) : null;
  let result;
  if (!post && action === 'leaderboard') result = await stub.leaderboard();
  else if (!post && action === 'me') result = await stub.me(token);
  else if (post && action === 'signup') result = await stub.signup(body?.name, body?.password, ip);
  else if (post && action === 'login') result = await stub.login(body?.name, body?.password, ip);
  else if (post && action === 'logout') result = await stub.logout(token);
  else if (post && action === 'picks') {
    // The start time comes from the score feed, never from the browser.
    const { data } = await env.FEED.get(env.FEED.idFromName('global')).matches();
    result = await stub.savePicks(token, data?.find((m) => m.id === body?.matchId) ?? null, body?.picks);
  } else if (!post && action === 'picks') result = await stub.myPicks(token, new URL(request.url).searchParams.get('match') ?? '');
  else if (!post && action === 'mymatches') result = await stub.myMatches(token);
  else if (post && action === 'predict') result = await stub.predict(token, body?.pick);
  else return json({ error: 'Not found' }, 404);
  const { status = 200, token: session, ...payload } = result;
  const response = json(payload, status);
  if (session) response.headers.set('set-cookie', cookie(session, SESSION_DAYS * 86400));
  if (action === 'logout') response.headers.set('set-cookie', cookie('', 0));
  return response;
}

const cookie = (value, age) => `session=${value}; Path=/api/game; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;
