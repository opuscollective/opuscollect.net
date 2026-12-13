import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, indexable, safeNext } from '../src/lib/private-access.ts';

test('the entrance, joining and legal pages are open', () => {
  for (const p of ['/', '/sign-in', '/sign-up', '/sign-up/', '/forgot-password', '/reset-password', '/verify-email', '/invite/AB12CD34', '/legal', '/legal/privacy', '/legal/terms', '/robots.txt', '/sitemap.xml', '/_astro/x.js', '/images/earth/earth-night-2048.webp', '/images/og/entrance.png', '/calendar/abcdefghijklmnopqrstuv.ics'])
    assert.equal(classify(p), 'open', p);
});

test('every product page needs a member', () => {
  for (const p of ['/world', '/world/birmingham', '/discover', '/demos', '/demos/abc', '/sessions/1', '/network', '/services', '/services/x', '/studios', '/studios/a', '/business', '/works', '/about', '/charts', '/bogo', '/m/bogo', '/r/1', '/c/x', '/account/access', '/account/world', '/start', '/events', '/projects/1', '/opportunities/1', '/images/bogo-profile.jpg', '/legal/links', '/calendar/links', '/calendar/x.ics', '/images/releases/a.jpg', '/data/us-zip.txt', '/anything-new'])
    assert.equal(classify(p), 'page', p);
});

test('APIs need a member except signing in', () => {
  for (const p of ['/api/world', '/api/people', '/api/discover', '/api/demos/1/files/2', '/api/services/list', '/api/waitlist', '/api/waitlist-export', '/api/status', '/api/works/search', '/api/discord/link', '/api/discord/callback'])
    assert.equal(classify(p), 'api', p);
  for (const p of ['/api/auth/login', '/api/auth/register', '/api/access', '/api/discord/login', '/api/discord/linked', '/api/pay/webhook', '/api/help'])
    assert.equal(classify(p), 'open', p);
});

test('media is always members only', () => {
  assert.equal(classify('/media/p/1/photo-a.jpg'), 'media');
});

test('tricks do not open a protected path', () => {
  for (const p of ['/legal/../world', '/legal/%2e%2e/world', '/invite/../api/world', '//world', '/World', '/%77orld', '/api/auth/../world', '/_astro/../demos']) {
    assert.notEqual(classify(p), 'open', p);
  }
  assert.equal(classify('/api//auth/../people'), 'api');
});

test('only the entrance on the real domain is indexable', () => {
  assert.equal(indexable('opuscollect.net', '/'), true);
  assert.equal(indexable('www.opuscollect.net', '/'), true);
  assert.equal(indexable('opuscollect-net.mbogoleny.workers.dev', '/'), false);
  assert.equal(indexable('opuscollect.net', '/sign-in'), false);
  assert.equal(indexable('opuscollect.net', '/legal/privacy'), false);
  assert.equal(indexable('opuscollect.net', '/world'), false);
});

test('next is a path on this site only', () => {
  assert.equal(safeNext('/world', '?q=a'), '/world?q=a');
  assert.equal(safeNext('//evil.com', ''), '/evil.com');
  assert.equal(safeNext('/', ''), null);
});
