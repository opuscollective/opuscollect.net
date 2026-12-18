import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appIdFromToken } from '../src/lib/discord-link.ts';

test('the application id is read from the head of a bot token', () => {
  const id = '1338251499595104287';
  const head = Buffer.from(id).toString('base64').replace(/=+$/, '');
  assert.equal(appIdFromToken(head + '.GabcDE.xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx'), id);
  assert.equal(appIdFromToken('  ' + head + '.a.b\n'), id);
  assert.equal(appIdFromToken('not a token'), null);
  assert.equal(appIdFromToken(Buffer.from('hello world').toString('base64') + '.a.b'), null);
  assert.equal(appIdFromToken(undefined), null);
  assert.equal(appIdFromToken(''), null);
});
