import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classify, indexable, safeNext } from '../src/lib/private-access.ts';

test('the entrance, joining and legal pages are open', () => {
  for (const p of ['/', '/sign-in', '/sign-up', '/sign-up/', '/forgot-password', '/reset-password', '/verify-email', '/invite/AB12CD34', '/legal', '/legal/privacy', '/legal/terms', '/robots.txt', '/sitemap.xml', '/_astro/x.js', '/images/earth/earth-night-2048.webp', '/images/og/entrance.png', '/calendar/abcdefghijklmnopqrstuv.ics'])
    assert.equal(classify(p), 'open', p);
});

test('every product page needs a member', () => {
  for (const p of ['/world', '/world/birmingham', '/search', '/discover', '/demos', '/demos/abc', '/sessions/1', '/network', '/services', '/services/x', '/studios', '/studios/a', '/business', '/works', '/about', '/charts', '/bogo', '/m/bogo', '/r/1', '/c/x', '/account/access', '/account/world', '/start', '/events', '/projects/1', '/opportunities/1', '/images/bogo-profile.jpg', '/legal/links', '/calendar/links', '/calendar/x.ics', '/images/releases/a.jpg', '/data/us-zip.txt', '/anything-new'])
    assert.equal(classify(p), 'page', p);
});

test('APIs need a member except signing in', () => {
  for (const p of ['/api/world', '/api/people', '/api/discover', '/api/demos/1/files/2', '/api/services/list', '/api/waitlist-export', '/api/status', '/api/works/search', '/api/discord/link', '/api/discord/callback'])
    assert.equal(classify(p), 'api', p);
  for (const p of ['/api/auth/login', '/api/auth/register', '/api/access', '/api/discord/login', '/api/discord/linked', '/api/pay/webhook', '/api/help', '/api/waitlist'])
    assert.equal(classify(p), 'open', p);
  // Only the exact waitlist form address opens; its admin export stays closed.
  for (const p of ['/api/waitlist-export', '/api/waitlist/x', '/api/waitlistx']) assert.equal(classify(p), 'api', p);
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

import { isProfileNext, publicProfileRequest } from '../src/lib/private-access.ts';
import { PUBLIC_PROFILE_LINKS } from '../src/lib/features.ts';

test('public profile links ship switched off', () => {
  assert.equal(PUBLIC_PROFILE_LINKS, false);
});

test('flag off: no address is reachable signed out through the profile rule', () => {
  for (const p of ['/bogo', '/some-member', '/media/p/abc/photo-1.jpg', '/media/r/abc/cover-1.jpg'])
    assert.equal(publicProfileRequest(p, 'GET', false), null, p);
});

test('flag on: only a profile page, or its pictures, by GET', () => {
  assert.deepEqual(publicProfileRequest('/some-member', 'GET', true), { kind: 'profile', handle: 'some-member' });
  assert.deepEqual(publicProfileRequest('/some-member/', 'HEAD', true), { kind: 'profile', handle: 'some-member' });
  assert.deepEqual(publicProfileRequest('/media/p/abc-1/photo-x1.jpg', 'GET', true), { kind: 'media', table: 'profiles', id: 'abc-1', key: 'p/abc-1/photo-x1.jpg' });
  assert.deepEqual(publicProfileRequest('/media/r/rel_1/cover-x1.webp', 'GET', true), { kind: 'media', table: 'releases', id: 'rel_1', key: 'r/rel_1/cover-x1.webp' });
  assert.equal(publicProfileRequest('/some-member', 'POST', true), null);
  assert.equal(publicProfileRequest('/some-member', 'OPTIONS', true), null);
});

test('flag on: reserved names, other routes, APIs, links page, releases and post pictures stay protected', () => {
  for (const p of ['/world', '/discover', '/account', '/api', '/sign-in', '/legal', '/admin', '/some-member/links', '/r/123', '/studios/a', '/demos/abc', '/api/world', '/api/people',
    '/media/po/abc/pic-1.jpg', '/media/r/abc/gallery-1.jpg', '/media/other/x.jpg', '/media/p/abc/secret.jpg', '/%2e%2e/world', '/..', '/Some-Member', '/ab', '/x_y_z'])
    assert.equal(publicProfileRequest(p, 'GET', true), null, p);
  for (const p of ['/some-member/links', '/r/123', '/api/world', '/world', '/media/po/abc/pic-1.jpg'])
    assert.notEqual(classify(p), 'open', p);
});

test('a profile page is still a protected page for the classifier in both flag states', () => {
  assert.equal(classify('/some-member'), 'page');
  assert.equal(classify('/media/p/abc/photo-1.jpg'), 'media');
});

test('sign-in next: a profile-shaped address is recognised without saying whether it exists', () => {
  assert.equal(isProfileNext('/some-member'), true);
  assert.equal(isProfileNext('/some-member?connect=1'), true);
  for (const n of ['/account', '/world', '/world?x=1', '/some-member/links', '/r/1', '/account/profile', '/'])
    assert.equal(isProfileNext(n), false, n);
});

test('design previews open on preview builds only, never on production', async () => {
  const { labOpen } = await import('../src/lib/private-access.ts');
  assert.equal(labOpen('/lab/motion', 'GET', 'preview'), true);
  assert.equal(labOpen('/lab/motion/', 'GET', 'development'), true);
  assert.equal(labOpen('/lab/motion', 'GET', 'production'), false);
  assert.equal(labOpen('/lab/motion', 'GET', undefined), false);
  assert.equal(labOpen('/lab/motion', 'POST', 'preview'), false);
  assert.equal(labOpen('/lab/join', 'GET', 'preview'), true);
  assert.equal(labOpen('/lab/join', 'GET', 'production'), false);
  assert.equal(labOpen('/data/geo/bi.txt', 'GET', 'preview'), true);
  assert.equal(labOpen('/data/geo/bi.txt', 'GET', 'production'), false);
  assert.equal(labOpen('/lab/other', 'GET', 'preview'), false);
  for (const x of ['/lab/home', '/lab/connect']) { assert.equal(labOpen(x, 'GET', 'preview'), true); assert.equal(labOpen(x, 'GET', 'production'), false); }
  assert.equal(labOpen('/lab/player', 'GET', 'preview'), true);
  assert.equal(labOpen('/lab/player', 'GET', 'production'), false);
  assert.equal(labOpen('/lab/player', 'POST', 'preview'), false);
  assert.equal(labOpen('/lab/materials', 'GET', 'preview'), true);
  assert.equal(labOpen('/lab/materials', 'GET', 'production'), false);
  assert.equal(labOpen('/lab/sign-in', 'GET', 'preview'), true);
  assert.equal(labOpen('/lab/sign-in', 'GET', 'production'), false);
  for (const x of ['/lab/interactions', '/lab/interactions/stage']) { assert.equal(labOpen(x, 'GET', 'preview'), true); assert.equal(labOpen(x, 'GET', 'production'), false); assert.equal(labOpen(x, 'POST', 'preview'), false); }
  assert.equal(labOpen('/lab/motion/../../account', 'GET', 'preview'), false);
  // The playground's example pictures open with it, on the same builds, and nothing beside them does.
  assert.equal(labOpen('/images/scenic-cover.jpg', 'GET', 'preview'), true);
  assert.equal(labOpen('/images/scenic-cover.jpg', 'GET', 'production'), false);
  for (const x of ['/images/../account', '/images/a/b/c.jpg', '/media/po/x/pic-1.jpg', '/images/x.html']) assert.equal(labOpen(x, 'GET', 'preview'), false, x);
});
