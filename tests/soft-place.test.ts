import { test } from 'node:test';
import assert from 'node:assert/strict';
import { softPlace } from '../src/lib/soft-place.ts';

test('the everyday places change without a reload', () => {
  for (const p of ['/account/world', '/account', '/account/profile', '/search', '/discover', '/network', '/sounds', '/sounds/abc123', '/demos', '/works', '/works/mine', '/r/rel_1', '/events', '/studios', '/me', '/bogo', '/bogo/', '/dre.halston', '/bogo/sounds/late-light-1a2b3c4d', '/world', '/world/birmingham', '/world/cities', '/musicians', '/collective']) assert.equal(softPlace(p), true, p);
});

test('a session page, making things, the entrance and files stay real loads', () => {
  for (const p of ['/', '/world/happening', '/sessions/abc', '/sessions/new', '/sounds/new', '/demos/new', '/works/add', '/works/spotify', '/sign-in', '/sign-up', '/start', '/api/status', '/lab/materials', '/account/availability', '/account/access', '/account/discord', '/business', '/services', '/party/1', '/invite/abc', '/legal/privacy', '/_astro/x.js', '/bogo/links', '/a/b/c/d']) assert.equal(softPlace(p), false, p);
});
