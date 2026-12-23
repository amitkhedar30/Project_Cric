import { BALL, points } from './scoring.js';

const $ = (id) => document.getElementById(id);
const KEY = 'overcall-player';
const LABELS = { 0: 'Dot', 1: '1 run', 2: '2 runs', 4: 'Four', 6: 'Six', W: 'Wicket' };
let token = null;
try { token = localStorage.getItem(KEY); } catch { /* The player then lasts for this visit only. */ }

async function api(path, body) {
  try {
    const response = await fetch(`/api/game/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { ...(token && { authorization: `Bearer ${token}` }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
    });
    return await response.json();
  } catch {
    return { error: 'Could not reach the game. Try again.' };
  }
}

function showPlayer(player) {
  $('join-form').hidden = Boolean(player);
  $('game').hidden = !player;
  if (!player) return;
  $('player-name').textContent = player.name;
  $('player-points').textContent = player.points;
  $('player-balls').textContent = player.balls;
}

async function loadBoard() {
  const { players, error } = await api('leaderboard');
  const rows = (players ?? []).map((p, i) => {
    const tr = document.createElement('tr');
    [i + 1, p.name, p.balls, p.points].forEach((value) => tr.insertCell().textContent = value);
    return tr;
  });
  $('leader-rows').replaceChildren(...rows);
  $('leader-note').textContent = error ?? (rows.length ? '' : 'No balls played yet. Be the first.');
}

for (const [outcome, chance] of BALL) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.pick = outcome;
  const small = document.createElement('small');
  small.textContent = `+${points(chance, true)} / ${points(chance, false)}`;
  button.append(LABELS[outcome], small);
  $('picks').append(button);
}

$('picks').addEventListener('click', async (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const buttons = [...$('picks').children];
  buttons.forEach((b) => b.disabled = true);
  const result = await api('predict', { pick: button.dataset.pick });
  if (result.player) {
    showPlayer(result.player);
    $('ball-result').textContent = `${LABELS[result.outcome]}! ${result.gained > 0 ? '+' : ''}${result.gained} points.`;
    $('ball-result').classList.toggle('lost', result.gained < 0);
    loadBoard();
  } else $('ball-result').textContent = result.error;
  setTimeout(() => buttons.forEach((b) => b.disabled = false), 1500);
});

$('join-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const result = await api('join', { name: $('join-name').value });
  $('join-error').textContent = result.error ?? '';
  if (!result.token) return;
  token = result.token;
  try { localStorage.setItem(KEY, token); } catch { /* ignore */ }
  showPlayer(result.player);
});

document.querySelector('[data-view="fantasy"]').addEventListener('click', loadBoard);
loadBoard();
if (token) api('me').then((result) => showPlayer(result.player)); else showPlayer(null);
