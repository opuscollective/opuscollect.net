// Part 3 (QA): slow 3G and failing /api on a phone, local only. Usage: node slow-fail.mjs   (needs /tmp/pj state files from pj-1)
import fs from 'node:fs';
import { chromium, BASE, ctxFor, body } from './pj-lib.mjs';
const OUT = '/tmp/p3/'; fs.mkdirSync(OUT, { recursive: true });
const SS = '/tmp/pj/state-b-390.json.ss', SB = JSON.parse(fs.readFileSync('/tmp/pj/state-b-390.json'));
const b = await chromium.launch();
const log = (...a) => console.log(...a);
async function slow(page) { const c = await page.context().newCDPSession(page); await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', { offline: false, latency: 400, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 }); return c; }
// slow 3G page loads
for (const u of ['/discover', '/world', '/demos/new']) {
  const ctx = await ctxFor(b, 390, 844, SS); const p = await ctx.newPage(); await slow(p);
  const t0 = Date.now(); const nav = p.goto(BASE + u, { waitUntil: 'commit' }).catch(() => {});
  const marks = [];
  for (const ms of [1500, 4000, 8000]) { await p.waitForTimeout(ms - (Date.now() - t0)); const t = await body(p, 160); marks.push(`${ms}ms: ${t}`); await p.screenshot({ path: OUT + `slow-${u.replace(/\W/g, '_')}-${ms}.png` }).catch(() => {}); }
  await nav; await p.waitForLoadState('load', { timeout: 60000 }).catch(() => {}); await p.waitForTimeout(1500);
  log('SLOW', u, 'load done at', Date.now() - t0, 'ms'); marks.forEach((m) => log('   ', m));
  await p.screenshot({ path: OUT + `slow-${u.replace(/\W/g, '_')}-done.png` });
  await ctx.close();
}
// demo upload on slow 3G (about 400 KB WAV)
{
  const sr = 22050, n = sr * 9, buf = Buffer.alloc(44 + n * 2); buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 9) * 8000), 44 + i * 2); fs.writeFileSync(OUT + 'big.wav', buf);
  const ctx = await ctxFor(b, 390, 844, SS); const p = await ctx.newPage(); await p.goto(BASE + '/demos/new'); await p.waitForTimeout(1500);
  await slow(p); await p.setInputFiles('input[type=file]', OUT + 'big.wav'); await p.waitForTimeout(2500); await p.fill('input[name=title], input[name=name]', 'Slow demo');
  await p.locator('label:has-text("Only me")').first().tap(); await p.locator('input[name=rights], label:has-text("This is mine to share") input').first().check({ force: true }).catch(() => {});
  const t0 = Date.now(); await p.locator('button[type=submit]:visible').last().tap();
  for (const ms of [1500, 6000]) { await p.waitForTimeout(ms - (Date.now() - t0)); log('UPLOAD', ms + 'ms:', await body(p, 240)); await p.screenshot({ path: OUT + `upload-${ms}.png` }); }
  await p.waitForURL(/\/demos\/(?!new)/, { timeout: 90000 }).catch(() => log('UPLOAD still not done at 96s'));
  log('UPLOAD finished at', Date.now() - t0, 'ms', p.url().replace(BASE, ''));
  await ctx.close();
}
// failing /api
{
  const ctx = await ctxFor(b, 390, 844, SS); const p = await ctx.newPage();
  // 1 availability Save
  await p.goto(BASE + '/account/availability'); await p.waitForTimeout(1500);
  await p.route('**/api/**', (r) => r.abort('failed'));
  await p.locator('label:has-text("Production")').first().tap(); await p.locator('button[type=submit]:visible').first().tap(); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + 'fail-avail-save.png' }); log('FAIL availability save:', (await p.locator('#opus-toast, .toast, [role=status], [role=alert]').allInnerTexts()).join(' / '));
  await p.unroute('**/api/**');
  // 2 Connect from a profile
  await p.goto(BASE + '/producer-test'); await p.waitForTimeout(1500);
  await p.route('**/api/**', (r) => r.abort('failed'));
  const cb = p.getByRole('button', { name: 'Connect', exact: true }).first();
  if (await cb.count()) { await cb.tap(); await p.waitForTimeout(500); await p.locator('button:has-text("Send request"):visible').first().tap(); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + 'fail-connect.png' }); log('FAIL connect:', (await body(p, 700)).slice(-300)); } else log('FAIL connect: no Connect button (already connected/pending)');
  await p.unroute('**/api/**');
  // 3 Discover mid-page: block then reload, and block then press a person Connect
  await p.goto(BASE + '/discover'); await p.waitForTimeout(2000);
  await p.route('**/api/**', (r) => r.abort('failed'));
  await p.reload(); await p.waitForTimeout(2500); await p.screenshot({ path: OUT + 'fail-discover-reload.png' }); log('FAIL discover with api blocked, reload:', await body(p, 300));
  const cn = p.locator('.dv button:has-text("Connect"):visible').first(); if (await cn.count()) { await cn.tap(); await p.waitForTimeout(1500); await p.screenshot({ path: OUT + 'fail-discover-connect.png' }); log('FAIL discover connect:', (await p.locator('#opus-toast, .toast, [role=status], [role=alert]').allInnerTexts()).join(' / ')); }
  await p.unroute('**/api/**');
  // 4 World search with api blocked
  await p.goto(BASE + '/world'); await p.waitForTimeout(1500); await p.route('**/api/**', (r) => r.abort('failed')); await p.locator('input[type=search], input[placeholder*="Search"]').first().fill('zzz'); await p.waitForTimeout(2500); await p.screenshot({ path: OUT + 'fail-world-search.png' }); log('FAIL world search:', await body(p, 300));
  await p.unroute('**/api/**');
  // 5 message send
  await p.goto(BASE + '/network?messages=1'); await p.waitForTimeout(2000); await p.route('**/api/**', (r) => r.abort('failed'));
  await p.screenshot({ path: OUT + 'fail-messages.png' }); log('FAIL messages open:', await body(p, 200));
  await ctx.close();
}
// Discord
{
  const ctx = await ctxFor(b, 390, 844, SS); const p = await ctx.newPage(); const hits = {};
  for (const u of ['/discover', '/world?show=sessions', '/sessions/new', '/account', '/sign-in', '/sign-up', '/account/discord']) { await p.goto(BASE + u); await p.waitForTimeout(1200); const t = await p.locator('body').innerText(); const vis = await p.evaluate(() => [...document.querySelectorAll('a,button')].filter((e) => e.getBoundingClientRect().width && /discord/i.test(e.innerText + e.getAttribute('aria-label') + (e.getAttribute('href') || ''))).map((e) => e.innerText.trim().slice(0, 30) + '→' + (e.getAttribute('href') || ''))); hits[u] = vis; }
  log('DISCORD visible controls', JSON.stringify(hits));
}
await b.close();
