import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoPath, demoPreviewMeta, demoSlug, shortId, slugCandidates, slugOwns, titleSlug, linkPlayerHtml, artSrc, audienceOf, canDownloadFile, canSeeFile, demoAccess, parseNeeds, parsePeaks, playerHtml, sniffAudio, type AccessFacts, type FileFacts } from '../src/lib/demos.ts';

const base: AccessFacts = { isOwner: false, status: 'active', visibility: 'private', member: true, blocked: false, access: null };
const file: FileFacts = { role: 'version', isCurrent: true, uploaderIsViewer: false, downloadable: true, review: '', status: 'active' };

test('a private Demo is its owner’s alone, even when access rows are left over', () => {
  assert.equal(demoAccess(base).role, 'none');
  assert.equal(demoAccess({ ...base, access: { canDownload: true, canContribute: true } }).role, 'none');
  assert.equal(demoAccess({ ...base, isOwner: true }).role, 'owner');
});

test('shared: only the people given access; nobody else', () => {
  assert.equal(demoAccess({ ...base, visibility: 'shared' }).role, 'none');
  const c = demoAccess({ ...base, visibility: 'shared', access: { canDownload: false, canContribute: true } });
  assert.deepEqual([c.role, c.listen, c.download, c.contribute], ['collab', true, false, true]);
});

test('public means listening, never downloading or contributing', () => {
  const a = demoAccess({ ...base, visibility: 'public' });
  assert.deepEqual([a.role, a.listen, a.download, a.contribute, a.request], ['listener', true, false, false, true]);
  assert.equal(canSeeFile(a, file), true);
  assert.equal(canDownloadFile(a, file), false);
  assert.equal(canSeeFile(a, { ...file, isCurrent: false }), false, 'older versions stay inside');
  assert.equal(canSeeFile(a, { ...file, role: 'file' }), false, 'project files stay inside');
});

test('someone who is not a confirmed member, is blocked, or looks at a removed Demo gets nothing', () => {
  assert.equal(demoAccess({ ...base, visibility: 'public', member: false }).role, 'none');
  assert.equal(demoAccess({ ...base, visibility: 'public', blocked: true }).role, 'none');
  assert.equal(demoAccess({ ...base, visibility: 'public', status: 'removed' }).role, 'none');
  assert.equal(demoAccess({ ...base, visibility: 'public', status: 'pending' }).role, 'none');
});

test('downloading needs both the person’s permission and the file’s', () => {
  const can = demoAccess({ ...base, visibility: 'shared', access: { canDownload: true, canContribute: false } });
  const cannot = demoAccess({ ...base, visibility: 'shared', access: { canDownload: false, canContribute: true } });
  assert.equal(canDownloadFile(can, file), true);
  assert.equal(canDownloadFile(can, { ...file, downloadable: false }), false);
  assert.equal(canDownloadFile(cannot, file), false);
  assert.equal(canDownloadFile(cannot, { ...file, role: 'contribution', uploaderIsViewer: true, downloadable: false }), true, 'their own upload is always theirs');
});

test('a collaborator sees their own contribution and accepted ones, not other people’s pending ones', () => {
  const c = demoAccess({ ...base, visibility: 'shared', access: { canDownload: true, canContribute: true } });
  const other: FileFacts = { ...file, role: 'contribution', isCurrent: false, review: 'new' };
  assert.equal(canSeeFile(c, other), false);
  assert.equal(canSeeFile(c, { ...other, review: 'accepted' }), true);
  assert.equal(canSeeFile(c, { ...other, uploaderIsViewer: true }), true);
  assert.equal(canSeeFile(demoAccess({ ...base, isOwner: true }), other), true);
  assert.equal(canSeeFile(c, { ...file, status: 'pending' }), false, 'an unfinished upload is nobody’s');
});

test('files are checked by their first bytes, not their name', () => {
  const b = (s: string, n = 16) => { const u = new Uint8Array(n); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
  assert.equal(sniffAudio(b('RIFF\0\0\0\0WAVEfmt '), 'wav'), true);
  assert.equal(sniffAudio(b('fLaC'), 'flac'), true);
  assert.equal(sniffAudio(b('ID3'), 'mp3'), true);
  assert.equal(sniffAudio(b('\0\0\0\x20ftypM4A '), 'm4a'), true);
  assert.equal(sniffAudio(b('<html><script>'), 'mp3'), false);
  assert.equal(sniffAudio(b('MZ'), 'wav'), false);
  assert.equal(sniffAudio(b('RIFF\0\0\0\0WAVEfmt '), 'exe'), false);
});

test('a waveform is drawn only from measured numbers', () => {
  assert.equal(parsePeaks(''), null);
  assert.equal(parsePeaks('1,2,3'), null);
  assert.equal(parsePeaks(Array(40).fill('abc').join(',')), null);
  assert.equal(parsePeaks(Array(40).fill(140).join(',')), null);
  assert.equal(parsePeaks(Array(40).fill(50).join(','))?.length, 40);
  assert.match(playerHtml({ src: '/x', title: 'T', ms: 1000, peaks: null }), /dp--flat/);
  assert.doesNotMatch(playerHtml({ src: '/x', title: 'T', ms: 1000, peaks: null }), /<path d="M1 /);
  assert.match(playerHtml({ src: '/x', title: '<b>', ms: 61000, peaks: Array(40).fill(50) }), /&lt;b&gt;[\s\S]*1:01/);
});

test('needs keep only known keys', () => {
  assert.deepEqual(parseNeeds('vocals,nonsense,mixing,vocals'), ['vocals', 'mixing']);
  assert.deepEqual(parseNeeds(['feedback', 7]), ['feedback']);
});

const shared = { ...base, visibility: 'shared' as const };

test('connections only: a connection listens like a public listener; others get nothing', () => {
  const a = demoAccess({ ...shared, audience: 'connections', isConnection: true });
  assert.deepEqual([a.role, a.listen, a.download, a.contribute, a.request], ['listener', true, false, false, true]);
  assert.equal(canSeeFile(a, file), true);
  assert.equal(canSeeFile(a, { ...file, isCurrent: false }), false);
  assert.equal(demoAccess({ ...shared, audience: 'connections', isConnection: false }).role, 'none');
  assert.equal(demoAccess({ ...shared, audience: 'connections', isConnection: true, hasLink: true, member: false }).role, 'none', 'unconfirmed');
  assert.equal(demoAccess({ ...shared, audience: 'link', isConnection: true }).role, 'none', 'a connection is not a link holder');
});

test('private link: a listener only with the token', () => {
  assert.equal(demoAccess({ ...shared, audience: 'link', hasLink: false }).role, 'none');
  const a = demoAccess({ ...shared, audience: 'link', hasLink: true });
  assert.deepEqual([a.role, a.listen, a.download], ['listener', true, false]);
  assert.equal(demoAccess({ ...shared, audience: 'connections', hasLink: true }).role, 'none', 'a token means nothing on another audience');
  assert.equal(demoAccess({ ...shared, audience: '', hasLink: true, isConnection: true }).role, 'none', 'people you add stays closed');
});

test('only me ignores connections, links and rows; removed and blocked close everything', () => {
  assert.equal(demoAccess({ ...base, audience: 'link', hasLink: true, isConnection: true, access: { canDownload: true, canContribute: true } }).role, 'none');
  for (const extra of [{ status: 'removed' as const }, { blocked: true }]) {
    assert.equal(demoAccess({ ...shared, audience: 'connections', isConnection: true, ...extra }).role, 'none');
    assert.equal(demoAccess({ ...shared, audience: 'link', hasLink: true, ...extra }).role, 'none');
    assert.equal(demoAccess({ ...shared, audience: 'link', hasLink: true, access: { canDownload: true, canContribute: true }, ...extra }).role, 'none');
  }
  assert.equal(demoAccess({ ...shared, audience: 'link', hasLink: true, status: 'pending' }).role, 'none');
});

test('a collaborator keeps the collaborator role whatever the audience', () => {
  for (const audience of ['', 'connections', 'link'] as const) {
    const a = demoAccess({ ...shared, audience, isConnection: true, hasLink: true, access: { canDownload: true, canContribute: false } });
    assert.deepEqual([a.role, a.download, a.contribute], ['collab', true, false]);
  }
});

test('audienceOf names what the member sees', () => {
  assert.equal(audienceOf('public', ''), 'public');
  assert.equal(audienceOf('private', 'link'), 'private');
  assert.equal(audienceOf('shared', 'connections'), 'connections');
  assert.equal(audienceOf('shared', 'link'), 'link');
  assert.equal(audienceOf('shared', ''), 'people');
  assert.equal(audienceOf('shared', undefined), 'people');
});

test('the permanent address: words, then the short id', () => {
  assert.equal(titleSlug('Waiting On You (v2)'), 'waiting-on-you-v2');
  assert.equal(titleSlug('For A&R'), 'for-a-and-r');
  assert.equal(titleSlug('Beyoncé'), 'beyonce');
  assert.equal(titleSlug('!!!'), '');
  assert.ok(titleSlug('word '.repeat(40)).length <= 60 && !titleSlug('word '.repeat(40)).endsWith('-'));
  assert.equal(shortId('Ab-_cdEFgh123456'), 'Ab-_cdEF');
  assert.equal(demoSlug('Late Light', 'Ab-_cdEFgh123456'), 'late-light-Ab-_cdEF');
  assert.equal(demoSlug('!!!', 'Ab-_cdEFgh123456'), 'Ab-_cdEF');
  assert.equal(demoPath({ id: 'Ab-_cdEFgh123456', title: 'Late Light', handle: 'bogo' }), '/bogo/sounds/late-light-Ab-_cdEF');
  assert.equal(demoPath({ id: 'Ab-_cdEFgh123456', title: 'Late Light', handle: null }), '/sounds/Ab-_cdEFgh123456');
  assert.equal(demoPath({ id: 'x1', title: 'T', handle: 'b' }, 'tok&en'), '/b/sounds/t-x1?k=tok%26en');
});

test('a slug is read from its end; the words never decide which Demo it is', () => {
  const id = 'Ab-_cdEFgh123456';
  const slug = demoSlug('Late Light', id);
  const c = slugCandidates(slug);
  assert.equal(c.prefix, 'Ab-_cdEF');
  assert.ok(slugOwns(slug, id));
  assert.ok(slugOwns('any-other-words-' + shortId(id), id));
  assert.ok(slugOwns(shortId(id), id));
  assert.equal(slugOwns('late-light-Xb-_cdEF', id), false);
  assert.equal(slugOwns('late-lightAb-_cdEF', id), false);
  // Short fixture ids are found exactly.
  assert.ok(slugCandidates('for-a-and-r-qa-d-ar').exact.includes('qa-d-ar'));
  // Anything outside the id alphabet is nothing.
  assert.deepEqual(slugCandidates('a/b'), { exact: [], prefix: null });
  assert.deepEqual(slugCandidates('a%2e'), { exact: [], prefix: null });
});

test('link previews: never for anything but a live public Demo, and never while the switch is off', () => {
  const d = { status: 'active', title: 'T', ownerName: 'O', context: '', artwork: null, url: '/o/demos/t-x' };
  for (const visibility of ['private', 'shared'] as const) {
    assert.equal(demoPreviewMeta({ ...d, visibility }, true), null, visibility);
    assert.equal(demoPreviewMeta({ ...d, visibility }), null);
  }
  // Connections only, private link and only me are all stored as shared or private.
  for (const [visibility, a] of [['shared', 'connections'], ['shared', 'link'], ['shared', 'people'], ['private', '']] as const) {
    assert.notEqual(audienceOf(visibility, a), 'public');
    assert.equal(demoPreviewMeta({ ...d, visibility }, true), null, a || 'only me');
  }
  assert.equal(demoPreviewMeta({ ...d, visibility: 'public' }), null, 'off by default');
  assert.equal(demoPreviewMeta({ ...d, visibility: 'public', status: 'removed' }, true), null);
  assert.equal(demoPreviewMeta({ ...d, visibility: 'public' }, true)?.title, 'T · O');
});

test('a link Demo opens on the provider; no frame unless one is asked for', () => {
  const h = linkPlayerHtml({ url: 'https://untitled.stream/track/x"y', provider: 'untitled', name: '[untitled]', title: 'T' });
  assert.match(h, /Listen on \[untitled\]/);
  assert.match(h, /rel="noopener noreferrer nofollow"/);
  assert.doesNotMatch(h, /iframe|data-embed/);
  assert.doesNotMatch(h, /x"y/);
  assert.equal(artSrc('d1', null), null);
  assert.equal(artSrc('d1', 'demo/d1/art-abc.jpg', 'k k'), '/api/demos/d1/art?v=art-abc&k=k%20k');
});
