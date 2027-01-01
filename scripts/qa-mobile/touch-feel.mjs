// Resistance past the edge, with real touch events (Chromium, emulated phone). Local only.
//   BASE=http://localhost:8787 node scripts/qa-mobile/touch-feel.mjs   (after qa-profiles/seed.sh and login.mjs)
// Chromium cannot show iPhone's own rubber band; this checks only what src/scripts/rubber.ts adds and that it lets go.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8787';
const b = await chromium.launch();
let bad = 0;
const ok = (n, p, x = '') => { if (!p) bad++; console.log((p ? 'ok   ' : 'FAIL ') + n + (x !== '' ? '  ' + x : '')); };
async function open(path, opts = {}) {
  const ctx = await b.newContext({ storageState: '/tmp/qa/bogo-fixture.json', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, ...opts });
  // The welcome tips cover the page after a while: not what is being measured.
  await ctx.addInitScript(() => { if (!localStorage.getItem('opus.theme')) localStorage.setItem('opus.theme', 'light'); const c = new CSSStyleSheet(); c.replaceSync('.spot, .spot__ring, .hint { display: none !important; }'); document.adoptedStyleSheets = [c]; });
  const p = await ctx.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + path, { waitUntil: 'load' }); await p.waitForTimeout(1300);
  const cdp = await ctx.newCDPSession(p);
  const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const pull = async (x, y, dx, dy, { hold = 100, steps = 12, gap = 12 } = {}) => {
    await send('touchStart', x, y);
    for (let i = 1; i <= steps; i++) { await send('touchMove', x + dx * i / steps, y + dy * i / steps); await p.waitForTimeout(gap); }
    if (hold) await p.waitForTimeout(hold);
  };
  return { ctx, p, pull, drop: () => send('touchEnd'), errs };
}
const ty = (p, s) => p.evaluate((q) => new DOMMatrix(getComputedStyle(document.querySelector(q)).transform).m42, s);
const box = (p, s) => p.evaluate((q) => { const r = document.querySelector(q).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; }, s);

async function sheets() {
  const s = await open('/account/world'); const { p, pull, drop } = s; const D = 'dialog[data-qa]';
  const show = () => p.evaluate(() => { const d = document.querySelector('[data-report-dialog]') || document.querySelector('dialog.sheet'); d.setAttribute('data-qa', ''); d.showModal(); }).then(() => p.waitForTimeout(450));
  await show(); const r = await box(p, D);
  await pull(195, r.y + 20, 0, -200);
  const up = await ty(p, D); ok('sheet stretches up, less than the finger', up < -20 && up > -96, up.toFixed(1));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/sheet-pulled-phone.png' });
  await drop(); await p.waitForTimeout(120); const mid = await ty(p, D); ok('it is on its way back, not cut', mid < 0 && mid > up, mid.toFixed(1));
  await p.waitForTimeout(450); ok('it rests where it was', Math.abs(await ty(p, D)) < 0.5 && !(await p.evaluate((q) => document.querySelector(q).classList.contains('is-lifted'), D)));
  await pull(195, r.y + 20, 0, 50); const dn = await ty(p, D); ok('down follows the finger (less the first few pixels that decide the direction)', dn > 30 && dn <= 50, dn.toFixed(1));
  await drop(); await p.waitForTimeout(500); ok('a short slow pull does not close it', await p.evaluate((q) => document.querySelector(q).open, D));
  await pull(195, r.y + 20, 0, 84, { hold: 0, steps: 4, gap: 0 }); await drop(); await p.waitForTimeout(450); ok('a flick closes it', !(await p.evaluate((q) => document.querySelector(q).open, D)));
  await show(); await pull(195, r.y + 20, 0, 160); await drop(); await p.waitForTimeout(450); ok('a long pull closes it', !(await p.evaluate((q) => document.querySelector(q).open, D)));
  await show(); ok('it opens again in its place', Math.abs(await ty(p, D)) < 0.5 && Math.abs((await box(p, D)).y - r.y) < 1);
  await p.evaluate((q) => { const d = document.querySelector(q), t = d.querySelector('.sheet__body') || d; const f = document.createElement('div'); f.style.cssText = 'height:1600px;flex:none'; t.append(f); }, D); await p.waitForTimeout(100);
  const r2 = await box(p, D); await pull(195, r2.y + 300, 0, -200); ok('a list that can scroll scrolls instead', Math.abs(await ty(p, D)) < 0.5 && (await p.evaluate((q) => { const d = document.querySelector(q); return (d.querySelector('.sheet__body') || d).scrollTop; }, D)) > 50); await drop();
  ok('no script errors (sheets)', !s.errs.length, s.errs.join('|')); await s.ctx.close();
}
/** A dialog opened from inside a sheet (the time picker over a form), with a wheel standing at its first value. */
async function nested() {
  const s = await open('/account/world'); const { p, pull, drop } = s;
  const show = () => p.evaluate(() => {
    document.querySelectorAll('dialog[data-t]').forEach((d) => d.remove());
    const make = (n, h, into, inner) => { const d = document.createElement('dialog'); d.className = 'sheet'; d.dataset.t = n; d.innerHTML = `<div class="sheet__head"><h2 class="sheet__title">${n}</h2></div><div class="sheet__body"><div style="height:${h}px">${inner}</div></div>`; into.append(d); d.showModal(); return d; };
    const a = make('form', 420, document.body, '<input class="input" value="kept">');
    make('picker', 260, a, '<div class="wn-w" role="spinbutton" tabindex="0" style="height:160px">' + '<span>x</span>'.repeat(12) + '</div>');
  }).then(() => p.waitForTimeout(500));
  const st = () => p.evaluate(() => ['form', 'picker'].map((n) => !!document.querySelector(`dialog[data-t=${n}]`)?.open).join());
  const F = 'dialog[data-t=form]', P = 'dialog[data-t=picker]', W = P + ' .wn-w';
  await show(); let r = await box(p, P);
  await pull(195, r.y + 24, 0, 60); ok('only the top sheet moves', Math.abs(await ty(p, F)) < 0.5 && (await ty(p, P)) > 30, (await ty(p, F)).toFixed(1)); await drop(); await p.waitForTimeout(500);
  await pull(195, r.y + 24, 0, 160); await drop(); await p.waitForTimeout(500); ok('closing the top sheet keeps the form', (await st()) === 'true,false', await st());
  await show(); const w = await box(p, W); await pull(195, w.y + 40, 0, 90, { hold: 0, steps: 6, gap: 0 }); await drop(); await p.waitForTimeout(500); ok('a wheel at its first value moves no sheet', (await st()) === 'true,true', await st());
  await show(); r = await box(p, P); await pull(195, r.y + 24, 0, 30, { hold: 0, steps: 4, gap: 0 }); await drop(); await p.waitForTimeout(500); ok('a brushed tap closes nothing', (await st()) === 'true,true', await st());
  ok('no script errors (nested)', !s.errs.length, s.errs.join('|')); await s.ctx.close();
}
async function rows() {
  const s = await open('/account/world?online=one'); const { p, pull, drop } = s; const R = '.on__list';
  const n = await p.evaluate((q) => { const e = document.querySelector(q); return e ? e.scrollWidth - e.clientWidth : null; }, R);
  if (n === null) { ok('Online row present', false); return; }
  const r = await box(p, R), tr = () => p.evaluate((q) => parseFloat(getComputedStyle(document.querySelector(q)).translate) || 0, R);
  const url = p.url(), over = [];
  for (const dx of [160, -160]) {
    await pull(195, r.y + r.h / 2, dx, 0); const v = await tr(); ok(`short row gives ${dx > 0 ? 'right' : 'left'}, less than the finger`, v * Math.sign(dx) > 25 && Math.abs(v) < 110, v.toFixed(1));
    over.push(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
    if (dx > 0 && process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/row-pulled-phone.png' });
    await drop(); await p.waitForTimeout(520); ok('it comes back', (await tr()) === 0);
  }
  ok('no sideways page', over.every((o) => o <= 0), over.join()); ok('the pull is not a press', p.url() === url && !(await p.evaluate(() => document.querySelector('dialog[open]'))));
  await pull(195, r.y + r.h / 2, 0, -140); ok('up and down still scrolls the page', (await tr()) === 0 && (await p.evaluate(() => scrollY)) > 40); await drop();
  ok('no script errors (rows)', !s.errs.length, s.errs.join('|')); await s.ctx.close();
  const m = await open('/account/world?online=many'); const q = await box(m.p, R);
  await m.pull(300, q.y + q.h / 2, -200, 0); ok('a long row scrolls natively, untouched', await m.p.evaluate((x) => { const e = document.querySelector(x); return e.scrollLeft > 60 && !e.style.translate; }, R)); await m.drop(); await m.ctx.close();
}
async function world() {
  const s = await open('/world'); const { p, pull, drop } = s; const V = "[data-pv='sheet']";
  await p.waitForSelector('.wt--person .wc__hit, .ptr, .wt--person', { timeout: 8000 }).catch(() => {});
  await p.evaluate(() => (document.querySelector('.world .ptr__hit[data-open], .world .prow [data-id] a, .world .prow a, .world .wc__hit') )?.click()); await p.waitForTimeout(1400);
  if (!(await p.$(V + '.is-open'))) { ok('World card opens', false, p.url()); await s.ctx.close(); return; }
  let r = await box(p, V); for (let i = 0, was = -1; i < 20 && r.y !== was; i++) { was = r.y; await p.waitForTimeout(250); r = await box(p, V); } // its height is known once the profile is in
  await p.evaluate(() => { document.documentElement.dataset.motion = 'fluid'; }); // a slow renderer steps Motion down by itself, and then nothing stretches
  await pull(120, r.y + 14, 0, -160); const v = await ty(p, V); ok('World card stretches up', v < -20 && v > -96, v.toFixed(1));
  if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/world-pulled-phone.png' });
  await drop(); await p.waitForTimeout(700); ok('it settles, still open', Math.abs(await ty(p, V)) < 0.5 && !!(await p.$(V + '.is-open')) && !(await p.$(V + '.is-lifted')));
  await pull(120, r.y + 14, 0, 420); await drop(); await p.waitForTimeout(900); ok('and still pulls down to close', !(await p.$(V + '.is-open')));
  ok('no script errors (World)', !s.errs.length, s.errs.join('|')); await s.ctx.close();
}
async function reduced() {
  const s = await open('/account/world?online=one', { reducedMotion: 'reduce' }); const { p, pull, drop } = s;
  await p.evaluate(() => { const d = document.querySelector('[data-report-dialog]') || document.querySelector('dialog.sheet'); d.setAttribute('data-qa', ''); d.showModal(); }); await p.waitForTimeout(300);
  const r = await box(p, 'dialog[data-qa]'); await pull(195, r.y + 20, 0, -200); ok('reduced motion: no stretch', Math.abs(await ty(p, 'dialog[data-qa]')) < 0.5); await drop();
  await pull(195, r.y + 20, 0, 160); await drop(); await p.waitForTimeout(400); ok('reduced motion: a pull still closes it', !(await p.evaluate(() => document.querySelector('dialog[data-qa]').open)));
  await s.ctx.close();
}
// World draws a globe, which takes a software renderer's whole time: on its own, or the flicks are measured late.
const ran = (x) => x.catch((e) => ok('ran', false, e.message.slice(0, 200)));
await Promise.all([sheets(), nested(), rows(), reduced()].map(ran)); await ran(world());
await b.close(); console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
