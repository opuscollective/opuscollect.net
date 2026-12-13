import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canDownloadFile, canSeeFile, demoAccess, parseNeeds, parsePeaks, playerHtml, sniffAudio, type AccessFacts, type FileFacts } from '../src/lib/demos.ts';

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
