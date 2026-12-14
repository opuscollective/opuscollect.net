// Phone journey, phase 2: A discovers B, connects, B accepts, demo + audience, availability, session request, accept, message, end.
// Needs phase 1 for tags a and b at the same width. Usage: node pj-2-collab.mjs <w> <h>
import fs from 'node:fs';
import { chromium, BASE, ctxFor, T, TL, F, step, ok, body, rows, swipe, SHOTS } from './pj-lib.mjs';
const [W, H] = [+process.argv[2] || 390, +process.argv[3] || 844];
const OUT = '/tmp/pj/';
const wav = OUT + 'demo.wav';
{ const sr = 8000, n = sr * 2, buf = Buffer.alloc(44 + n * 2); buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24); buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 9000 * (1 - i / n)), 44 + i * 2); fs.writeFileSync(wav, buf); }
const SA = JSON.parse(fs.readFileSync(OUT + `state-a-${W}.json`)), SB = JSON.parse(fs.readFileSync(OUT + `state-b-${W}.json`)); const nameA = SA.name, nameB = SB.name;
const handleOf = (n) => n.toLowerCase().replace(/\s+/g, '-');
const hb = SB.handle, ha = SA.handle;
const b = await chromium.launch();
const A = await ctxFor(b, W, H, OUT + `state-a-${W}.json.ss`), B = await ctxFor(b, W, H, OUT + `state-b-${W}.json.ss`);
const a = await A.newPage(), bb = await B.newPage();
const errs = []; for (const p of [a, bb]) p.on('pageerror', (e) => errs.push(e.message));
for (const p of [a, bb]) await p.addLocatorHandler(p.locator('.hint__btn:has-text("Not now")').first(), async (el) => { await el.click().catch(() => {}); }).catch(() => {});
const sh = (p, n) => p.screenshot({ path: OUT + n + `-${W}.png` });
const dump = async (p, tag) => console.log('   >>', tag, p.url().replace(BASE, ''), '::', await body(p, 450));

await a.goto(BASE + '/discover'); await bb.goto(BASE + '/discover');
await step(W, 'A: open World from tab bar', async () => { await T(a, 'a.rail__i[href="/world"]:visible'); await a.waitForURL(/\/world/); await a.waitForTimeout(2500); }, a);
await step(W, 'A: swipe portrait row to find B', async () => {
  const tgt = a.locator(`.ptr:has-text("${nameB}") .ptr__hit`).first();
  let n = 0;
  for (; n < 6; n++) { const bx = await tgt.boundingBox(); if (bx && bx.x >= 0 && bx.x + bx.width <= W) break; const rb = await a.locator('.prow').first().boundingBox(); await swipe(a, W - 60, rb.y + rb.height / 2, -(W - 140)); }
  ok(n < 6, 'B visible after swipes'); return `${n} swipes`;
}, a);
await step(W, 'A: tap B portrait -> card', async () => { await T(a, `.ptr:has-text("${nameB}") .ptr__hit`); await a.waitForTimeout(2500); await sh(a, 'card'); if (a.url().includes(hb)) return 'NOTE: tap opened the profile page directly (no card)'; ok(await a.locator('a:has-text("View full profile")').first().isVisible(), 'view full profile'); return 'card'; }, a);
await step(W, 'A: View full profile', async () => { if (!a.url().includes(hb)) await T(a, 'a:has-text("View full profile")'); await a.waitForURL(new RegExp(hb)); await a.waitForTimeout(1500); await sh(a, 'profile-new'); }, a);
// --- connect
await step(W, 'A: Connect (sheet) + send', async () => { await T(a, 'button:has-text("Connect"):visible'); await a.waitForTimeout(600); await sh(a, 'connect-sheet'); await T(a, 'button:has-text("Send request")'); await a.waitForTimeout(1500); await dump(a, 'after send'); }, a);
await step(W, 'B: sees the request (bell -> Home For you)', async () => {
  await bb.goto(BASE + '/discover'); await bb.waitForTimeout(1500);
  await T(bb, 'a[href="/account/world#for-you"]'); await bb.waitForTimeout(2000); await sh(bb, 'foryou');
  const t = await body(bb, 600); ok(new RegExp(nameA.split(' ')[0]).test(t), 'A named in For you: ' + t); return t.slice(0, 250);
}, bb);
await step(W, 'B: accept', async () => { await T(bb, 'a:has-text("Answer")'); await bb.waitForURL(/network/); await T(bb, 'button:has-text("Accept")'); await bb.waitForTimeout(1500); await dump(bb, 'after accept'); }, bb);
// --- demo
await step(W, 'A: Demos tab -> Upload demo', async () => { await T(a, 'a.rail__i[href="/demos"]:visible'); await a.waitForURL(/\/demos/); await T(a, 'a:has-text("Upload demo"):visible'); await a.waitForURL(/demos\/new/); await a.waitForTimeout(1000); await sh(a, 'demo-new'); }, a);
await step(W, 'A: choose WAV + name', async () => { await a.setInputFiles('input[type=file]', wav); await a.waitForTimeout(2500); await F(a, 'input[name=title], input[name=name]', 'Phone Demo ' + W); await sh(a, 'demo-chosen'); await dump(a, 'demo form'); }, a);
await step(W, 'A: needs Vocals', async () => { await T(a, 'label:has-text("Vocals")'); }, a);
await step(W, 'A: audience Connections only', async () => { await T(a, 'label:has-text("Connections only")'); await sh(a, 'demo-audience'); }, a);
await step(W, 'A: confirm rights + Upload', async () => {
  const rights = a.locator('label:has-text("This is mine to share") input, input[name=rights]').first(); if (await rights.count()) { fields_note(); await rights.check({ force: true }).catch(() => {}); }
  const btn = a.locator('button[type=submit]:visible').last(); await btn.scrollIntoViewIfNeeded(); await sh(a, 'demo-bottom'); await TL(btn); await a.waitForURL(/\/demos\/[^/]+$/, { timeout: 25000 }).catch(() => {}); await a.waitForTimeout(2000); await dump(a, 'after upload');
  ok(/\/demos\/(?!new)/.test(a.url()), 'landed on demo page');
}, a);
function fields_note() {}
const demoUrl = () => a.url();
await step(W, 'B (connected) can hear it', async () => { await bb.goto(demoUrl()); await bb.waitForTimeout(2500); await sh(bb, 'b-hears'); const t = await body(bb, 400); ok(!/not found|404/i.test(t), '200 for B: ' + t); ok(await bb.locator('[data-play], .dp__play, button[aria-label*=Play i]').first().count(), 'a play control'); return t.slice(0, 160); }, bb);
// --- availability
await step(W, 'B: availability -> Open to sessions', async () => { await bb.goto(BASE + '/account/availability'); await T(bb, 'label:has-text("Open to sessions")'); await bb.waitForTimeout(800); await sh(bb, 'avail-open'); await dump(bb, 'avail'); }, bb);
await step(W, 'B: set Monday-Friday hours and Save', async () => {
  const sw = bb.locator('main label:has-text("Monday"), main label:has-text("Tuesday"), main label:has-text("Wednesday"), main label:has-text("Thursday"), main label:has-text("Friday")');
  await T(bb, 'main label:has-text("Production")');
  for (let i = 0; i < 5; i++) await TL(sw.nth(i));
  await bb.waitForTimeout(500); await sh(bb, 'avail-days'); await dump(bb, 'visitors see');
  await T(bb, 'button:has-text("Save")'); await bb.waitForTimeout(1500); await sh(bb, 'avail-saved'); const vs = (await body(bb, 3000)).match(/Visitors see[^|]*/)?.[0]; const pub = await (await a.request.get(BASE + '/api/availability/' + hb)).text(); ok(/true/.test(pub), 'published: ' + vs + ' ' + pub); return vs;
}, bb);
await step(W, 'A: open B profile, Request session', async () => {
  await a.goto(BASE + '/' + hb); await a.waitForTimeout(1500); await sh(a, 'profile-b-connected');
  await T(a, 'button:has-text("Request session"), a:has-text("Request session")'); await a.waitForTimeout(2000); await sh(a, 'request-sheet'); await dump(a, 'request sheet');
}, a);
await step(W, 'A: pick time + Send request', async () => { await T(a, '.sheet button:has-text("10:00 AM"), dialog button:has-text("10:00 AM")'); await T(a, 'button:has-text("Send request")'); await a.waitForTimeout(2000); await sh(a, 'request-sent'); return await body(a, 300); }, a);
await step(W, 'B: finds the request (bell -> For you)', async () => { await bb.goto(BASE + '/discover'); await bb.waitForTimeout(1000); await T(bb, 'a[href="/account/world#for-you"]'); await bb.waitForTimeout(1500); await sh(bb, 'b-foryou-req'); const t = await body(bb, 500); ok(/session/i.test(t), 'session request in For you: ' + t); return t.slice(0, 260); }, bb);
await step(W, 'B: open request', async () => { await T(bb, 'a:has-text("Answer")'); await bb.waitForTimeout(2000); await sh(bb, 'b-request'); await dump(bb, 'request page'); }, bb);
await step(W, 'B: Accept', async () => { await T(bb, 'button:has-text("Accept")'); await bb.waitForTimeout(2000); await sh(bb, 'b-accepted'); await dump(bb, 'accepted'); }, bb);
await step(W, 'both see the session (Sessions tab)', async () => {
  for (const p of [a, bb]) { await T(p, 'a.rail__i[href*="show=sessions"]:visible'); await p.waitForTimeout(2500); }
  await sh(a, 'a-sessions'); await sh(bb, 'b-sessions'); await dump(a, 'A sessions'); await dump(bb, 'B sessions');
}, a);
fs.writeFileSync(OUT + 'rows-2-partial.json', JSON.stringify(rows, null, 1));
fs.writeFileSync(OUT + 'ctx.json', JSON.stringify({ demo: a.url() }));
console.log('PAGEERRORS', errs);
await b.close();
