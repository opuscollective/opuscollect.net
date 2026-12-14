import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTEGRATIONS, canEmbed, integration, listenName, parseDemoLink, titleFromLink, withCap, LINK_MAX } from '../src/lib/integrations.ts';

test('the registry says only what exists', () => {
  assert.deepEqual(withCap('signIn').map((p) => p.id).sort(), ['discord', 'spotify']);
  assert.deepEqual(withCap('catalogue').map((p) => p.id).sort(), ['apple-music', 'spotify']);
  assert.deepEqual(withCap('linkDemo').map((p) => p.id).sort(), ['link', 'soundcloud', 'untitled']);
  // No provider may be drawn inside Opus in this pass.
  assert.equal(withCap('embed').length, 0);
  for (const p of INTEGRATIONS) assert.equal(canEmbed(p.id), false, p.id);
  assert.equal(integration('nope'), null);
  assert.equal(new Set(INTEGRATIONS.map((p) => p.id)).size, INTEGRATIONS.length);
});

test('a demo link: https, known providers, track paths', () => {
  const u = parseDemoLink('https://untitled.stream/library/track/AbCd1234#t=10');
  assert.ok(u.ok && u.provider === 'untitled' && u.url === 'https://untitled.stream/library/track/AbCd1234');
  const sc = parseDemoLink('soundcloud.com/someone/late-night-idea');
  assert.ok(sc.ok && sc.provider === 'soundcloud' && sc.url.startsWith('https://'));
  const short = parseDemoLink('https://on.soundcloud.com/abc123');
  assert.ok(short.ok && short.provider === 'soundcloud');
  const any = parseDemoLink('https://www.example.com/music/song');
  assert.ok(any.ok && any.provider === 'link');
});

test('a demo link: everything unsafe or wrong is refused', () => {
  const bad = [
    '', '   ', 'http://untitled.stream/track/AbCd1234', 'javascript:alert(1)', 'data:text/html,hi', 'ftp://example.com/a',
    'https://user:pw@example.com/a', 'https://example.com:8443/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://localhost/a',
    'https://printer.local/a', 'https://svc.internal/a', 'https://exa mple.com/a', 'https://example.com/"onmouseover=x',
    'https://example.com/<script>', 'https://' + 'a'.repeat(LINK_MAX) + '.com', 'https://untitled.stream/', 'https://untitled.stream/someone',
    'https://soundcloud.com/someone', 'https://open.spotify.com/track/abc', 'https://music.apple.com/us/album/x/1', 'https://discord.com/invite/x',
    'https://intranet/a', 42, null,
  ];
  for (const b of bad) assert.equal(parseDemoLink(b).ok, false, String(b));
});

test('listen name and a title from the address alone', () => {
  assert.equal(listenName('untitled', 'https://untitled.stream/track/x'), '[untitled]');
  assert.equal(listenName('link', 'https://www.example.com/a'), 'example.com');
  assert.equal(titleFromLink('https://soundcloud.com/someone/late-night-idea-v2'), 'Late night idea v2');
  assert.equal(titleFromLink('https://untitled.stream/library/track/aB3dE5fG7h'), '');
  assert.equal(titleFromLink('https://example.com/123456'), '');
  assert.equal(titleFromLink('not a url'), '');
});
