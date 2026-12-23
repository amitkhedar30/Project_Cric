// Placeholder per-ball chances. Replace with your model's output.
export const BALL = [[0, .35], [1, .346], [2, .07], [4, .12], [6, .064], ['W', .05]];

export const RANGES = [
  { label: '0-5 runs', min: 0, max: 5 },
  { label: '6-9 runs', min: 6, max: 9 },
  { label: '10-14 runs', min: 10, max: 14 },
  { label: '15+ runs', min: 15, max: Infinity },
];

// Exact distribution of runs in six balls (wides and no-balls ignored for now).
export function overRuns() {
  let dist = new Map([[0, 1]]);
  for (let i = 0; i < 6; i++) {
    const next = new Map();
    for (const [total, p] of dist)
      for (const [out, q] of BALL) {
        const t = total + (out === 'W' ? 0 : out);
        next.set(t, (next.get(t) || 0) + p * q);
      }
    dist = next;
  }
  return dist;
}

export const rangeChance = ({ min, max }) =>
  [...overRuns()].reduce((s, [t, p]) => (t >= min && t <= max ? s + p : s), 0);

export const wicketChance = () => 1 - (1 - BALL.find(([o]) => o === 'W')[1]) ** 6;

// Right: +100(1-p). Wrong: -100p. A blind guess averages zero.
export const points = (p, correct) => Math.round(correct ? 100 * (1 - p) : -100 * p);

export function simulateOver(random = Math.random) {
  return Array.from({ length: 6 }, () => {
    let r = random();
    for (const [out, q] of BALL) if ((r -= q) < 0) return out;
    return 0;
  });
}
