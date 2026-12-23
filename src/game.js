import { DurableObject } from 'cloudflare:workers';
import { cleanName, validPassword, playBall, PICKS } from './rules.js';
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

  // Only ever called with the id of the signed-in user.
  profile(id) {
    const u = this.one('SELECT name, points, balls, correct FROM users WHERE id = ?', id);
    const rank = u.balls ? this.one(`SELECT COUNT(*) + 1 AS n FROM users WHERE balls > 0 AND id <> ?
      AND (points > ? OR (points = ? AND (balls < ? OR (balls = ? AND id < ?))))`, id, u.points, u.points, u.balls, u.balls, id).n : null;
    const history = this.sql.exec('SELECT pick, outcome, gained, at FROM history WHERE user_id = ? ORDER BY id DESC LIMIT 20', id).toArray();
    return { player: { ...u, rank }, history };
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
    return { players: this.sql.exec('SELECT name, points FROM users WHERE balls > 0 ORDER BY points DESC, balls ASC, id ASC LIMIT 20').toArray() };
  }
}
