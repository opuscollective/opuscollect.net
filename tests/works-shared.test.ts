import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameArtist } from '../src/server/works-parse.ts';

test('an artist line names a member only by their whole name', () => {
  assert.ok(sameArtist('Bogo', 'bogo'));
  assert.ok(sameArtist('SCNC, Bogo', 'Bogo'));
  assert.ok(sameArtist('Bogo feat. Dre Halston', 'Dre Halston'));
  assert.ok(sameArtist('Beyoncé', 'Beyonce'));
  assert.ok(sameArtist('Simon & Garfunkel', 'Simon & Garfunkel'));
  assert.ok(!sameArtist('Bogota Sound', 'Bogo'));
  assert.ok(!sameArtist('Drake', 'Dre'));
  assert.ok(!sameArtist('Drake', ''));
  assert.ok(!sameArtist('', 'Drake'));
});
