import test from 'node:test';
import assert from 'node:assert/strict';
import { NO_SCOPE, SETTLE_MS, eligible, hostOrder, idList, isAccess, settled, titleOf } from '../src/lib/session-sync.ts';

const S = { categories: ['100000'], skip: ['300000'] };
const ch = (x: object = {}) => ({ name: 'Room', limit: 0, locked: false, hidden: false, parent: '100000', ...x }) as never;

test('nothing from Discord is a Session until a category is chosen', () => {
  assert.equal(eligible('200000', ch(), NO_SCOPE), false);
  assert.equal(eligible('200000', ch(), S), true);
});
test('other categories, skipped rooms, hidden rooms, the AFK room and staff rooms stay off Opus', () => {
  assert.equal(eligible('200000', ch({ parent: '100001' }), S), false);
  assert.equal(eligible('200000', ch({ parent: null }), S), false);
  assert.equal(eligible('300000', ch(), S), false);
  assert.equal(eligible('200000', ch({ hidden: true }), S), false);
  assert.equal(eligible('200000', ch(), S, [null, '200000']), false);
  assert.equal(eligible('200000', ch({ locked: true }), S), false);
  assert.equal(eligible('200000', ch({ locked: true, owners: ['5'] }), S), true);
});
test('passing through a room does not start a Session', () => {
  assert.equal(settled([{ id: '1', at: 1000 }] as never, 1000 + SETTLE_MS - 1), false);
  assert.equal(settled([{ id: '1', at: 1000 }] as never, 1000 + SETTLE_MS), true);
});
test('the room belongs to its owner, then to whoever came first', () => {
  const p = [{ id: '1', at: 30 }, { id: '2', at: 10 }, { id: '3', at: 20 }] as never;
  assert.deepEqual(hostOrder(p, { owners: ['3'] }).map((x) => x.id), ['3', '2', '1']);
  assert.deepEqual(hostOrder(p, {}).map((x) => x.id), ['2', '3', '1']);
});
test('a name is never empty, and ids and access come only in known shapes', () => {
  assert.equal(titleOf('  Late\u0000 night ', 'Kai'), 'Late night');
  assert.equal(titleOf('🎧', 'Kai'), 'Kai’s Session');
  assert.deepEqual(idList(['12345', '12345', 'x', "1' OR 1", 1234567]), ['12345', '1234567']);
  assert.equal(isAccess('open'), true); assert.equal(isAccess('public'), false);
});
