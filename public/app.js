import { RANGES, rangeChance, wicketChance, points, simulateOver } from './scoring.js';

const $ = (id) => document.getElementById(id);
const w = wicketChance();
const options = {
  runs: RANGES.map((r) => ({ label: r.label, p: rangeChance(r), hit: (runs) => runs >= r.min && runs <= r.max })),
  wicket: [
    { label: 'Yes', p: w, hit: (_, fell) => fell },
    { label: 'No', p: 1 - w, hit: (_, fell) => !fell },
  ],
};

for (const [name, list] of Object.entries(options))
  list.forEach((o, i) => $(name).insertAdjacentHTML('beforeend',
    `<label><input type="radio" name="${name}" value="${i}"> ${o.label}
     <small>right ${points(o.p, true)}, wrong ${points(o.p, false)}</small></label>`));

const picked = (name) => document.querySelector(`input[name=${name}]:checked`);
const showBalls = (balls) => $('balls').innerHTML = balls.map((b) =>
  `<li class="${b === 'W' ? 'out' : b >= 4 ? 'big' : ''}">${b}</li>`).join('');

let score = 0;
showBalls(Array(6).fill(''));
document.addEventListener('change', () => $('play').disabled = !(picked('runs') && picked('wicket')));

$('play').addEventListener('click', () => {
  const balls = simulateOver();
  const runs = balls.reduce((s, b) => s + (b === 'W' ? 0 : b), 0);
  const fell = balls.includes('W');
  const gained = Object.keys(options).reduce((s, name) => {
    const o = options[name][picked(name).value];
    return s + points(o.p, o.hit(runs, fell));
  }, 0);
  score += gained;
  showBalls(balls);
  $('score').textContent = score;
  $('result').textContent = `${runs} runs, ${fell ? 'wicket fell' : 'no wicket'}. You got ${gained} points.`;
  document.querySelectorAll('input').forEach((i) => i.checked = false);
  $('play').disabled = true;
});
