import test from 'node:test';
import assert from 'node:assert/strict';
import { digitsChanged, GIVE_UP, linkWords, sideFor, sizeInName, waitFor, wish } from '../src/lib/interact.ts';

const tick = () => new Promise((r) => setTimeout(r, 0));
function rig(start = false) {
  const shown: boolean[] = [], sent: boolean[] = [], errs: string[] = []; const waiting: { ok: (v?: boolean) => void; no: (e: Error) => void }[] = [];
  const w = wish(start, { show: (v) => shown.push(v), send: (v) => { sent.push(v); return new Promise<boolean | void>((ok, no) => waiting.push({ ok, no })); }, failed: (e) => errs.push(e.message) });
  return { w, shown, sent, errs, waiting };
}
test('a wish shows at once and is sent once', async () => {
  const r = rig(); r.w.set(true); r.w.set(true);
  assert.deepEqual(r.shown, [true]); assert.deepEqual(r.sent, [true]);
  r.waiting[0]!.ok(); await tick(); assert.equal(r.w.confirmed, true); assert.equal(r.w.busy, false);
});
test('rapid presses: one request at a time, the last wish wins', async () => {
  const r = rig(); r.w.set(true); r.w.set(false); r.w.set(true); r.w.set(false);
  assert.deepEqual(r.sent, [true]);
  r.waiting[0]!.ok(); await tick(); assert.deepEqual(r.sent, [true, false]);
  r.waiting[1]!.ok(); await tick(); assert.equal(r.w.confirmed, false); assert.equal(r.shown.at(-1), false);
});
test('pressed back to where it was while the first request is out: nothing more is sent than needed', async () => {
  const r = rig(); r.w.set(true); r.w.set(false); r.w.set(true);
  r.waiting[0]!.ok(); await tick(); assert.deepEqual(r.sent, [true]); assert.equal(r.w.confirmed, true);
});
test('a refusal returns to the last confirmed state and says so once', async () => {
  const r = rig(true); r.w.set(false); r.waiting[0]!.no(new Error('No')); await tick();
  assert.deepEqual(r.shown, [false, true]); assert.deepEqual(r.errs, ['No']); assert.equal(r.w.wanted, true);
});
test('the server’s answer is believed over the guess', async () => {
  const r = rig(); r.w.set(true); r.waiting[0]!.ok(false); await tick();
  assert.equal(r.w.confirmed, false); assert.equal(r.shown.at(-1), false); assert.deepEqual(r.sent, [true]);
});
test('waiting grows and stops at thirty seconds', () => { assert.deepEqual([0, 1, 2, 3, 10].map(waitFor), [1000, 2000, 4000, 8000, 30_000]); });
test('connection words', () => {
  assert.equal(linkWords({ up: false, offline: false, tries: 2, inMs: 2400 }).text, 'Reconnecting in 3s');
  assert.equal(linkWords({ up: false, offline: true, tries: 9, inMs: 0 }).text, 'You’re offline');
  assert.deepEqual(linkWords({ up: false, offline: false, tries: GIVE_UP, inMs: 9000 }), { text: 'Couldn’t reconnect', retry: true });
});
test('a picture’s size is read from its name only', () => {
  assert.deepEqual(sizeInName('/media/po/a/pic-x9_-1600x1067.jpg'), { w: 1600, h: 1067 });
  assert.equal(sizeInName('/media/po/a/pic-x9.jpg'), null); assert.equal(sizeInName('/media/a-0x5.jpg'), null);
});
test('a menu opens up only when there is no room below and more above', () => {
  assert.equal(sideFor({ top: 100, bottom: 140, h: 200, viewTop: 0, viewBottom: 800 }), 'down');
  assert.equal(sideFor({ top: 700, bottom: 740, h: 200, viewTop: 0, viewBottom: 800 }), 'up');
  assert.equal(sideFor({ top: 100, bottom: 140, h: 900, viewTop: 0, viewBottom: 800 }), 'down');
});
test('only the digits that change move', () => {
  assert.deepEqual(digitsChanged('1,204', '1,209'), [false, false, false, false, true]);
  assert.deepEqual(digitsChanged('99', '100'), [true, true, true]);
});
