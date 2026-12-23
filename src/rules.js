import { BALL, points, simulateOver } from '../public/scoring.js';

export const PICKS = BALL.map(([outcome]) => String(outcome));

export const cleanName = (value) => {
  const name = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
  return /^[\p{L}\p{N} _-]{3,16}$/u.test(name) ? name : null;
};

export const validPassword = (value) => typeof value === 'string' && value.length >= 8 && value.length <= 72;

export function playBall(pick, random = Math.random) {
  const outcome = String(simulateOver(random)[0]);
  const chance = BALL.find(([o]) => String(o) === pick)[1];
  return { outcome, gained: points(chance, outcome === pick) };
}
