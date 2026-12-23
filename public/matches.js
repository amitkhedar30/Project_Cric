import { CHANCES, PICKS, CLOSE_BEFORE, startOf, isOpen } from './match-rules.js';
import { points } from './scoring.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const when = (ms) => new Date(ms).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const button = (cls, text, onClick) => {
  const node = el('button', cls, text);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
};
const ballName = (slot) => {
  const [innings, over, ball] = slot.split('-');
  return `${innings === '1' ? '1st' : '2nd'} inns, over ${over}, ball ${ball}`;
};
const pickName = (p) => ({ 0: 'Dot', W: 'Wicket', void: 'Not bowled' })[p] ?? `${p} run${p === '1' ? '' : 's'}`;

let player = null;
let fixtures = [];
let mine = [];

async function get(path) {
  try { return await (await fetch(path)).json(); } catch { return { error: 'Could not reach the server.' }; }
}

function renderLists() {
  const open = fixtures.filter((m) => isOpen(m));
  $('match-list').replaceChildren(...open.map((m) => {
    const row = el('div', 'match-row');
    const text = el('div');
    text.append(el('b', '', m.name), el('small', '', `${m.series ?? ''} · picks close ${when(startOf(m) - CLOSE_BEFORE)}`));
    row.append(text, button('secondary-button', mine.some((x) => x.id === m.id) ? 'Edit picks' : 'Predict balls', () => openMatch(m.id)));
    return row;
  }));
  if (!open.length) $('match-list').append(el('p', 'practice-intro', 'No T20 matches are open for predictions right now.'));
  $('my-matches').replaceChildren(...mine.map((m) => {
    const row = el('div', 'match-row');
    const text = el('div');
    const state = m.status === 'settled' ? `${m.points > 0 ? '+' : ''}${m.points} points` : m.status === 'void' ? 'No result data' : 'Waiting for result';
    text.append(el('b', '', m.name), el('small', '', `${when(m.start)} · ${m.picks} balls · ${state}`));
    row.append(text, button('outline-button', 'View', () => openMatch(m.id)));
    return row;
  }));
  $('my-matches-card').hidden = !mine.length;
}

async function load() {
  const [feed, saved] = await Promise.all([get('/api/matches'), player ? get('/api/game/mymatches') : {}]);
  fixtures = feed.data ?? [];
  mine = saved.matches ?? [];
  renderLists();
}

async function openMatch(id) {
  const box = $('editor');
  box.hidden = false;
  if (!player) {
    box.replaceChildren(el('p', 'practice-intro', 'Sign in below to predict this match.'));
    box.scrollIntoView({ behavior: 'smooth' });
    return;
  }
  box.replaceChildren(el('p', 'practice-intro', 'Loading…'));
  const saved = await get(`/api/game/picks?match=${encodeURIComponent(id)}`);
  const fixture = fixtures.find((m) => m.id === id);
  if (saved.error) { box.replaceChildren(el('p', 'join-error', saved.error)); return; }
  const head = el('div', 'editor-head');
  head.append(el('h3', '', fixture?.name ?? saved.match?.name ?? 'Match'), button('text-button', 'Close', () => { box.hidden = true; }));
  box.replaceChildren(head);
  if (fixture && isOpen(fixture) && (!saved.match || saved.match.status === 'open')) editor(box, fixture, Object.fromEntries(saved.picks.map((p) => [p.slot, p.pick])));
  else review(box, saved);
  box.scrollIntoView({ behavior: 'smooth' });
}

function editor(box, match, picks) {
  box.append(el('p', 'practice-intro', 'Choose as many balls as you like. Balls that are never bowled don’t count. Wides and no-balls don’t count as balls.'));
  box.append(el('p', 'points-key', PICKS.map((p) => `${pickName(p)} +${points(CHANCES[p], true)}/${points(CHANCES[p], false)}`).join(' · ')));
  const count = el('span', 'pick-count');
  const note = el('p', 'practice-result');
  note.setAttribute('aria-live', 'polite');
  const update = () => { count.textContent = `${Object.keys(picks).length} of 240 balls picked`; };
  for (const innings of [1, 2]) {
    box.append(el('h4', '', innings === 1 ? '1st innings' : '2nd innings'));
    for (let over = 1; over <= 20; over++) {
      const block = el('details', 'over');
      const grid = el('div', 'over-grid');
      for (let ball = 1; ball <= 6; ball++) {
        const slot = `${innings}-${over}-${ball}`;
        const label = el('label', '', `Ball ${ball}`);
        const select = el('select');
        select.append(new Option('—', ''), ...PICKS.map((p) => new Option(pickName(p), p)));
        select.value = picks[slot] ?? '';
        select.addEventListener('change', () => {
          if (select.value) picks[slot] = select.value; else delete picks[slot];
          note.textContent = 'Not saved yet.';
          update();
        });
        label.append(select);
        grid.append(label);
      }
      block.append(el('summary', '', `Over ${over}`), grid);
      box.append(block);
    }
  }
  const bar = el('div', 'save-bar');
  const save = button('secondary-button', 'Save picks', async () => {
    save.disabled = true;
    try {
      const response = await fetch('/api/game/picks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ matchId: match.id, picks }) });
      const result = await response.json();
      note.textContent = result.error ?? `Saved ${result.saved} balls.`;
      if (!result.error) load();
    } catch {
      note.textContent = 'Could not save. Try again.';
    }
    save.disabled = false;
  });
  bar.append(count, save);
  box.append(bar, note);
  update();
}

function review(box, { match, picks }) {
  if (!match || !picks.length) { box.append(el('p', 'practice-intro', 'Predictions are closed for this match.')); return; }
  const total = picks.reduce((sum, p) => sum + (p.gained ?? 0), 0);
  box.append(el('p', 'practice-intro', match.status === 'settled' ? `Your score: ${total} points.`
    : match.status === 'void' ? 'No ball-by-ball result was published, so this match doesn’t count.' : 'Picks are locked. Your score appears once the ball-by-ball result is published.'));
  const table = el('table', 'leaderboard');
  [['Ball', 'You', 'Result', 'Points'], ...picks.map((p) => [ballName(p.slot), pickName(p.pick), p.outcome ? pickName(p.outcome) : '…', p.gained ?? '…'])]
    .forEach((cells, i) => {
      const tr = table.insertRow();
      cells.forEach((value) => tr.append(el(i ? 'td' : 'th', '', String(value))));
    });
  box.append(table);
}

document.addEventListener('player', (event) => {
  if (event.detail?.name === player?.name) return;
  player = event.detail;
  $('editor').hidden = true;
  load();
});
document.addEventListener('predict', (event) => {
  document.querySelector('[data-view="fantasy"]').click();
  fixtures = event.detail.fixtures;
  openMatch(event.detail.id);
});
document.querySelector('[data-view="fantasy"]').addEventListener('click', load);
load();
