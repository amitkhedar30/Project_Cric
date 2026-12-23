import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, samePassword } from '../src/auth.js';
import { cleanName, validPassword, playBall, PICKS } from '../src/rules.js';

test('a right call adds points and a wrong one takes them away', () => {
  assert.deepEqual(playBall('0', () => 0), { outcome: '0', gained: 65 });
  assert.deepEqual(playBall('W', () => 0), { outcome: '0', gained: -5 });
  assert.deepEqual(playBall('W', () => 0.999), { outcome: 'W', gained: 95 });
  assert.equal(PICKS.length, 6);
});

test('player names are checked', () => {
  assert.equal(cleanName('  Amit   K '), 'Amit K');
  assert.equal(cleanName('ab'), null);
  assert.equal(cleanName('<script>'), null);
  assert.equal(cleanName(42), null);
});

test('passwords are length checked and salted', async () => {
  assert.ok(!validPassword('short'));
  assert.ok(validPassword('long enough'));
  const hashed = await hashPassword('long enough', 'salt-one');
  assert.ok(samePassword(hashed, await hashPassword('long enough', 'salt-one')));
  assert.ok(!samePassword(hashed, await hashPassword('long enough', 'salt-two')));
});
