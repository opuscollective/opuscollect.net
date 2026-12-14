import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAdminEmails, roleChange } from '../src/lib/admin-role.ts';

const list = parseAdminEmails(' Boss@Opus.test, ops@opus.test;x@y.z ');

test('the list is read case-insensitively with any separator', () => {
  assert.deepEqual(list, ['boss@opus.test', 'ops@opus.test', 'x@y.z']);
  assert.deepEqual(parseAdminEmails(undefined), []);
});

test('an address taken off ADMIN_EMAILS stops being an admin', () => {
  assert.equal(roleChange('admin', 'gone@opus.test', true, list), 'member');
});

test('an unset or empty ADMIN_EMAILS changes nobody (no write, no admin locked out)', () => {
  assert.equal(roleChange('admin', 'boss@opus.test', true, []), null);
  assert.equal(roleChange('member', 'boss@opus.test', true, parseAdminEmails(undefined)), null);
  assert.equal(roleChange('admin', 'boss@opus.test', true, parseAdminEmails(' , ')), null);
});

test('a listed address becomes admin only once confirmed', () => {
  assert.equal(roleChange('member', 'BOSS@opus.test', true, list), 'admin');
  assert.equal(roleChange('member', 'boss@opus.test', false, list), null);
  assert.equal(roleChange('admin', 'boss@opus.test', false, list), 'member');
});

test('nothing changes when the stored role is right', () => {
  assert.equal(roleChange('admin', 'ops@opus.test', true, list), null);
  assert.equal(roleChange('member', 'someone@opus.test', true, list), null);
});
