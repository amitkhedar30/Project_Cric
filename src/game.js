import { DurableObject } from 'cloudflare:workers';
import { cleanName, validPassword, playBall, PICKS } from './rules.js';
import { CRICSHEET, sameMatch, ballResults, scorePick, zipJson } from './results.js';
import { PICKS as BALL_PICKS, SLOT, startOf, isOpen } from '../public/match-rules.js';
import { digest, hashPassword, samePassword, randomHex } from './auth.js';

const COOLDOWN = 1500;
const DAILY_BALLS = 120;
const SIGNUPS_PER_DAY = 5;
const WINDOW = 15 * 60_000;
export const SESSION_DAYS = 30;

const today = () => new Date().toISOString().slice(0, 10);
const random = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
const signedOut = { status: 401, error: 'Please sign in.' };

export class Game extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, password TEXT NOT NULL,
      points INTEGER NOT NULL DEFAULT 0, balls INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0,
      last INTEGER NOT NULL DEFAULT 0, day TEXT NOT NULL DEFAULT '', today INTEGER NOT NULL DEFAULT 0)`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires INTEGER NOT NULL)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS history (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, pick TEXT NOT NULL, outcome TEXT NOT NULL, gained INTEGER NOT NULL, at INTEGER NOT NULL)`);
    this.sql.exec('CREATE INDEX IF NOT EXISTS history_user ON history (user_id, id)');
    this.sql.exec(`CREATE TABLE IF NOT EXISTS fixtures (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, t1 TEXT NOT NULL, t2 TEXT NOT NULL, start INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'open')`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS predictions (
      user_id INTEGER NOT NULL, match_id TEXT NOT NULL, slot TEXT NOT NULL, pick TEXT NOT NULL, outcome TEXT, gained INTEGER,
      PRIMARY KEY (user_id, match_id, slot))`);
    this.sql.exec('CREATE TABLE IF NOT EXISTS attempts (key TEXT NOT NULL, at INTEGER NOT NULL)');
  }

  one(query, ...args) { return this.sql.exec(query, ...args).toArray()[0]; }

  // Counts recent tries for a key and records this one.
  tooMany(key, limit, window) {
    this.sql.exec('DELETE FROM attempts WHERE at < ?', Date.now() - 24 * 3600_000);
    if (this.one('SELECT COUNT(*) AS n FROM attempts WHERE key = ? AND at > ?', key, Date.now() - window).n >= limit) return true;
    this.sql.exec('INSERT INTO attempts VALUES (?, ?)', key, Date.now());
    return false;
  }

  async startSession(userId) {
    const token = randomHex(32);
    const hashed = await digest(token);
    this.sql.exec('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', hashed, userId, Date.now() + SESSION_DAYS * 86_400_000);
    return token;
  }

  async user(token) {
    if (!token) return null;
    return this.one('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token = ? AND expires > ?',
      await digest(token), Date.now()) ?? null;
  }

  async signup(rawName, password, ip) {
    const name = cleanName(rawName);
    if (!name) return { status: 400, error: 'Use a name of 3 to 16 letters, numbers, spaces, _ or -.' };
    if (!validPassword(password)) return { status: 400, error: 'Use a password of 8 to 72 characters.' };
    const salt = randomHex(16);
    const [hashed, ipHash] = await Promise.all([hashPassword(password, salt), digest(ip)]);
    if (this.one('SELECT 1 FROM users WHERE name = ?', name)) return { status: 409, error: 'That name is taken.' };
    if (this.tooMany(`signup:${ipHash}`, SIGNUPS_PER_DAY, 24 * 3600_000)) return { status: 429, error: 'Too many new accounts from this network today.' };
    const { id } = this.one('INSERT INTO users (name, salt, password) VALUES (?, ?, ?) RETURNING id', name, salt, hashed);
    return { token: await this.startSession(id), ...this.profile(id) };
  }

  async login(rawName, password, ip) {
    const wrong = { status: 401, error: 'Wrong name or password.' };
    const name = cleanName(rawName);
    if (!name || !validPassword(password)) return wrong;
    const ipHash = await digest(ip);
    const key = `login:${ipHash}:${name.toLowerCase()}`;
    if (this.tooMany(`login:${ipHash}`, 30, WINDOW) || this.tooMany(key, 5, WINDOW)) return { status: 429, error: 'Too many tries. Wait 15 minutes.' };
    const found = this.one('SELECT id, salt, password FROM users WHERE name = ?', name);
    if (!found || !samePassword(await hashPassword(password, found.salt), found.password)) return wrong;
    this.sql.exec('DELETE FROM attempts WHERE key = ?', key);
    return { token: await this.startSession(found.id), ...this.profile(found.id) };
  }

  async logout(token) {
    if (token) this.sql.exec('DELETE FROM sessions WHERE token = ?', await digest(token));
    return {};
  }

  // Only ever called with the id of the signed-in user. The rank counts real match points.
  profile(id) {
    const u = this.one('SELECT name, points, balls, correct FROM users WHERE id = ?', id);
    const table = this.standings();
    const at = table.findIndex((row) => row.id === id);
    const history = this.sql.exec('SELECT pick, outcome, gained, at FROM history WHERE user_id = ? ORDER BY id DESC LIMIT 20', id).toArray();
    return { player: { ...u, matchPoints: at < 0 ? 0 : table[at].points, rank: at < 0 ? null : at + 1 }, history };
  }

  standings() {
    return this.sql.exec(`SELECT users.id, users.name, SUM(predictions.gained) AS points
      FROM predictions JOIN users ON users.id = predictions.user_id
      WHERE predictions.outcome IS NOT NULL AND predictions.outcome <> 'void'
      GROUP BY users.id ORDER BY points DESC, users.id ASC`).toArray();
  }

  async savePicks(token, match, picks) {
    const user = await this.user(token);
    if (!user) return signedOut;
    if (!match || !isOpen(match)) return { status: 409, error: 'Predictions are closed for this match.' };
    const entries = picks && typeof picks === 'object' ? Object.entries(picks) : null;
    if (!entries || entries.length > 240 || !entries.every(([slot, pick]) => SLOT.test(slot) && BALL_PICKS.includes(pick))) {
      return { status: 400, error: 'Those picks are not valid.' };
    }
    if (this.one("SELECT 1 FROM fixtures WHERE id = ? AND status <> 'open'", match.id)) return { status: 409, error: 'This match has already been scored.' };
    const [t1, t2] = match.name.split(' vs ');
    this.sql.exec(`INSERT INTO fixtures (id, name, t1, t2, start) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (id) DO UPDATE SET start = excluded.start`, match.id, match.name, t1, t2 ?? '', startOf(match));
    this.sql.exec('DELETE FROM predictions WHERE user_id = ? AND match_id = ?', user.id, match.id);
    for (const [slot, pick] of entries) this.sql.exec('INSERT INTO predictions (user_id, match_id, slot, pick) VALUES (?, ?, ?, ?)', user.id, match.id, slot, pick);
    return { saved: entries.length };
  }

  async myPicks(token, matchId) {
    const user = await this.user(token);
    if (!user) return signedOut;
    const match = this.one('SELECT name, start, status FROM fixtures WHERE id = ?', matchId) ?? null;
    const picks = this.sql.exec('SELECT slot, pick, outcome, gained FROM predictions WHERE user_id = ? AND match_id = ?', user.id, matchId).toArray();
    const order = (p) => p.slot.split('-').reduce((n, part) => n * 100 + Number(part), 0);
    return { match, picks: picks.sort((a, b) => order(a) - order(b)) };
  }

  async myMatches(token) {
    const user = await this.user(token);
    if (!user) return signedOut;
    return { matches: this.sql.exec(`SELECT fixtures.id, name, start, status, COUNT(*) AS picks, COALESCE(SUM(gained), 0) AS points
      FROM predictions JOIN fixtures ON fixtures.id = predictions.match_id WHERE user_id = ? GROUP BY fixtures.id ORDER BY start DESC LIMIT 20`, user.id).toArray() };
  }

  // Run on a schedule: scores finished matches once their ball-by-ball file is published.
  async settle(now = Date.now()) {
    const due = this.sql.exec("SELECT * FROM fixtures WHERE status = 'open' AND start < ?", now - 3 * 3600_000).toArray();
    if (!due.length) return;
    const response = await fetch(this.env.CRICSHEET_URL || CRICSHEET);
    if (!response.ok) throw new Error(`Cricsheet returned ${response.status}`);
    const found = new Map(due.map((match) => [match.id, []]));
    for await (const data of zipJson(await response.arrayBuffer())) {
      for (const match of due) if (sameMatch(data.info, match)) found.get(match.id).push(ballResults(data));
    }
    for (const match of due) {
      const files = found.get(match.id);
      // Two files that both fit would be a guess, so wait instead.
      if (files.length === 1 && files[0].size) {
        for (const p of this.sql.exec('SELECT user_id, slot, pick FROM predictions WHERE match_id = ?', match.id).toArray()) {
          const { outcome, gained } = scorePick(p.slot, p.pick, files[0]);
          this.sql.exec('UPDATE predictions SET outcome = ?, gained = ? WHERE user_id = ? AND match_id = ? AND slot = ?', outcome, gained, p.user_id, match.id, p.slot);
        }
        this.sql.exec("UPDATE fixtures SET status = 'settled' WHERE id = ?", match.id);
      } else if (now - match.start > 14 * 86_400_000) {
        this.sql.exec("UPDATE predictions SET outcome = 'void', gained = 0 WHERE match_id = ?", match.id);
        this.sql.exec("UPDATE fixtures SET status = 'void' WHERE id = ?", match.id);
      }
    }
  }

  async me(token) {
    const user = await this.user(token);
    return user ? this.profile(user.id) : signedOut;
  }

  async predict(token, pick) {
    if (!PICKS.includes(pick)) return { status: 400, error: 'Choose what happens on the ball.' };
    const user = await this.user(token);
    if (!user) return signedOut;
    const now = Date.now();
    if (now - user.last < COOLDOWN) return { status: 429, error: 'Wait a moment before the next ball.' };
    const used = user.day === today() ? user.today : 0;
    if (used >= DAILY_BALLS) return { status: 429, error: `You have played today's ${DAILY_BALLS} balls.` };
    const { outcome, gained } = playBall(pick, random);
    this.sql.exec('UPDATE users SET points = points + ?, balls = balls + 1, correct = correct + ?, last = ?, day = ?, today = ? WHERE id = ?',
      gained, outcome === pick ? 1 : 0, now, today(), used + 1, user.id);
    this.sql.exec('INSERT INTO history (user_id, pick, outcome, gained, at) VALUES (?, ?, ?, ?, ?)', user.id, pick, outcome, gained, now);
    return { outcome, gained, ...this.profile(user.id) };
  }

  // Names and points only; nobody else's progress is sent.
  leaderboard() {
    return { players: this.standings().slice(0, 20).map(({ name, points }) => ({ name, points })) };
  }
}
