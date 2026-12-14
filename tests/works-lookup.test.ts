import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSpotify } from '../src/server/works-parse.ts';
import { artworkHostOk, parseItunes, parseOdesli } from '../src/server/works-parse.ts';

test('iTunes results become suggestions with large artwork', () => {
  const r = parseItunes({ results: [
    { trackName: 'Blinding Lights', artistName: 'The Weeknd', collectionName: 'After Hours', artworkUrl100: 'https://is1-ssl.mzstatic.com/image/thumb/Music/abc/100x100bb.jpg', releaseDate: '2019-11-29T12:00:00Z', primaryGenreName: 'Pop', trackViewUrl: 'https://music.apple.com/us/album/x?i=1', trackCount: 14 },
    { artistName: 'No title' },
  ] });
  assert.equal(r.length, 1);
  assert.equal(r[0]!.title, 'Blinding Lights');
  assert.equal(r[0]!.releaseDate, '2019-11-29');
  assert.equal(r[0]!.kind, 'album');
  assert.match(r[0]!.artwork, /\/600x600bb\.jpg$/);
  assert.equal(r[0]!.links.appleMusic, 'https://music.apple.com/us/album/x?i=1');
});

test('bad iTunes payloads give no suggestions', () => {
  assert.deepEqual(parseItunes(null), []);
  assert.deepEqual(parseItunes({ results: 'x' }), []);
});

test('Odesli response gives title, artist, artwork and platform links', () => {
  const r = parseOdesli({
    entityUniqueId: 'SPOTIFY_SONG::1',
    entitiesByUniqueId: { 'SPOTIFY_SONG::1': { title: 'Song', artistName: 'Artist', thumbnailUrl: 'https://i.scdn.co/image/abc', type: 'song' } },
    linksByPlatform: { spotify: { url: 'https://open.spotify.com/track/1' }, appleMusic: { url: 'https://music.apple.com/x' }, youtubeMusic: { url: 'https://music.youtube.com/watch?v=1' } },
  })!;
  assert.equal(r.title, 'Song'); assert.equal(r.artist, 'Artist');
  assert.equal(r.links.spotify, 'https://open.spotify.com/track/1');
  assert.equal(r.links.youtube, 'https://music.youtube.com/watch?v=1');
  assert.equal(parseOdesli({}), null);
});

test('artwork only comes from known cover-art hosts', () => {
  assert.ok(artworkHostOk('https://is1-ssl.mzstatic.com/a.jpg'));
  assert.ok(artworkHostOk('https://i.scdn.co/image/x'));
  assert.ok(!artworkHostOk('http://is1-ssl.mzstatic.com/a.jpg'));
  assert.ok(!artworkHostOk('https://evil.example/mzstatic.com/a.jpg'));
  assert.ok(!artworkHostOk('https://mzstatic.com.evil.example/a.jpg'));
});

test('pickPreview takes the matching song from Apple hosts only', async () => {
  const { pickPreview } = await import('../src/server/works-parse.ts');
  const j = { results: [
    { trackName: 'Other Song', artistName: 'Sora Kim', previewUrl: 'https://audio-ssl.itunes.apple.com/a.m4a' },
    { trackName: 'Night Bloom (Deluxe)', artistName: 'Sora Kim & Friends', previewUrl: 'https://evil.example/x.m4a' },
    { trackName: 'Night Bloom', artistName: 'Sora Kim', previewUrl: 'https://audio-ssl.itunes.apple.com/b.m4a' },
  ] };
  assert.equal(pickPreview(j, 'Night Bloom', 'Sora Kim'), 'https://audio-ssl.itunes.apple.com/b.m4a');
  assert.equal(pickPreview(j, 'Night Bloom', 'Someone Else'), '');
  assert.equal(pickPreview(null, 'x', ''), '');
});

test('pickPreview: a mixtape takes its first song', async () => {
  const { pickPreview, firstPreview } = await import('../src/server/works-parse.ts');
  const j = { results: [
    { trackName: 'Intro', collectionName: 'Scenic', artistName: 'BallerBogo', previewUrl: 'https://audio-ssl.itunes.apple.com/1.m4a' },
    { trackName: 'Ascend', collectionName: 'Scenic', artistName: 'BallerBogo', previewUrl: 'https://audio-ssl.itunes.apple.com/2.m4a' },
  ] };
  assert.equal(pickPreview(j, 'Scenic', 'Bogo'), 'https://audio-ssl.itunes.apple.com/1.m4a');
  assert.equal(firstPreview({ results: [{ wrapperType: 'collection' }, ...j.results] }), 'https://audio-ssl.itunes.apple.com/1.m4a');
});

test('parseOembed reads each platform', async () => {
  const { parseOembed } = await import('../src/server/works-parse.ts');
  assert.deepEqual([parseOembed({ title: 'Amazing', thumbnail_url: 'https://i.scdn.co/image/x' }, 'spotify', 'https://open.spotify.com/track/1')].map((w) => [w!.title, w!.artist, w!.links.spotify, w!.artwork]), [['Amazing', '', 'https://open.spotify.com/track/1', 'https://i.scdn.co/image/x']]);
  const yt = parseOembed({ title: 'Bogo - Amazing (Official Video)', author_name: 'Bogo - Topic' }, 'youtube', 'https://youtu.be/x')!;
  assert.deepEqual([yt.title, yt.artist], ['Amazing', 'Bogo']);
  const sc = parseOembed({ title: 'Amazing by Bogo', author_name: 'Bogo' }, 'soundcloud', 'https://soundcloud.com/bogo/amazing')!;
  assert.deepEqual([sc.title, sc.artist], ['Amazing', 'Bogo']);
  assert.equal(parseOembed(null, 'spotify', 'x'), null);
});

test('Spotify tracks become suggestions', () => {
  const r = parseSpotify({ albums: { items: [] }, tracks: { items: [null, { name: 'Scenic Route', artists: [{ name: 'A' }, { name: 'B' }], external_urls: { spotify: 'https://open.spotify.com/track/1' },
    album: { name: 'Scenic', album_type: 'single', total_tracks: 1, release_date: '2026-10', images: [{ url: 'https://i.scdn.co/image/x' }] } }] } });
  assert.equal(r.length, 1);
  assert.equal(r[0]!.artist, 'A, B');
  assert.equal(r[0]!.releaseDate, '2026-10-01');
  assert.equal(r[0]!.kind, 'single');
  assert.ok(artworkHostOk(r[0]!.artwork));
});

test('typed words and your own name order the results; projects are included', async () => {
  const { rankFound, parseItunesAlbums } = await import('../src/server/works-parse.ts');
  const list = [
    { title: 'Scenic Zoo (2.0)', artist: 'TSIMECA', album: 'Scenic Zoo (2.0)' },
    { title: 'Back To You (2.0)', artist: 'TSIMECA', album: 'Scenic Zoo (2.0)' },
    { title: 'Intro', artist: 'Bogo', album: 'Scenic' },
    { title: 'Scenic', artist: 'Bogo', album: 'Scenic', project: true },
  ];
  const r = rankFound(list, 'scenic bogo');
  assert.equal(r[0]!.project, true);
  assert.equal(r[1]!.title, 'Intro');
  assert.equal(rankFound(list, 'scenic', 'Bogo')[0]!.artist, 'Bogo');
  const al = parseItunesAlbums({ results: [{ wrapperType: 'collection', collectionName: 'Scenic', artistName: 'Bogo', trackCount: 9, releaseDate: '2026-10-01T07:00:00Z', artworkUrl100: 'https://is1-ssl.mzstatic.com/a/100x100bb.jpg', collectionViewUrl: 'https://music.apple.com/us/album/scenic/1' }] });
  assert.equal(al[0]!.kind, 'album');
  assert.equal(al[0]!.project, true);
});

import { sameTitle, rankFound } from '../src/server/works-parse.ts';

test('sameTitle: one key for the same song spelled differently by Spotify and Apple', () => {
  assert.equal(sameTitle('Scenic (feat. Dre Halston)'), sameTitle('Scenic'));
  assert.equal(sameTitle('Scenic [with Dre]'), 'scenic');
  assert.equal(sameTitle('Here Comes the Sun - Remastered 2019'), sameTitle('Here Comes the Sun (Remastered)'));
  assert.equal(sameTitle('Café'), sameTitle('cafe'));
  assert.equal(sameTitle('Song (Radio Edit)'), 'song');
});

test('sameTitle keeps versions people treat as different works', () => {
  assert.notEqual(sameTitle('Scenic (Remix)'), sameTitle('Scenic'));
  assert.notEqual(sameTitle('Scenic - Live'), sameTitle('Scenic'));
  assert.notEqual(sameTitle('Scenic (Sped Up)'), sameTitle('Scenic'));
  assert.equal(sameTitle(''), '');
});

test('rankFound merges a Spotify and an Apple row that differ only by "(feat. …)"', () => {
  const r = rankFound([
    { title: 'Scenic (feat. Dre)', artist: 'Bogo', album: 'Scenic', links: { spotify: 'https://open.spotify.com/track/1' } },
    { title: 'Scenic', artist: 'Bogo', album: 'Scenic', links: { appleMusic: 'https://music.apple.com/x' }, releaseDate: '2026-10-26' },
  ], 'scenic');
  assert.equal(r.length, 1);
  assert.deepEqual(Object.keys((r[0] as { links: object }).links).sort(), ['appleMusic', 'spotify']);
});
