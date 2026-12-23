import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RANGES, rangeChance, points } from '../public/scoring.js';

test('run ranges cover every over', () => {
  const sum = RANGES.reduce((s, r) => s + rangeChance(r), 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
});

test('a blind guess averages about zero', () => {
  for (const r of RANGES) {
    const p = rangeChance(r);
    assert.ok(Math.abs(p * points(p, true) + (1 - p) * points(p, false)) <= 1);
  }
});
