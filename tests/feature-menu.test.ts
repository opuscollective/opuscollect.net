import { test } from 'node:test';
import assert from 'node:assert/strict';
import { featureName, pageTag } from '../src/lib/feature-menu.ts';

test('a feature name is one short line', () => {
  assert.equal(featureName('  Jump\n   back in '), 'Jump back in');
  assert.equal(featureName(null), '');
  assert.equal(featureName('x'.repeat(80)).length, 60);
});

test('the note keeps the path and the feature, never the query', () => {
  assert.equal(pageTag('/discover', 'Search'), '/discover · Search');
  assert.equal(pageTag('/sounds/abc?k=secret', 'Player'), '/sounds/abc · Player');
  assert.equal(pageTag('/world', ''), '/world');
  assert.ok(pageTag('/' + 'a'.repeat(300), 'b'.repeat(300)).length <= 200);
});
