const box = document.getElementById('live-matches');
const note = document.getElementById('live-note');
let matches = [];
let filter = 'live';
let chosen = false;
let openId = null;

const el = (tag, cls, text) => {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text !== undefined) node.textContent = text;
  return node;
};
const group = (m) => (!m.matchStarted ? 'upcoming' : m.matchEnded ? 'recent' : 'live');
const startTime = (m) => m.dateTimeGMT
  ? new Date(`${m.dateTimeGMT.replace(/Z$/, '')}Z`).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
  : m.date || '';

function matchCard(m) {
  const card = el('article', 'match card');
  card.append(el('p', 'eyebrow', [m.matchType?.toUpperCase(), m.venue].filter(Boolean).join(' · ')), el('h3', '', m.name));
  for (const inning of m.score ?? []) {
    const row = el('p', 'inning');
    row.append(el('span', '', inning.inning), el('b', '', `${inning.r}/${inning.w} (${inning.o})`));
    card.append(row);
  }
  card.append(el('p', `match-note ${group(m)}`, group(m) === 'upcoming' ? `Starts ${startTime(m)}` : m.status));
  if (m.matchStarted) {
    const button = el('button', 'text-button', openId === m.id ? 'Hide scorecard' : 'Scorecard');
    button.type = 'button';
    button.setAttribute('aria-expanded', String(openId === m.id));
    button.addEventListener('click', () => { openId = openId === m.id ? null : m.id; render(); });
    card.append(button);
    if (openId === m.id) {
      const panel = el('div', 'full-card', 'Loading…');
      card.append(panel);
      showScorecard(m.id, panel);
    }
  }
  return card;
}

function table(head, rows) {
  const wrap = el('div', 'table-wrap');
  const t = el('table');
  [head, ...rows].forEach((cells, i) => {
    const tr = el('tr');
    cells.forEach((cell) => tr.append(el(i ? 'td' : 'th', '', String(cell ?? ''))));
    t.append(tr);
  });
  wrap.append(t);
  return wrap;
}

const cards = new Map();
async function showScorecard(id, panel) {
  try {
    let saved = cards.get(id);
    if (!saved || Date.now() - saved.at > 60_000) {
      const body = await (await fetch(`/api/scorecard?id=${encodeURIComponent(id)}`)).json();
      saved = { at: Date.now(), body };
      cards.set(id, saved);
    }
    const innings = saved.body.data?.scorecard ?? [];
    if (!innings.length) { panel.textContent = saved.body.error || 'No scorecard from the provider for this match.'; return; }
    panel.replaceChildren(...innings.flatMap((inning) => [
      el('h4', '', inning.inning),
      table(['Batter', 'R', 'B', '4s', '6s', 'SR'], (inning.batting ?? []).map((p) => [
        [p.batsman?.name, p['dismissal-text']].filter(Boolean).join(' · '), p.r, p.b, p['4s'], p['6s'], p.sr])),
      table(['Bowler', 'O', 'M', 'R', 'W', 'Econ'], (inning.bowling ?? []).map((p) => [p.bowler?.name, p.o, p.m, p.r, p.w, p.eco])),
    ]));
  } catch {
    panel.textContent = 'Could not load the scorecard.';
  }
}

function render() {
  document.querySelectorAll('.filter').forEach((b) => {
    b.classList.toggle('active', b.dataset.filter === filter);
    b.setAttribute('aria-pressed', String(b.dataset.filter === filter));
  });
  const shown = matches.filter((m) => group(m) === filter);
  box.replaceChildren(...(shown.length ? shown.map(matchCard) : [el('p', 'empty card', `No ${filter} matches right now.`)]));
}

async function load() {
  try {
    const body = await (await fetch('/api/matches')).json();
    matches = body.data ?? [];
    if (!chosen && matches.length) filter = ['live', 'recent', 'upcoming'].find((f) => matches.some((m) => group(m) === f));
    const time = body.updatedAt ? `Updated ${new Date(body.updatedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}` : '';
    note.textContent = [time, body.error].filter(Boolean).join(' · ');
    if (body.data) render();
    else box.replaceChildren(el('p', 'empty card', 'Scores are unavailable right now.'));
  } catch {
    note.textContent = 'Could not reach the score service.';
    if (!matches.length) box.replaceChildren(el('p', 'empty card', 'Scores are unavailable right now.'));
  }
}

document.querySelectorAll('.filter').forEach((b) => b.addEventListener('click', () => { filter = b.dataset.filter; chosen = true; openId = null; render(); }));
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
setInterval(() => { if (!document.hidden) load(); }, 60_000);
load();
