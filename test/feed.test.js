import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFeed, listTtl, canOpenScorecard, normalise } from '../src/feed.js';

const memory = () => { const m = new Map(); return { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } }; };
const ok = async () => ({ json: async () => ({ status: 'success', data: [{ id: 'a' }] }) });
const fail = async () => ({ json: async () => ({ status: 'failure', reason: 'Invalid API Key' }) });
const read = (store, extra) => readFeed({ store, env: { CRIC_API_KEY: 'k' }, key: 'matches', path: 'currentMatches', ttl: () => 1000, limit: 2, now: 0, fetcher: ok, ...extra });

test('cached data is reused, and the daily limit is respected', async () => {
  const store = memory();
  let calls = 0;
  const fetcher = () => { calls++; return ok(); };
  await read(store, { fetcher });
  await read(store, { fetcher, now: 500 });
  assert.equal(calls, 1);
  await read(store, { fetcher, now: 2000 });
  const last = await read(store, { fetcher, now: 4000 });
  assert.equal(calls, 2);
  assert.match(last.error, /limit/);
  assert.deepEqual(last.data, [{ id: 'a' }]);
});

test('a failed refresh keeps the old scores', async () => {
  const store = memory();
  await read(store);
  const result = await read(store, { fetcher: fail, now: 2000 });
  assert.deepEqual(result.data, [{ id: 'a' }]);
  assert.ok(result.error);
});

test('refresh is faster during live play, and only known matches open', () => {
  assert.ok(listTtl([{ group: 'live' }]) < listTtl([]));
  assert.ok(canOpenScorecard([{ id: 'a', group: 'live' }], 'a'));
  assert.ok(!canOpenScorecard([{ id: 'a', group: 'live' }], 'zzz'));
});

test('fixtures are grouped, soonest first', () => {
  const row = (id, ms, day) => ({ id, ms, t1: 'A', t2: 'B', t1s: '', t2s: '', dateTimeGMT: `2026-12-${day}T09:00:00` });
  const matches = normalise([row('later', 'fixture', 28), row('done', 'result', 20), row('soon', 'fixture', 24), row('now', 'live', 23)]);
  assert.deepEqual(matches.map((m) => m.id), ['now', 'soon', 'later', 'done']);
  assert.deepEqual(matches.map((m) => m.group), ['live', 'upcoming', 'upcoming', 'recent']);
});
