import test from 'node:test';
import assert from 'node:assert/strict';
import { groupWaves, planWave } from '../src/lib/invite-wave.ts';

test('a wave is one line per person, numbered when there are no names', () => {
  const w = planWave({ wave: 'January 3', people: 50, days: 10 });
  assert.ok('notes' in w); assert.equal(w.notes.length, 50); assert.equal(w.notes[0], 'January 3 · 01'); assert.equal(new Set(w.notes).size, 50); assert.equal(w.days, 10);
});
test('names lead, blank lines and control characters go', () => {
  const w = planWave({ wave: ' January   3 ', names: 'Ana\n\n  Ben\tLee \r\n', people: 9 });
  assert.ok('notes' in w); assert.deepEqual(w.notes, ['January 3 · Ana', 'January 3 · Ben Lee']);
});
test('no name, one person or too many is refused; days stay inside 1 to 90', () => {
  assert.ok('error' in planWave({ people: 5 })); assert.ok('error' in planWave({ wave: 'x', people: 1 })); assert.ok('error' in planWave({ wave: 'x', people: 101 })); assert.ok('error' in planWave({ wave: 'x', people: 'many' }));
  const w = planWave({ wave: 'Discord: x', people: 2, days: 900 }); assert.ok('notes' in w); assert.equal(w.days, 90); assert.equal(w.wave, 'x');
});
test('waves are found again and a lone link stays alone', () => {
  const i = (note: string, createdAt: number, maxUses = 1) => ({ note, createdAt, maxUses });
  const g = groupWaves([i('January 3 · Ana', 5), i('January 3 · Ben', 5), i('Atlanta · one', 6), i('Group', 7, 20)]);
  assert.equal(g.waves.length, 1); assert.equal(g.waves[0]!.items[0]!.who, 'Ana'); assert.deepEqual(g.single.map((x) => x.note), ['Atlanta · one', 'Group']);
});
