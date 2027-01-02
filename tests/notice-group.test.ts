import test from 'node:test';
import assert from 'node:assert/strict';
import { groupNotices, type NoticeGroup, type NoticeLike } from '../src/lib/notice.ts';

let t = 1_000_000_000_000, n = 0;
const x = (kind: string, name: string, href: string, line: string, o: Partial<NoticeLike> = {}): NoticeLike => ({ id: 'n' + ++n, kind, at: t -= 60_000, unread: true, who: { name, handle: name.toLowerCase() }, line, href, ...o });
const isG = (v: unknown): v is NoticeGroup<NoticeLike> => !!v && typeof v === 'object' && 'items' in v;

test('likes on one post are one row in the place of the newest; another post is its own', () => {
  const list = [x('post_like', 'Pia', '/p/1', 'liked your post'), x('follow', 'Zed', '/zed', 'followed you'), x('post_like', 'Wes', '/p/1', 'liked your post'), x('post_like', 'Ana', '/p/2', 'liked your post'), x('post_like', 'Sam', '/p/1', 'liked your post'), x('post_like', 'Lee', '/p/1', 'liked your post')];
  const out = groupNotices(list), g = out[0];
  assert.equal(out.length, 3); assert.ok(isG(g));
  assert.equal(g.names + ' ' + g.line, 'Pia, Wes and 2 others liked your post'); assert.equal(g.href, '/p/1'); assert.equal(g.items.length, 4);
  // Nothing is lost by folding.
  assert.deepEqual(out.flatMap((v) => (isG(v) ? v.items : [v])).map((i) => i.id).sort(), list.map((i) => i.id).sort());
});
test('one person several times is said as that', () => {
  const g = groupNotices([1, 2, 3].map(() => x('post_comment', 'Pia', '/p/1', 'commented on your post')))[0];
  assert.ok(isG(g)); assert.equal(g.names + ' ' + g.line, 'Pia commented 3 times on your post');
  const p = groupNotices([x('conn_post', 'Wes', '/p/8', 'posted'), x('conn_post', 'Wes', '/p/9', 'posted')])[0];
  assert.ok(isG(p)); assert.equal(p.names + ' ' + p.line, 'Wes posted twice'); assert.equal(p.href, '');
});
test('what waits for an answer is never folded', () => {
  for (const k of ['connection_request', 'session_invite', 'session_request', 'credit_request']) assert.ok(groupNotices([1, 2, 3, 4].map((i) => x(k, 'P' + i, '/a', 'asks'))).every((v) => !isG(v)), k);
});
test('new and seen stay apart, and so do things far apart in time', () => {
  assert.equal(groupNotices([x('post_like', 'Pia', '/p/1', 'l'), x('post_like', 'Wes', '/p/1', 'l', { unread: false })]).length, 2);
  assert.equal(groupNotices([x('post_like', 'Pia', '/p/1', 'l'), x('post_like', 'Wes', '/p/1', 'l', { at: t - 30 * 86_400_000 })]).length, 2);
});
test('two follows are two people; three are one row', () => {
  assert.equal(groupNotices([1, 2].map((i) => x('follow', 'F' + i, '/f' + i, 'followed you'))).length, 2);
  const g = groupNotices([1, 2, 3].map((i) => x('follow', 'F' + i, '/f' + i, 'followed you')))[0];
  assert.ok(isG(g)); assert.equal(g.names, 'F1, F2 and 1 other'); assert.equal(g.href, '');
});
test('one person across several posts is one row that says how many', () => {
  const list = ['/p/1', '/p/2', '/p/3'].map((h) => x('post_comment', 'Pia', h, 'commented on your post')), out = groupNotices(list), g = out[0];
  assert.equal(out.length, 1); assert.ok(isG(g)); assert.equal(g.names + ' ' + g.line, 'Pia commented on 3 of your posts'); assert.equal(g.href, ''); assert.equal(g.items.length, 3);
});
