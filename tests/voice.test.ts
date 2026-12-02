import test from 'node:test';
import assert from 'node:assert/strict';
import { canShare, cleanTitle, pubKey, wanted, withDtx, type Publication } from '../src/lib/voice.ts';

const pubs: Publication[] = [
  { uid: 'a', kind: 'mic', sid: 's-a', track: 'mic' },
  { uid: 'b', kind: 'mic', sid: 's-b', track: 'mic' },
  { uid: 'b', kind: 'screen', sid: 's-b', track: 'screen' },
];

test('a listener is handed everyone else’s tracks, never their own', () => {
  assert.deepEqual(wanted(pubs, 'a', []).map((p) => p.uid + ':' + p.kind), ['b:mic', 'b:screen']);
});
test('a track already received is not handed out twice', () => {
  assert.deepEqual(wanted(pubs, 'a', [pubKey(pubs[1])]).map((p) => p.kind), ['screen']);
  assert.deepEqual(wanted(pubs, 'a', pubs.map(pubKey)), []);
});
test('someone who reconnects is a new publication', () => {
  const again = [...pubs, { uid: 'b', kind: 'mic' as const, sid: 's-b2', track: 'mic' }];
  assert.deepEqual(wanted(again, 'a', pubs.map(pubKey)).map((p) => p.sid), ['s-b2']);
});
test('only one person shares a screen at a time', () => {
  assert.equal(canShare(null, 'a'), true);
  assert.equal(canShare('a', 'a'), true);
  assert.equal(canShare('b', 'a'), false);
});
test('silence is not sent: DTX is added to Opus once', () => {
  const sdp = 'v=0\r\na=rtpmap:111 opus/48000/2\r\na=fmtp:111 minptime=10;useinbandfec=1\r\na=rtpmap:96 VP8/90000\r\n';
  const once = withDtx(sdp);
  assert.match(once, /a=fmtp:111 minptime=10;useinbandfec=1;usedtx=1\r\n/);
  assert.equal(withDtx(once), once);
  assert.equal(withDtx('v=0\r\na=rtpmap:96 VP8/90000\r\n'), 'v=0\r\na=rtpmap:96 VP8/90000\r\n');
});
test('a room name is one trimmed line', () => {
  assert.equal(cleanTitle('  Hook   ideas\n tonight '), 'Hook ideas tonight');
  assert.equal(cleanTitle(42), '');
  assert.equal(cleanTitle('x'.repeat(200)).length, 60);
});
