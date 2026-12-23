import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameMatch, ballResults, scorePick } from '../src/results.js';
import { CHANCES, isOpen } from '../public/match-rules.js';

const d = (batter, extra = {}) => ({ runs: { batter, extras: 0, total: batter }, ...extra });

test('wides are skipped and wickets and leg byes are counted', () => {
  const results = ballResults({ innings: [
    { overs: [{ over: 0, deliveries: [d(4), d(0, { extras: { wides: 1 } }), d(0, { wickets: [{ kind: 'bowled' }] }), d(0, { extras: { legbyes: 2 } })] }] },
    { overs: [{ over: 19, deliveries: [d(6)] }] },
    { super_over: true, overs: [{ over: 0, deliveries: [d(1)] }] },
  ] });
  assert.deepEqual([...results], [['1-1-1', '4'], ['1-1-2', 'W'], ['1-1-3', '2'], ['2-20-1', '6']]);
  assert.deepEqual(scorePick('1-1-1', '4', results), { outcome: '4', gained: 88 });
  assert.deepEqual(scorePick('1-1-2', '4', results), { outcome: 'W', gained: -12 });
  assert.deepEqual(scorePick('2-20-6', '4', results), { outcome: 'void', gained: 0 });
});

test('result files are matched on teams, date and gender', () => {
  const match = { t1: 'Sample Kings [SK]', t2: 'Sample Royals [SR]', start: Date.parse('2026-12-24T13:00:00Z') };
  const info = { match_type: 'T20', gender: 'male', teams: ['Sample Royals', 'Sample Kings'], dates: ['2026-12-24'] };
  assert.ok(sameMatch(info, match));
  assert.ok(!sameMatch({ ...info, gender: 'female' }, match));
  assert.ok(!sameMatch({ ...info, dates: ['2026-12-23'] }, match));
});

test('picks close five minutes before the start', () => {
  const match = { group: 'upcoming', matchType: 't20', dateTimeGMT: '2026-12-24T13:00:00' };
  assert.ok(isOpen(match, Date.parse('2026-12-24T12:54:00Z')));
  assert.ok(!isOpen(match, Date.parse('2026-12-24T12:56:00Z')));
  assert.ok(!isOpen({ ...match, matchType: 'odi' }, 0));
  assert.ok(Math.abs(Object.values(CHANCES).reduce((a, b) => a + b) - 1) < 1e-9);
});
