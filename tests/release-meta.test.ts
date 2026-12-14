import { test } from 'node:test';
import assert from 'node:assert/strict';
import { displayMeta, idsFromLinks, parseItunesAlbum, parseSpotifyAlbum, parseSpotifyTrack } from '../src/server/release-meta-parse.ts';
import { getReleaseMeta, saveManual } from '../src/server/release-meta.ts';

const spotifyAlbum = {
  id: '4aawyAB9vmqN3uQ7FjRGTy', name: 'Night Drive', album_type: 'single', release_date: '2024-03-08', total_tracks: 5,
  external_urls: { spotify: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy' },
  artists: [{ name: 'Mira Vale' }], label: '',
  copyrights: [{ text: '© 2024 Mira Vale Music', type: 'C' }, { text: '℗ 2024 Mira Vale Music', type: 'P' }],
  external_ids: { upc: '196589123456' },
  tracks: { items: [
    { name: 'Night Drive', track_number: 1, disc_number: 1, duration_ms: 200000, explicit: false, artists: [{ name: 'Mira Vale' }] },
    { name: 'Neon', track_number: 2, disc_number: 1, duration_ms: 180000, explicit: true, artists: [{ name: 'Mira Vale' }, { name: 'Kai' }] },
  ] },
};
const spotifyTrack = { id: 't1', album: { id: '4aawyAB9vmqN3uQ7FjRGTy' }, external_ids: { isrc: 'usabc2400001' } };
const itunes = { resultCount: 3, results: [
  { wrapperType: 'collection', collectionId: 1700000001, collectionName: 'Night Drive - EP', artistName: 'Mira Vale', copyright: '℗ 2024 Mira Vale Records', collectionExplicitness: 'explicit', trackCount: 3, releaseDate: '2024-03-08T07:00:00Z', primaryGenreName: 'Alternative', collectionViewUrl: 'https://music.apple.com/us/album/night-drive-ep/1700000001?uo=4' },
  { wrapperType: 'track', trackName: 'Night Drive', trackNumber: 1, discNumber: 1, trackTimeMillis: 200000, trackExplicitness: 'notExplicit', artistName: 'Mira Vale' },
  { wrapperType: 'track', trackName: 'Neon', trackNumber: 2, discNumber: 1, trackTimeMillis: 180000, trackExplicitness: 'explicit', artistName: 'Mira Vale' },
  { wrapperType: 'track', trackName: 'Dawn', trackNumber: 3, discNumber: 1, trackTimeMillis: 150000, trackExplicitness: 'notExplicit', artistName: 'Mira Vale' },
] };

test('spotify album: verbatim ©/℗, no label, single stays single', () => {
  const m = parseSpotifyAlbum(spotifyAlbum)!;
  assert.equal(m.copyright, '© 2024 Mira Vale Music');
  assert.equal(m.phonographic, '℗ 2024 Mira Vale Music');
  assert.equal('label' in m, false);
  assert.equal(m.kind, 'single');
  assert.equal(m.upc, '196589123456');
  assert.equal(m.durationMs, 380000);
  assert.equal(m.explicit, true);
  assert.deepEqual(m.tracks[1].artists, ['Mira Vale', 'Kai']);
  assert.equal(parseSpotifyAlbum({ ...spotifyAlbum, label: ' Dream  Co ' })!.label, 'Dream Co');
  assert.equal(parseSpotifyAlbum({}), null);
});

test('spotify track gives isrc and album', () => {
  assert.deepEqual(parseSpotifyTrack(spotifyTrack), { albumId: '4aawyAB9vmqN3uQ7FjRGTy', isrc: 'USABC2400001' });
});

test('itunes album: ℗ goes to phonographic, a plain line to copyright, no label/isrc/upc', () => {
  const m = parseItunesAlbum(itunes)!;
  assert.equal(m.phonographic, '℗ 2024 Mira Vale Records');
  assert.equal(m.copyright, undefined);
  assert.equal(m.label, undefined);
  assert.equal(m.kind, 'ep');
  assert.equal(m.releaseDate, '2024-03-08');
  assert.equal(m.tracks.length, 3);
  assert.equal(m.durationMs, 530000);
  const c = parseItunesAlbum({ results: [{ ...itunes.results[0], copyright: '2024 Mira Vale' }] })!;
  assert.equal(c.copyright, '2024 Mira Vale');
  assert.equal(parseItunesAlbum({ results: [{ ...itunes.results[0], copyright: '(P) 2024 X' }] })!.phonographic, '(P) 2024 X');
});

test('ids from links', () => {
  assert.deepEqual(idsFromLinks({ spotify: 'https://open.spotify.com/track/3n3Ppam7vgaVa1iaRUc9Lp?si=x', appleMusic: 'https://music.apple.com/us/album/night-drive/1700000001?i=1700000002' }),
    { spotifyTrack: '3n3Ppam7vgaVa1iaRUc9Lp', appleSong: '1700000002', appleAlbum: '1700000001' });
  assert.deepEqual(idsFromLinks({ spotify: 'https://open.spotify.com/album/4aawyAB9vmqN3uQ7FjRGTy', appleMusic: 'https://music.apple.com/us/song/neon/99' }),
    { spotifyAlbum: '4aawyAB9vmqN3uQ7FjRGTy', appleSong: '99' });
  assert.deepEqual(idsFromLinks({ spotify: 'https://evil.com/album/abc' }), {});
});

test('manual wins, then spotify, then apple; tracks from the fullest source', () => {
  const sp = parseSpotifyAlbum(spotifyAlbum)!, ap = parseItunesAlbum(itunes)!;
  const d = displayMeta({ imported: { spotify: sp, apple: ap }, manual: { label: 'Own Label' }, fetchedAt: 1 });
  assert.deepEqual(d.label, { value: 'Own Label', from: 'you' });
  assert.deepEqual(d.copyright, { value: '© 2024 Mira Vale Music', from: 'spotify' });
  assert.deepEqual(d.phonographic, { value: '℗ 2024 Mira Vale Music', from: 'spotify' });
  assert.equal(d.genre?.from, 'apple');
  assert.equal(d.tracks.length, 3);
  assert.deepEqual(d.sources.map((s) => s.name), ['Spotify', 'Apple Music']);
  assert.equal(displayMeta({ imported: { spotify: sp }, manual: {}, fetchedAt: 1 }).label, undefined);
});

function fakeEnv() {
  const kv = new Map<string, string>();
  return { kv, env: { WAITLIST: { get: async (k: string, t?: string) => { const v = kv.get(k) ?? null; return v && t === 'json' ? JSON.parse(v) : v; }, put: async (k: string, v: string) => { kv.set(k, v); } } } as unknown as Env };
}

test('re-import keeps manual corrections; failures never throw', async () => {
  const { env } = fakeEnv();
  const real = globalThis.fetch;
  globalThis.fetch = (async () => new Response(JSON.stringify(itunes))) as typeof fetch;
  try {
    const links = { appleMusic: 'https://music.apple.com/us/album/night-drive-ep/1700000001' };
    await saveManual(env, 'r1', { label: 'Own Label', copyright: '© me' });
    let doc = await getReleaseMeta(env, 'r1', links);
    assert.equal(doc.imported.apple?.title, 'Night Drive - EP');
    assert.equal(doc.manual.label, 'Own Label');
    doc = await getReleaseMeta(env, 'r1', links, { refresh: true });
    assert.deepEqual(doc.manual, { label: 'Own Label', copyright: '© me' });
    assert.equal(displayMeta(doc).copyright?.from, 'you');
    await saveManual(env, 'r1', { label: '' });
    assert.equal((await getReleaseMeta(env, 'r1', links)).manual.label, undefined);
    globalThis.fetch = (async () => { throw new Error('down'); }) as typeof fetch;
    doc = await getReleaseMeta(env, 'r1', links, { refresh: true });
    assert.equal(doc.imported.apple?.title, 'Night Drive - EP'); // last good copy kept
  } finally { globalThis.fetch = real; }
});
