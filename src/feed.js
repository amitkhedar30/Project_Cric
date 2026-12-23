const API = 'https://api.cricapi.com/v1/';
const MINUTE = 60_000;

export const isLive = (m) => Boolean(m.matchStarted && !m.matchEnded);

// Refresh often only while something is being played.
export const listTtl = (matches) => (matches.some(isLive) ? 5 : 30) * MINUTE;

export const canOpenScorecard = (matches, id) =>
  Array.isArray(matches) && matches.some((m) => m.id === id && m.matchStarted);

// Returns cached data while fresh; otherwise spends one request from the daily budget.
export async function readFeed({ store, env, key, path, params, ttl, limit, cardLimit, now = Date.now(), fetcher = fetch }) {
  const cached = await store.get(key);
  const answer = (entry, error = entry?.error) => ({ data: entry?.data ?? null, updatedAt: entry?.updatedAt ?? null, error: error ?? null });
  if (cached && now < cached.expires) return answer(cached);
  if (!env.CRIC_API_KEY) return answer(cached, 'CRIC_API_KEY is not set on the Worker.');

  const day = new Date(now).toISOString().slice(0, 10);
  const saved = await store.get('usage');
  const usage = saved?.day === day ? saved : { day, total: 0, cards: 0 };
  if (usage.total >= limit || (cardLimit && usage.cards >= cardLimit)) return answer(cached, 'Daily data limit reached. Try again tomorrow.');
  usage.total++;
  if (cardLimit) usage.cards++;
  await store.put('usage', usage);

  let entry;
  try {
    const url = new URL(path, env.API_BASE || API);
    url.search = new URLSearchParams({ apikey: env.CRIC_API_KEY, ...params });
    const response = await fetcher(url.toString(), { signal: AbortSignal.timeout(8000) });
    const body = await response.json();
    if (body.status !== 'success' || !body.data) throw new Error(body.reason || 'The provider sent no data.');
    entry = { data: body.data, updatedAt: now, expires: now + ttl(body.data) };
  } catch (cause) {
    console.error(`${path}: ${String(cause.message).replaceAll(env.CRIC_API_KEY, '***')}`);
    // Keep the old data and wait before retrying, so failures don't drain the budget.
    entry = { data: cached?.data ?? null, updatedAt: cached?.updatedAt ?? null, expires: now + 15 * MINUTE, error: 'Could not get new data from the provider.' };
  }
  await store.put(key, entry);
  return answer(entry);
}
