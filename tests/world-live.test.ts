import test from 'node:test';
import assert from 'node:assert/strict';
import { exampleSessions } from '../src/data/lab/world.ts';

test('example Sessions never reach production, and appear only when example people are asked for', () => {
  assert.equal(exampleSessions('production', '50'), null);
  assert.equal(exampleSessions(undefined, '50'), null);
  assert.equal(exampleSessions('preview', '1'), null);
  const rows = exampleSessions('preview', '50')!;
  assert.equal(rows.length, 5);
  assert.ok(rows.every((r) => r.example && r.live && r.city && r.image));
  assert.equal(new Set(rows.map((r) => r.host)).size, 5);
});
