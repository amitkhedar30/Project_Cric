import { DurableObject } from 'cloudflare:workers';
import { listTtl, readFeed, canOpenScorecard } from './feed.js';

export class Feed extends DurableObject {
  inflight = new Map();

  async matches() {
    return this.shared('matches', () => readFeed({
      store: this.ctx.storage, env: this.env, key: 'matches', path: 'currentMatches', params: { offset: '0' },
      ttl: listTtl, limit: 95,
    }));
  }

  async scorecard(id) {
    const list = await this.ctx.storage.get('matches');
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
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405);
    const feed = env.FEED.get(env.FEED.idFromName('global'));
    if (url.pathname === '/api/matches') return json(await feed.matches());
    if (url.pathname === '/api/scorecard') return json(await feed.scorecard(url.searchParams.get('id') || ''));
    return json({ error: 'Not found' }, 404);
  },
};

const json = (body, status = 200) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });
