import { RANGES, rangeChance, wicketChance, points, simulateOver } from './scoring.js';

const $ = (id) => document.getElementById(id);
const storeKey = 'overcall-match-v1';
const blankInnings = () => ({ runs: 0, wickets: 0, legal: 0, extras: 0, balls: [], overBalls: [] });
const defaultMatch = () => ({ batting: 'Home XI', bowling: 'Away XI', format: '20', inningsNumber: 1, innings: blankInnings(), completed: null });
let match;
try { match = { ...defaultMatch(), ...JSON.parse(localStorage.getItem(storeKey) || '{}') }; }
catch { match = defaultMatch(); }
match.innings = { ...blankInnings(), ...(match.innings || {}) };
match.innings.overBalls ||= [];

function saveMatch() {
  try { localStorage.setItem(storeKey, JSON.stringify(match)); } catch { /* Storage may be disabled; scoring still works for this visit. */ }
}
function escapeHTML(value) { return String(value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]); }
function renderScoreboard() {
  $('batting-team').value = match.batting;
  $('bowling-team').value = match.bowling;
  $('match-format').value = match.format;
  $('team-name').textContent = match.inningsNumber === 1 ? match.batting : match.bowling;
  $('innings-label').textContent = match.inningsNumber === 1 ? '1ST INNINGS' : '2ND INNINGS';
  $('total-score').textContent = `${match.innings.runs}/${match.innings.wickets}`;
  const overs = `${Math.floor(match.innings.legal / 6)}.${match.innings.legal % 6}`;
  $('overs').textContent = `${overs} overs`;
  $('run-rate').textContent = match.innings.legal ? (match.innings.runs / match.innings.legal * 6).toFixed(2) : '0.00';
  $('extras').textContent = match.innings.extras;
  $('last-ball').textContent = match.innings.balls.at(-1)?.label ?? '—';
  $('over-count').textContent = `${match.innings.legal % 6 || (match.innings.legal && match.innings.legal % 6 === 0 ? 6 : 0)} / 6 legal balls`;
  $('current-over').innerHTML = match.innings.overBalls.map((ball) => `<li class="${ball.kind}" title="${escapeHTML(ball.label)}">${escapeHTML(ball.label)}</li>`).join('');
  const maxOvers = Number(match.format);
  const ended = match.innings.wickets >= 10 || (match.format !== '90' && match.innings.legal >= maxOvers * 6);
  $('match-status').textContent = match.completed
    ? `${escapeHTML(match.completed.batting)} finished on ${match.completed.runs}/${match.completed.wickets}. ${escapeHTML(match.completed.bowling)} are batting.`
    : ended ? 'Innings complete. Start the second innings to continue.' : match.innings.legal ? `${escapeHTML(match.inningsNumber === 1 ? match.batting : match.bowling)} batting · ${overs} overs bowled` : 'Ready to start. Tap a ball outcome to score.';
  $('innings-summary').textContent = match.completed
    ? `${escapeHTML(match.completed.batting)} ${match.completed.runs}/${match.completed.wickets} (${Math.floor(match.completed.legal / 6)}.${match.completed.legal % 6} ov)`
    : 'No innings completed yet.';
  $('next-innings').disabled = match.inningsNumber === 2;
  document.querySelectorAll('.run-buttons button, .extras-buttons button').forEach((button) => { button.disabled = Boolean(match.completed) || ended; });
}

function recordDelivery(outcome) {
  const inn = match.innings;
  if (inn.legal && inn.legal % 6 === 0) inn.overBalls = [];
  const map = {
    '0': { runs: 0, legal: true, label: '0', kind: 'dot' }, '1': { runs: 1, legal: true, label: '1', kind: '' },
    '2': { runs: 2, legal: true, label: '2', kind: '' }, '3': { runs: 3, legal: true, label: '3', kind: '' },
    '4': { runs: 4, legal: true, label: '4', kind: 'four' }, '6': { runs: 6, legal: true, label: '6', kind: 'six' },
    W: { runs: 0, legal: true, wicket: true, label: 'W', kind: 'wicket' }, WD: { runs: 1, legal: false, extra: true, label: 'Wd', kind: 'extra' },
    NB: { runs: 1, legal: false, extra: true, label: 'Nb', kind: 'extra' }, B: { runs: 1, legal: true, extra: true, label: 'B', kind: 'extra' },
    LB: { runs: 1, legal: true, extra: true, label: 'Lb', kind: 'extra' },
  }[outcome];
  inn.runs += map.runs;
  if (map.wicket) inn.wickets++;
  if (map.extra) inn.extras += map.runs;
  if (map.legal) inn.legal++;
  const delivery = { label: map.label, kind: map.kind };
  inn.balls.push(delivery); inn.overBalls.push(delivery);
  saveMatch(); renderScoreboard();
}

document.querySelectorAll('[data-outcome]').forEach((button) => button.addEventListener('click', () => recordDelivery(button.dataset.outcome)));
$('batting-team').addEventListener('change', (event) => { match.batting = event.target.value.trim() || 'Home XI'; saveMatch(); renderScoreboard(); });
$('bowling-team').addEventListener('change', (event) => { match.bowling = event.target.value.trim() || 'Away XI'; saveMatch(); renderScoreboard(); });
$('match-format').addEventListener('change', (event) => { match.format = event.target.value; saveMatch(); renderScoreboard(); });
$('next-innings').addEventListener('click', () => {
  if (match.inningsNumber !== 1) return;
  match.completed = { ...match.innings, batting: match.batting };
  match.inningsNumber = 2; match.innings = blankInnings(); saveMatch(); renderScoreboard();
});
$('reset-match').addEventListener('click', () => {
  if (!window.confirm('Reset both innings and clear this match score?')) return;
  match = defaultMatch(); saveMatch(); renderScoreboard();
});

document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => {
  const selected = tab.dataset.view;
  document.querySelectorAll('.tab').forEach((item) => { const active = item === tab; item.classList.toggle('active', active); item.setAttribute('aria-selected', String(active)); });
  $('live-view').hidden = selected !== 'live';
  $('scoreboard-view').hidden = selected !== 'scoreboard';
  $('practice-view').hidden = selected !== 'practice';
}));

// Native live match centre. The API key stays in the Cloudflare Worker secret.
let liveMatches = [];
let matchFilter = 'live';
let matchesLoading = false;
const classifyMatch = (match) => {
  const status = String(match.status || '').toLowerCase();
  if (match.matchEnded || /won by|drawn|match drawn|no result|abandoned|tied|cancelled/.test(status)) return 'finished';
  if (match.matchStarted || /live|innings|stumps|overs/.test(status) || (Array.isArray(match.score) && match.score.length > 0) || (match.score && !Array.isArray(match.score) && typeof match.score === 'object')) return 'live';
  return 'upcoming';
};
const getMatchScores = (score) => {
  if (Array.isArray(score)) return score;
  if (!score || typeof score !== 'object') return [];
  if ('r' in score || 'runs' in score) return [score];
  return Object.values(score).filter((entry) => entry && typeof entry === 'object');
};
const displayScore = (score) => {
  if (!score) return '<span class="team-score pending-score">Yet to bat</span>';
  const runs = Number.isFinite(Number(score.r)) ? Number(score.r) : '—';
  const wickets = Number.isFinite(Number(score.w)) ? Number(score.w) : '—';
  const overs = score.o ?? score.overs;
  return `<span class="team-score">${runs}/${wickets}${overs !== undefined ? ` <small>(${escapeHTML(overs)} ov)</small>` : ''}</span>`;
};
function renderMatchList() {
  const query = $('match-search').value.trim().toLowerCase();
  const list = liveMatches.filter((match) => {
    const kind = classifyMatch(match);
    const statusMatches = matchFilter === 'all' || (matchFilter === 'live' ? kind === 'live' : kind === 'upcoming');
    const searchable = `${match.name || ''} ${(match.teams || []).join(' ')} ${match.venue || ''}`.toLowerCase();
    return statusMatches && searchable.includes(query);
  }).sort((a, b) => ({ live: 0, upcoming: 1, finished: 2 }[classifyMatch(a)] - { live: 0, upcoming: 1, finished: 2 }[classifyMatch(b)]));
  if (!list.length) {
    const label = query ? 'No matches found for that search.' : matchFilter === 'live' ? 'No live matches right now. Check Upcoming or All matches.' : 'No matches in this list right now.';
    $('live-matches').innerHTML = `<div class="feed-message">${label}</div>`;
    return;
  }
  $('live-matches').innerHTML = list.map((match) => {
    const teams = Array.isArray(match.teams) ? match.teams : [];
    const scores = getMatchScores(match.score);
    const status = classifyMatch(match);
    const statusText = match.status || (status === 'live' ? 'In progress' : status === 'finished' ? 'Match complete' : 'Upcoming');
    const badge = status === 'live' ? '<span class="match-badge live"><i></i> LIVE</span>' : status === 'finished' ? '<span class="match-badge finished">RESULT</span>' : '<span class="match-badge upcoming">UPCOMING</span>';
    const teamRows = teams.map((team, index) => {
      const teamName = String(team);
      const teamScore = scores.find((entry) => String(entry.inning || '').toLowerCase().startsWith(teamName.toLowerCase())) || scores[index];
      return `<div class="match-team"><span>${escapeHTML(teamName)}</span>${displayScore(teamScore)}</div>`;
    }).join('');
    const matchDate = match.dateTimeGMT || match.date;
    const dateValue = matchDate ? new Date(matchDate) : null;
    const dateLabel = dateValue && !Number.isNaN(dateValue.getTime()) ? dateValue.toLocaleString(undefined, { dateStyle: 'medium', ...(match.dateTimeGMT ? { timeStyle: 'short' } : {}) }) : '';
    return `<article class="match-card card"><div class="match-card-heading"><div><span class="match-format">${escapeHTML(String(match.matchType || 'CRICKET').toUpperCase())}</span><h3>${escapeHTML(match.name || teams.join(' vs '))}</h3></div>${badge}</div><div class="match-teams">${teamRows || '<div class="match-team">Score details are not available yet.</div>'}</div><div class="match-card-footer"><span>${escapeHTML(match.venue || dateLabel || 'Match details')}</span><span class="match-status-text">${escapeHTML(statusText)}</span></div></article>`;
  }).join('');
}
async function fetchMatches() {
  if (matchesLoading) return;
  matchesLoading = true; $('refresh-matches').disabled = true; $('refresh-matches').classList.add('refreshing');
  if (!liveMatches.length) $('live-matches').innerHTML = '<div class="feed-message"><span class="loading-spinner"></span> Loading live matches…</div>';
  try {
    const response = await fetch('/api/matches', { headers: { accept: 'application/json' } });
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error || `Could not load scores (${response.status}).`);
    liveMatches = Array.isArray(payload.matches) ? payload.matches : [];
    renderMatchList();
    const updated = payload.fetchedAt ? new Date(payload.fetchedAt) : new Date();
    $('feed-updated').textContent = `Updated ${updated.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · refreshes every 15 min`;
  } catch (error) {
    if (!liveMatches.length) $('live-matches').innerHTML = `<div class="feed-message feed-error">${escapeHTML(error.message)}<br><small>Scores will load here after the Worker API key is configured.</small></div>`;
    $('feed-updated').textContent = 'Live scores unavailable';
  } finally {
    matchesLoading = false; $('refresh-matches').disabled = false; $('refresh-matches').classList.remove('refreshing');
  }
}
document.querySelectorAll('.filter').forEach((button) => button.addEventListener('click', () => {
  matchFilter = button.dataset.filter;
  document.querySelectorAll('.filter').forEach((item) => item.classList.toggle('active', item === button));
  renderMatchList();
}));
$('refresh-matches').addEventListener('click', fetchMatches);
$('match-search').addEventListener('input', renderMatchList);
setInterval(() => { if (!document.hidden) fetchMatches(); }, 15 * 60 * 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) fetchMatches(); });

// Overcall practice mode
const w = wicketChance();
const options = {
  runs: RANGES.map((range) => ({ label: range.label, p: rangeChance(range), hit: (runs) => runs >= range.min && runs <= range.max })),
  wicket: [{ label: 'Yes', p: w, hit: (_, fell) => fell }, { label: 'No', p: 1 - w, hit: (_, fell) => !fell }],
};
for (const [name, list] of Object.entries(options)) list.forEach((option, i) => $(name).insertAdjacentHTML('beforeend',
  `<label><input type="radio" name="${name}" value="${i}"> ${option.label}<small>Right ${points(option.p, true)} · Wrong ${points(option.p, false)}</small></label>`));
const picked = (name) => document.querySelector(`input[name=${name}]:checked`);
const showBalls = (balls) => $('balls').innerHTML = balls.map((ball) => `<li class="${ball === 'W' ? 'out' : ball >= 4 ? 'big' : ''}">${ball}</li>`).join('');
let score = 0; showBalls(Array(6).fill(''));
document.addEventListener('change', () => $('play').disabled = !(picked('runs') && picked('wicket')));
$('play').addEventListener('click', () => {
  const balls = simulateOver(); const runs = balls.reduce((sum, ball) => sum + (ball === 'W' ? 0 : ball), 0); const fell = balls.includes('W');
  const gained = Object.keys(options).reduce((sum, name) => { const option = options[name][picked(name).value]; return sum + points(option.p, option.hit(runs, fell)); }, 0);
  score += gained; showBalls(balls); $('score').textContent = score;
  $('result').textContent = `${runs} runs, ${fell ? 'wicket fell' : 'no wicket'}. You got ${gained} points.`;
  document.querySelectorAll('#practice-view input').forEach((input) => { input.checked = false; }); $('play').disabled = true;
});
renderScoreboard();
fetchMatches();

