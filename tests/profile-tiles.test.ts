import { test } from 'node:test';
import assert from 'node:assert/strict';
import { postTile, workTile } from '../src/lib/profile-tiles.ts';
import { postVideo } from '../src/lib/feed-html.ts';

const post = (over: Record<string, unknown> = {}) => ({ key: 'k', via: null, viaMine: false, why: '', post: {
  id: 'p1', href: '/p/p1', body: '', pics: [], sizes: [], audio: null, ref: null, likes: 0, comments: 1, reposts: 0, by: { name: 'A', handle: 'a' }, ...over } }) as unknown as Parameters<typeof postTile>[0];

test('every kind of post is a tile that says what it is and leads back to its grid', () => {
  const words = postTile(post({ body: 'Hello <b>there</b>' }), { from: 'bogo' });
  assert.match(words, /href="\/p\/p1\?from=bogo"/); assert.match(words, /Hello &lt;b&gt;there/); assert.doesNotMatch(words, /<b>there/);
  assert.match(words, /0 likes, 1 comment"/);
  assert.match(postTile(post({ pics: ['/a.jpg', '/b.jpg'] }), { from: 'x' }), /2 pictures/);
  assert.match(postTile(post({ body: 'https://youtu.be/dQw4w9WgXcQ' }), { from: 'x' }), /aria-label="Video/);
});
test('only the owner’s grid carries the pin', () => {
  assert.doesNotMatch(postTile(post({ body: 'x' }), { from: 'x' }), /data-tile-act/);
  assert.match(postTile(post({ body: 'x' }), { from: 'x', own: true, pinned: true }), /data-tile-act="pin-post"[^>]*aria-pressed="true"/);
});
test('a video in a post is found inside a sentence, and nothing else is', () => {
  assert.equal(postVideo('watch https://vimeo.com/76979871.')?.id, '76979871');
  assert.equal(postVideo('see https://example.com/x and youtube.com'), null);
});
test('a work is escaped, and a door out of Opus says so', () => {
  const t = workTile({ key: 'w', title: '"><img onerror=x>', cover: null, mark: 'project', line: 'Design', href: 'https://e.com/?a="b', out: true });
  assert.doesNotMatch(t, /<img onerror/); assert.match(t, /rel="noopener nofollow ugc"/); assert.match(t, /opens another site/);
  assert.match(workTile({ key: 'c', title: 'T', cover: '/c.jpg', mark: 'music', line: 'By B', part: 'Producer' }), /pt__r">Producer/);
});
