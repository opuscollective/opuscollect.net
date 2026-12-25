import { test } from 'node:test';
import assert from 'node:assert/strict';
import { noticeActs, noticeActsHtml, noticeText, type NoticeFacts } from '../src/lib/notice.ts';

const acts = (kind: string, f: NoticeFacts, data = {}, ref = 'ref1') => { const r = noticeActs(kind, f, noticeText(kind, data, ref)!); return { labels: r.acts.map((a) => a.label), done: r.done, acts: r.acts }; };

test('a waiting connection request is accepted or declined; an answered one offers nothing', () => {
  assert.deepEqual(acts('connection_request', { conn: 'pending', connId: 'c1', handle: 'kira' }).labels, ['Accept', 'Decline']);
  for (const conn of ['accepted', 'declined', 'withdrawn', undefined]) assert.deepEqual(acts('connection_request', { conn, connId: 'c1', handle: 'kira' }).labels, []);
});
test('a new follower is followed back once, never connected', () => {
  assert.deepEqual(acts('follow', { following: false, handle: 'kira' }).acts, [{ do: 'follow', label: 'Follow back', on: 'kira' }]);
  assert.deepEqual([acts('follow', { following: true, handle: 'kira' }).labels, acts('follow', { following: true, handle: 'kira' }).done], [[], 'Following']);
  assert.deepEqual(acts('follow', { handle: 'kira' }).labels, [], 'no following on this database');
  assert.deepEqual(acts('follow', { following: false, handle: '' }).labels, [], 'their page is gone');
});
test('an accepted connection leads to a message, while it still stands', () => {
  assert.equal(acts('connection_accepted', { conn: 'accepted', handle: 'kira' }).acts[0].on, '/messages?to=kira');
  assert.deepEqual(acts('connection_accepted', { conn: undefined, handle: 'kira' }).labels, []);
});
test('a Session invitation is joined from the list, by its state', () => {
  assert.deepEqual(acts('session_invite', { session: 'live' }).acts, [{ do: 'join', label: 'Join now', on: 'ref1', strong: true }]);
  assert.deepEqual(acts('session_invite', { session: 'soon' }).labels, ['Join']);
  assert.deepEqual(acts('session_invite', {}).labels, ['View']);
});
test('everything else opens what it is about', () => {
  assert.deepEqual(acts('post_comment', {}).acts, [{ do: 'go', label: 'Read', on: '/p/ref1', strong: false }]);
  assert.equal(acts('session_request', {}).acts[0].strong, true);
});
test('names and ids are escaped in the markup', () => {
  const html = noticeActsHtml({ id: '"><i>', unread: true, who: { name: '<b>"x"' }, acts: [{ do: 'follow', label: 'Follow back', on: '"onx=' }], done: '' });
  assert.ok(!/<b>|<i>/.test(html) && !html.includes('"onx'));
});
