import test from 'node:test';
import assert from 'node:assert/strict';
import { badgeLabel, badgeText } from '../src/lib/badge.ts';
test('a badge says the number, and stops at 99+', () => {
  assert.deepEqual([1, 9, 10, 99, 100, 4000].map(badgeText), ['1', '9', '10', '99', '99+', '99+']);
});
test('the place is named with what waits in it, and plainly when nothing does', () => {
  assert.equal(badgeLabel('Messages', 0), 'Messages'); assert.equal(badgeLabel('Messages', 3), 'Messages, 3 unread'); assert.equal(badgeLabel('Notifications', 250), 'Notifications, more than 99 unread');
});
