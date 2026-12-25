import test from 'node:test';
import assert from 'node:assert/strict';
import { firstProgress, firstSteps, type FirstFacts } from '../src/lib/first-steps.ts';

const none: FirstFacts = { live: true, music: true, sounds: true, city: 'Birmingham', works: 0, soundCount: 0, photos: 0, accepted: 0, asked: 0, sessions: 0 };
const keys = (f: Partial<FirstFacts>, intent = '') => firstSteps({ ...none, ...f }, intent).map((s) => s.key);

test('nothing is listed until the page is live', () => {
  assert.deepEqual(firstSteps({ ...none, live: false }), []);
  assert.equal(firstProgress([]), null);
});
test('a new musician has published, and nothing else is claimed', () => {
  assert.deepEqual(firstProgress(firstSteps(none)), { done: 1, of: 5 });
});
test('someone who does not make music is never asked for sounds', () => {
  assert.deepEqual(keys({ music: false }), ['page', 'portfolio', 'people', 'session']);
  assert.ok(!keys({ sounds: false }).includes('sound'));
});
test('a request that was only sent is under way, not done', () => {
  const s = firstSteps({ ...none, asked: 2 }).find((x) => x.key === 'people')!;
  assert.equal(s.done, false); assert.equal(s.note, 'Request sent');
  const d = firstSteps({ ...none, asked: 2, accepted: 1 }).find((x) => x.key === 'people')!;
  assert.equal(d.done, true); assert.equal(d.note, undefined);
});
test('the reason they came leads what is left; done things stand first', () => {
  assert.deepEqual(keys({}, 'finish'), ['page', 'sound', 'people', 'work', 'session']);
  assert.deepEqual(keys({ soundCount: 1 }, 'create'), ['page', 'sound', 'people', 'session', 'work']);
});
test('it ends: nothing is said once everything is done', () => {
  assert.equal(firstProgress(firstSteps({ ...none, works: 1, soundCount: 1, accepted: 1, sessions: 1 })), null);
});
