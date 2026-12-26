import test from 'node:test';
import assert from 'node:assert/strict';
import { highlightId, cleanHighlights, highlightCard, highlightsHtml, move, ordered, parseStart, parseYouTube, recognise, youtubeEmbed, vimeoEmbed, isVimeoId, youtubeError, youtubeStills, youtubeWatch } from '../src/lib/highlights.ts';

const MORNING_AUX = 'https://www.youtube.com/live/29JN6ZOXIrw';

test('every way people paste a YouTube video', () => {
  const id = 'dQw4w9WgXcQ';
  const forms: [string, string, number][] = [
    ['https://www.youtube.com/watch?v=' + id, 'video', 0],
    ['https://youtube.com/watch?v=' + id + '&list=PL123&index=2', 'video', 0],
    ['https://m.youtube.com/watch?v=' + id + '&t=90', 'video', 90],
    ['https://music.youtube.com/watch?v=' + id, 'video', 0],
    ['https://youtu.be/' + id, 'video', 0],
    ['https://youtu.be/' + id + '?t=1m30s', 'video', 90],
    ['https://youtu.be/' + id + '?si=abcDEF&t=42s', 'video', 42],
    ['youtu.be/' + id, 'video', 0],
    ['https://www.youtube.com/shorts/' + id, 'short', 0],
    ['https://www.youtube.com/shorts/' + id + '?feature=share', 'short', 0],
    ['https://www.youtube.com/live/' + id + '?t=1h2m3s', 'live', 3723],
    ['https://www.youtube.com/embed/' + id + '?start=15', 'video', 15],
    ['https://www.youtube-nocookie.com/embed/' + id, 'video', 0],
    ['https://www.youtube.com/watch?v=' + id + '#t=75', 'video', 75],
  ];
  for (const [url, kind, start] of forms) assert.deepEqual(parseYouTube(url), { id, kind, start }, url);
});

test('Morning Aux, exactly as it is saved today', () => {
  assert.deepEqual(parseYouTube(MORNING_AUX), { id: '29JN6ZOXIrw', kind: 'live', start: 0 });
  const r = recognise(MORNING_AUX)!;
  assert.equal(r.playable, true); assert.equal(r.source, 'YouTube'); assert.equal(r.href, MORNING_AUX);
  // The row members have today (title and url only) comes back untouched.
  assert.deepEqual(cleanHighlights([{ title: 'Morning Aux', url: MORNING_AUX }]), [{ title: 'Morning Aux', url: MORNING_AUX }]);
});

test('not a single video: never a player', () => {
  for (const u of ['https://www.youtube.com/@themorningaux', 'https://www.youtube.com/playlist?list=PL1', 'https://www.youtube.com/watch?v=short', 'https://www.youtube.com/watch?v=<script>alert(1)', 'https://youtu.be/', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)', '']) assert.equal(parseYouTube(u), null, u);
  assert.equal(recognise('https://www.youtube.com/@themorningaux')!.playable, false);
  assert.equal(recognise('javascript:alert(1)'), null);
  assert.equal(recognise('data:text/html,<b>x</b>'), null);
});

test('times', () => {
  assert.equal(parseStart('90'), 90); assert.equal(parseStart('90s'), 90); assert.equal(parseStart('2m'), 120);
  assert.equal(parseStart('1h'), 3600); assert.equal(parseStart('abc'), 0); assert.equal(parseStart(''), 0); assert.equal(parseStart(null), 0);
});

test('the player address is built by Opus: privacy-enhanced, from a checked id', () => {
  const u = new URL(youtubeEmbed('29JN6ZOXIrw', { start: 30, origin: 'https://opuscollect.net' }));
  assert.equal(u.origin, 'https://www.youtube-nocookie.com'); assert.equal(u.pathname, '/embed/29JN6ZOXIrw');
  assert.equal(u.searchParams.get('start'), '30'); assert.equal(u.searchParams.get('enablejsapi'), '1'); assert.equal(u.searchParams.get('origin'), 'https://opuscollect.net');
  assert.throws(() => youtubeEmbed('"><script>'));
  assert.equal(youtubeStills('bad id').length, 0);
  assert.ok(youtubeStills('29JN6ZOXIrw').every((s) => s.startsWith('https://i.ytimg.com/vi/29JN6ZOXIrw/')));
  assert.equal(youtubeWatch('29JN6ZOXIrw', 61), 'https://www.youtube.com/watch?v=29JN6ZOXIrw&t=61s');
});

test('other providers are recognised and stay cards', () => {
  const cases: [string, string, string][] = [
    ['https://www.instagram.com/reel/Cabc123/', 'instagram', 'reel'], ['https://www.tiktok.com/@a/video/7300000000000000000', 'tiktok', 'short'],
    ['https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk', 'spotify', 'podcast'], ['https://podcasts.apple.com/us/podcast/x/id1', 'apple-podcasts', 'podcast'],
    ['https://pitchfork.com/reviews/albums/x/', 'link', 'article'],
  ];
  for (const [url, p, kind] of cases) { const r = recognise(url)!; assert.equal(r.provider, p, url); assert.equal(r.kind, kind, url); assert.equal(r.playable, false); }
  assert.equal(recognise('https://pitchfork.com/reviews/albums/x/')!.source, 'pitchfork.com');
});

test('Vimeo plays through its own player, an unlisted video with its key', () => {
  const r = recognise('https://vimeo.com/76979871#t=1m2s')!;
  assert.equal(r.provider, 'vimeo'); assert.equal(r.playable, true); assert.equal(r.id, '76979871');
  const u = new URL(vimeoEmbed('76979871', { start: 0 })); assert.equal(u.origin, 'https://player.vimeo.com'); assert.equal(u.pathname, '/video/76979871'); assert.equal(u.searchParams.get('dnt'), '1');
  const un = recognise('https://vimeo.com/76979871/8272103f6e')!; assert.equal(un.playable, true); assert.ok(isVimeoId(un.id!)); assert.equal(new URL(vimeoEmbed(un.id!)).searchParams.get('h'), '8272103f6e');
  assert.equal(recognise('https://vimeo.com/categories/film')!.playable, false);
  assert.throws(() => vimeoEmbed('1"><script>'));
});

test('saving: caps, one pin, order kept, bad rows dropped', () => {
  const rows = cleanHighlights([
    { title: '  A  ', url: 'https://youtu.be/dQw4w9WgXcQ', caption: ' c ', pinned: true },
    { title: 'B', url: 'https://example.com/x', pinned: true },
    { title: 'C', url: 'javascript:alert(1)' }, { title: 'D' }, null, 'x',
    { title: 'E'.repeat(300), url: 'example.org', caption: 'y'.repeat(500), html: '<iframe>' },
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], { title: 'A', url: 'https://youtu.be/dQw4w9WgXcQ', caption: 'c', pinned: true });
  assert.equal(rows[1]!.pinned, undefined);
  assert.equal(rows[2]!.title.length, 120); assert.equal(rows[2]!.caption!.length, 200); assert.equal(rows[2]!.url, 'https://example.org/');
  assert.ok(!('html' in rows[2]!));
  assert.equal(cleanHighlights(Array.from({ length: 30 }, (_, i) => ({ title: 't', url: 'https://example.com/' + i }))).length, 12);
  assert.deepEqual(cleanHighlights('nope'), []);
});

test('order: the pinned one leads; move', () => {
  const a = { url: 'a' }, b = { url: 'b', pinned: true }, c = { url: 'c' };
  assert.deepEqual(ordered([a, b, c]), [b, a, c]);
  assert.deepEqual(move([1, 2, 3], 0, 2), [2, 3, 1]); assert.deepEqual(move([1, 2, 3], 2, 0), [3, 1, 2]); assert.deepEqual(move([1, 2, 3], 5, 0), [1, 2, 3]);
});

test('drawing: nothing a member typed becomes markup, and an empty list draws nothing', () => {
  assert.equal(highlightsHtml([]), '');
  const html = highlightsHtml([{ title: '<img src=x onerror=1>', url: MORNING_AUX, caption: '"><script>x</script>', pinned: true }, { title: 'Press', url: 'https://example.com/a"b' }]);
  assert.ok(!html.includes('<script>') && !html.includes('<img src=x'));
  assert.ok(html.includes('hls--lead') && html.includes('data-hl-id="29JN6ZOXIrw"') && html.includes('/api/highlights/thumb?id=29JN6ZOXIrw'));
  assert.ok(!html.includes('<iframe'), 'no player until a press');
  assert.ok(html.includes('rel="noopener nofollow ugc"'));
  assert.ok(highlightCard({ title: '', url: 'https://www.youtube.com/shorts/dQw4w9WgXcQ' }, 0).includes('data-hl-tall'));
});

test('why a player refused', () => {
  assert.equal(youtubeError(150).reason, 'restricted'); assert.equal(youtubeError(101).reason, 'restricted');
  assert.equal(youtubeError(100).reason, 'unavailable'); assert.equal(youtubeError(5).reason, 'failed');
});

test('a featured highlight is remembered by its link: the same id every time, and a safe page setting', () => {
  const a = highlightId('https://youtu.be/dQw4w9WgXcQ');
  assert.equal(a, highlightId('https://youtu.be/dQw4w9WgXcQ'));
  assert.notEqual(a, highlightId('https://youtu.be/dQw4w9WgXcR'));
  assert.match('hl:' + a, /^(demo:|hl:)?[\w-]{1,40}$/);
});
