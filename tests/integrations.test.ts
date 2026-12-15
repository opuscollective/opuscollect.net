import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INTEGRATIONS, canEmbed, embedSrcOf, embedTrialOn, iframeSrc, integration, listenName, parseDemoLink, titleFromLink, withCap, LINK_MAX } from '../src/lib/integrations.ts';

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

test('the [untitled] player is a trial: never in production, only its own embed address', () => {
  const E = 'https://untitled.stream/embed/Txz2gYoQBUpm';
  assert.equal(embedTrialOn('production'), false);
  assert.equal(embedTrialOn(undefined), false);
  assert.equal(embedTrialOn('preview'), true);
  // Production: not drawn, and neither the embed address nor an Embed Code is accepted.
  assert.equal(canEmbed('untitled'), false);
  assert.equal(embedSrcOf('untitled', E), null);
  assert.equal(parseDemoLink(E).ok, false);
  assert.equal(parseDemoLink(`<iframe src="${E}"></iframe>`).ok, false);
  // Trial: the address, or the code reduced to it; query, fragment and every other attribute are dropped.
  assert.equal(canEmbed('untitled', true), true);
  assert.equal(embedSrcOf('untitled', E + '?autoplay=1#x', true), E);
  const code = parseDemoLink(`<iframe src="${E}?a=1" allow="picture-in-picture" onload="alert(1)" allowfullscreen loading="lazy"></iframe><script>x</script>`, { trial: true });
  assert.deepEqual(code, { ok: true, url: E, provider: 'untitled', host: 'untitled.stream' });
  assert.deepEqual(parseDemoLink(E, { trial: true }), { ok: true, url: E, provider: 'untitled', host: 'untitled.stream' });
  // A share link is never converted by guessing: it stays a link that opens on [untitled].
  const share = parseDemoLink('https://untitled.stream/library/project/AbCd1234', { trial: true });
  assert.equal(share.ok && embedSrcOf(share.provider, share.url, true), null);
  // Anything that is not exactly their embed address is refused or left a link.
  for (const bad of [
    '<iframe src="https://evil.example/embed/Txz2gYoQBUpm"></iframe>',
    '<iframe src="https://untitled.stream.evil.example/embed/Txz2gYoQBUpm"></iframe>',
    '<iframe src="javascript:alert(1)"></iframe>',
    '<iframe src="http://untitled.stream/embed/Txz2gYoQBUpm"></iframe>',
    '<iframe src="https://untitled.stream/library/track/AbCd1234"></iframe>',
    '<iframe srcdoc="<script>1</script>"></iframe>',
    '<iframe src="https://user@untitled.stream/embed/Txz2gYoQBUpm"></iframe>',
  ]) assert.equal(parseDemoLink(bad, { trial: true }).ok, false, bad);
  for (const u of ['https://sub.untitled.stream/embed/Txz2gYoQBUpm', 'https://untitled.stream/embed/Txz2gYoQBUpm/extra', 'https://untitled.stream/embed/../x', 'https://untitled.stream/embed/short'])
    assert.equal(embedSrcOf('untitled', u, true), null, u);
  assert.equal(iframeSrc('<iframe width=1 src=\'https://a.example/x?a=1&amp;b=2\'>'), 'https://a.example/x?a=1&b=2');
  assert.equal(iframeSrc('https://untitled.stream/embed/Txz2gYoQBUpm'), null);
});

test('SoundCloud is driven by Opus\u2019s player on trial builds: the widget address comes only from a track link', async () => {
  const { embedDriven } = await import('../src/lib/integrations.ts');
  const L = 'https://soundcloud.com/someone/late-night-idea';
  assert.equal(embedSrcOf('soundcloud', L), null);
  assert.equal(canEmbed('soundcloud'), false);
  assert.equal(embedDriven('soundcloud'), true);
  assert.equal(embedDriven('untitled'), false);
  const src = embedSrcOf('soundcloud', L + '?si=abc&utm_source=x', true)!;
  assert.ok(src.startsWith('https://w.soundcloud.com/player/?url=' + encodeURIComponent(L) + '&'));
  // The page re-checks the address it was given: the widget address maps to itself.
  assert.equal(embedSrcOf('soundcloud', src, true), src);
  // A private track keeps its secret part; a set is a set.
  assert.ok(embedSrcOf('soundcloud', L + '/s-AbCd123', true)!.includes(encodeURIComponent(L + '/s-AbCd123')));
  assert.ok(embedSrcOf('soundcloud', 'https://m.soundcloud.com/someone/sets/ideas', true)!.includes(encodeURIComponent('https://soundcloud.com/someone/sets/ideas')));
  // The stored link stays the track link, never the widget address.
  const kept = parseDemoLink(L, { trial: true });
  assert.ok(kept.ok && kept.url === L && kept.provider === 'soundcloud');
  for (const u of ['https://on.soundcloud.com/abc123', 'https://soundcloud.com/someone', 'https://soundcloud.com/you/library', 'https://soundcloud.com/a/b/c/d',
    'https://soundcloud.com.evil.example/a/b', 'http://soundcloud.com/a/b', 'https://w.soundcloud.com/player/?url=https%3A%2F%2Fevil.example%2Fa%2Fb',
    'https://w.soundcloud.com/player/?url=https%3A%2F%2Fw.soundcloud.com%2Fplayer%2F%3Furl%3Dx', 'https://w.soundcloud.com/other/?url=' + encodeURIComponent(L)])
    assert.equal(embedSrcOf('soundcloud', u, true), null, u);
});
