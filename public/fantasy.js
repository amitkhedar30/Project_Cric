import { BALL, points } from './scoring.js';

const $ = (id) => document.getElementById(id);
const LABELS = { 0: 'Dot', 1: '1 run', 2: '2 runs', 4: 'Four', 6: 'Six', W: 'Wicket' };
const signed = (n) => `${n > 0 ? '+' : ''}${n}`;

// The session is an HttpOnly cookie, so this script never sees it.
async function api(path, body) {
  try {
    const response = await fetch(`/api/game/${path}`, body && {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    return { ...(await response.json()), httpStatus: response.status };
  } catch {
    return { error: 'Could not reach the game. Try again.' };
  }
}

const row = (cells) => {
  const tr = document.createElement('tr');
  cells.forEach((value) => tr.insertCell().textContent = value);
  return tr;
};

function show({ player, history = [] }) {
  $('auth').hidden = Boolean(player);
  $('game').hidden = !player;
  $('progress').hidden = !player;
  $('match-points').textContent = player?.matchPoints ?? '';
  document.dispatchEvent(new CustomEvent('player', { detail: player ?? null }));
  $('account').textContent = player ? player.name : 'Sign in';
  // Clear the last player's details when signing out.
  if (!player) $('ball-result').textContent = '';
  $('player-name').textContent = player?.name ?? '';
  $('player-points').textContent = player?.points ?? '';
  $('player-balls').textContent = player?.balls ?? '';
  $('player-accuracy').textContent = player?.balls ? `${Math.round(player.correct / player.balls * 100)}%` : '—';
  $('player-rank').textContent = player?.rank ? `#${player.rank}` : '—';
  $('history-rows').replaceChildren(...history.map((h) => row([LABELS[h.pick], LABELS[h.outcome], signed(h.gained)])));
}

async function loadBoard() {
  const { players, error } = await api('leaderboard');
  const rows = (players ?? []).map((p, i) => row([i + 1, p.name, p.points]));
  $('leader-rows').replaceChildren(...rows);
  $('leader-note').textContent = error ?? (rows.length ? '' : 'No match has been scored yet.');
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
    show(result);
    $('ball-result').textContent = `${LABELS[result.outcome]}! ${signed(result.gained)} points.`;
    $('ball-result').classList.toggle('lost', result.gained < 0);
    loadBoard();
  } else if (result.httpStatus === 401) show({});
  else $('ball-result').textContent = result.error;
  setTimeout(() => buttons.forEach((b) => b.disabled = false), 1500);
});

$('auth-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const action = event.submitter?.value === 'signup' ? 'signup' : 'login';
  const result = await api(action, { name: $('auth-name').value, password: $('auth-password').value });
  $('auth-error').textContent = result.error ?? '';
  if (!result.player) return;
  $('auth-form').reset();
  show(result);
  loadBoard();
});

$('logout').addEventListener('click', async () => {
  const result = await api('logout', {});
  if (result.httpStatus === 200) show({});
  else $('ball-result').textContent = 'Could not sign out. Try again.';
});

const openFantasy = () => document.querySelector('[data-view="fantasy"]').click();
document.querySelector('[data-view="fantasy"]').addEventListener('click', loadBoard);
$('account').addEventListener('click', openFantasy);
try { localStorage.removeItem('overcall-player'); } catch { /* Old name-only accounts are no longer used. */ }
loadBoard();
api('me').then(show);
