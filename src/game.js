import { DurableObject } from 'cloudflare:workers';
import { cleanName, playBall, PICKS } from './rules.js';

const COOLDOWN = 1500;
const DAILY_BALLS = 120;
const JOINS_PER_DAY = 5;

const hash = async (text) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))]
  .map((b) => b.toString(16).padStart(2, '0')).join('');
const today = () => new Date().toISOString().slice(0, 10);
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, token TEXT NOT NULL UNIQUE,
      points INTEGER NOT NULL DEFAULT 0, balls INTEGER NOT NULL DEFAULT 0,
      last INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL DEFAULT '', today INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS joins (ip TEXT, day TEXT)');
  }

  one(query, ...args) { return this.sql.exec(query, ...args).toArray()[0]; }

  async join(rawName, ip) {
    const name = cleanName(rawName);
    if (!name) return { status: 400, error: 'Use 3 to 16 letters, numbers, spaces, _ or -.' };
    const token = crypto.randomUUID() + crypto.randomUUID();
    const [tokenHash, ipHash] = await Promise.all([hash(token), hash(`${today()}:${ip}`)]);
    // No awaits below, so these checks and inserts cannot interleave.
    this.sql.exec('DELETE FROM joins WHERE day <> ?', today());
    if (this.one('SELECT COUNT(*) AS n FROM joins WHERE ip = ?', ipHash).n >= JOINS_PER_DAY) return { status: 429, error: 'Too many new players from this network today.' };
    if (this.one('SELECT 1 FROM players WHERE name = ?', name)) return { status: 409, error: 'That name is taken.' };
    this.sql.exec('INSERT INTO players (name, token) VALUES (?, ?)', name, tokenHash);
    this.sql.exec('INSERT INTO joins VALUES (?, ?)', ipHash, today());
    return { token, player: { name, points: 0, balls: 0 } };
  }

  async me(token) {
    const player = this.one('SELECT name, points, balls FROM players WHERE token = ?', await hash(token));
    return player ? { player } : { status: 401, error: 'Player not found.' };
  }

  async predict(token, pick) {
    if (!PICKS.includes(pick)) return { status: 400, error: 'Choose what happens on the ball.' };
    const tokenHash = await hash(token);
    const player = this.one('SELECT * FROM players WHERE token = ?', tokenHash);
    if (!player) return { status: 401, error: 'Player not found.' };
    const now = Date.now();
    if (now - player.last < COOLDOWN) return { status: 429, error: 'Wait a moment before the next ball.' };
    const used = player.day === today() ? player.today : 0;
    if (used >= DAILY_BALLS) return { status: 429, error: `You have played today's ${DAILY_BALLS} balls.` };
    const { outcome, gained } = playBall(pick, random);
    this.sql.exec('UPDATE players SET points = points + ?, balls = balls + 1, last = ?, day = ?, today = ? WHERE id = ?',
      gained, now, today(), used + 1, player.id);
    return { outcome, gained, player: { name: player.name, points: player.points + gained, balls: player.balls + 1 } };
  }

  leaderboard() {
    return { players: this.sql.exec('SELECT name, points, balls FROM players WHERE balls > 0 ORDER BY points DESC, balls ASC, id ASC LIMIT 20').toArray() };
  }
}
