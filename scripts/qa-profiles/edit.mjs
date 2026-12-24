/**
 * Edit profile, end to end, in a real browser against a local build (never a live site):
 *   npx wrangler dev --port 4321 --local   then   STATE=/tmp/qa/bogo-fixture.json node scripts/qa-profiles/edit.mjs
 * Changes a fixture member and puts most of it back. Checks saving, undo, refusals, lost connections, rapid presses, order,
 * the preview, both crop dialogs and leaving. Counts the presses each everyday task takes.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:4321', STATE = process.env.STATE || '/tmp/qa/bogo-fixture.json', PIC = process.env.PIC || '/tmp/qa-img/banner-fx.jpg';
if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('Local only.');
let ok = 0, bad = 0;
const t = (name, pass, extra = '') => { pass ? ok++ : bad++; if (!pass) console.log('FAIL', name, extra); };
const b = await chromium.launch();
async function run(w) {
  const phone = w < 700, c = await b.newContext({ storageState: STATE, viewport: { width: w, height: phone ? 844 : 900 }, isMobile: phone, hasTouch: phone });
  await c.route('**/api/guide', (r) => r.abort());
  await c.route('**/media/**', (r) => r.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(PIC) }));
  const p = await c.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  const n = (s) => w + ' ' + s, get = () => p.evaluate(() => fetch('/api/profile/identity').then((r) => r.json())), st = () => p.textContent('[data-st-t]');
  const saved = async () => { await p.waitForFunction(() => /^(Saved|Undone|Not saved)$/.test(document.querySelector('[data-st-t]').textContent), null, { timeout: 8000 }).catch(() => {}); };
  const change = async (f) => { const r = p.waitForResponse((r) => r.url().endsWith('/api/profile/identity') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null); await f(); await r; await p.waitForTimeout(60); };
  const press = (s) => p.locator(s).evaluate((e) => e.click());
  await p.goto(BASE + '/account/profile'); await p.waitForTimeout(500);
  t(n('no sideways overflow'), await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const was = await get();

  // Text saves by itself and can be undone.
  await change(() => p.fill('[data-f="facts.workingOn"]', 'Test line ' + w)); await saved();
  t(n('text saved'), (await get()).identity.facts.workingOn === 'Test line ' + w, await st());
  await change(() => p.click('[data-undo]')); await saved();
  t(n('undo'), (await get()).identity.facts.workingOn === was.identity.facts.workingOn); t(n('undo painted'), await p.inputValue('[data-f="facts.workingOn"]') === was.identity.facts.workingOn);

  // One press shows or hides; the words stay; many quick presses end on the last one.
  await change(() => press('[data-vis="tools"] [data-vis-s]')); await saved();
  let g = await get(); t(n('hidden'), g.identity.vis.tools === 'me'); t(n('kept while hidden'), g.identity.facts.tools.length === was.identity.facts.tools.length);
  for (let i = 0; i < 7; i++) await press('[data-vis="tools"] [data-vis-s]'); await p.waitForTimeout(1500);
  t(n('seven quick presses end on'), (await get()).identity.vis.tools === 'all');
  await change(() => press('[data-vis="tools"] [data-vis-a]')); t(n('connections only'), (await get()).identity.vis.tools === 'connections');
  await change(() => press('[data-vis="tools"] [data-vis-a]'));

  // Two changes while a slow save is on its way both arrive.
  await p.route('**/api/profile/identity', async (r) => { if (r.request().method() === 'POST') await new Promise((s) => setTimeout(s, 500)); await r.continue(); });
  await press('[data-vis="rotation"] [data-vis-s]'); await p.waitForTimeout(350); await press('[data-vis="influences"] [data-vis-s]'); await p.waitForTimeout(2200);
  g = await get(); t(n('overlapping saves'), g.identity.vis.rotation === 'me' && g.identity.vis.influences === 'me'); await p.unroute('**/api/profile/identity');
  await press('[data-vis="rotation"] [data-vis-s]'); await press('[data-vis="influences"] [data-vis-s]'); await p.waitForTimeout(900);

  // No connection: said, kept, retried.
  await c.setOffline(true); await p.fill('[data-f="facts.philosophy"]', 'Offline words'); await p.waitForTimeout(1300);
  t(n('offline says so'), /Couldn’t save/.test(await st()) && await p.isVisible('[data-retry]')); await c.setOffline(false); await p.waitForTimeout(1000);
  if (await p.isVisible('[data-retry]')) await p.click('[data-retry]'); await p.waitForTimeout(600);
  t(n('sent after coming back'), (await get()).identity.facts.philosophy === 'Offline words'); await change(() => p.fill('[data-f="facts.philosophy"]', was.identity.facts.philosophy));

  // A refused field says why beside itself, and the rest is kept.
  await p.selectOption('[data-b="month"]', '2'); await p.fill('[data-b="day"]', '30'); await p.waitForTimeout(1600);
  t(n('30 February refused'), await p.locator('[data-row="birth"] .pe-err').count() === 1); t(n('birthday untouched'), JSON.stringify((await get()).identity.birth) === JSON.stringify(was.identity.birth), JSON.stringify([(await get()).identity.birth, was.identity.birth]));
  await p.fill('[data-b="year"]', String(new Date().getFullYear() - 10)); await p.fill('[data-b="day"]', '3'); await p.waitForTimeout(1600);
  t(n('under 18 refused'), JSON.stringify((await get()).identity.birth) === JSON.stringify(was.identity.birth));
  await p.selectOption('[data-b="month"]', String(was.identity.birth.month)); await p.fill('[data-b="day"]', String(was.identity.birth.day)); await change(() => p.fill('[data-b="year"]', String(was.identity.birth.year)));

  // Showing both age and birthday asks first.
  await press('[data-vis="birthday"] [data-vis-s]'); await p.waitForTimeout(400);
  t(n('both asks'), await p.getByText('Keep one').isVisible()); await p.getByText('Keep one').click(); await p.waitForTimeout(500);
  t(n('kept one'), (await get()).identity.vis.birthday === 'me' && !(await p.isChecked('[data-vis="birthday"] [data-vis-s]')));

  // The username asks first.
  await p.fill('[data-handle]', 'somebody-else'); await p.keyboard.press('Enter'); await p.waitForTimeout(500);
  t(n('username asks'), await p.getByText('Change your username?').isVisible()); await p.getByText('Keep it').click(); await p.waitForTimeout(500);
  t(n('username kept'), (await get()).profile.handle === was.profile.handle && await p.inputValue('[data-handle]') === was.profile.handle);

  // Short words.
  await change(async () => { await p.fill('[data-tags="tools"] input', 'Tape echo'); await p.keyboard.press('Enter'); }); t(n('tool added'), (await get()).identity.facts.tools.includes('Tape echo'));
  await change(() => p.click('[data-tags="tools"] li[data-v="Tape echo"] button')); t(n('tool removed'), !(await get()).identity.facts.tools.includes('Tape echo'));

  // Order: arrow keys, then a drag.
  const first = await p.getAttribute('[data-sort] li:first-child', 'data-k');
  await p.focus(`[data-sort] li:first-child [data-grip]`); await change(() => p.keyboard.press('ArrowDown')); t(n('moved with a key'), (await get()).identity.page.order[1] === first);
  await p.locator(`[data-k="${first}"] [data-grip]`).scrollIntoViewIfNeeded(); await p.evaluate((k) => document.querySelector(`[data-k="${k}"]`).scrollIntoView({ block: 'center' }), first); await p.waitForTimeout(200);
  const box = await p.locator(`[data-k="${first}"] [data-grip]`).boundingBox();
  await change(async () => { await p.mouse.move(box.x + 20, box.y + 20); await p.mouse.down(); await p.mouse.move(box.x + 20, box.y - 25, { steps: 5 }); await p.mouse.move(box.x + 20, box.y - 50, { steps: 5 }); await p.mouse.up(); });
  t(n('moved by dragging'), (await get()).identity.page.order[0] === first, JSON.stringify((await get()).identity.page.order));

  // Crops.
  await p.evaluate(() => scrollTo(0, 0)); await p.click('[data-cam="cover"]'); await p.waitForTimeout(200); await p.click('[data-frame]'); await p.waitForTimeout(500);
  t(n('banner dialog'), await p.isVisible('[data-stage]'));
  await p.locator('[data-k="zoom"]').fill('1.6'); await p.locator('[data-k="dim"]').fill('30'); const s = await p.locator('[data-stage]').boundingBox();
  await p.mouse.move(s.x + s.width / 2, s.y + s.height / 2); await p.mouse.down(); await p.mouse.move(s.x + s.width / 2 + 40, s.y + s.height / 2 - 20, { steps: 4 }); await p.mouse.up();
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/banner-${w}.png` });
  await change(() => p.click('dialog[open] [data-done]')); await p.waitForTimeout(500); g = await get();
  t(n('banner framing'), g.identity.facts.look.zoom === 1.6 && g.identity.facts.look.dim === 30 && g.identity.facts.look.x < 50, JSON.stringify([g.identity.facts.look, g.identity.page.bannerY]));
  await change(() => p.click('[data-undo]')); t(n('banner undo'), (await get()).identity.facts.look.zoom === was.identity.facts.look.zoom);
  await p.setInputFiles('[data-upload="photo"]', PIC); await p.waitForTimeout(700); t(n('photo crop opens'), await p.locator('dialog[open] [data-zoom]').count() === 1);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/photo-${w}.png` });
  const up = p.waitForResponse((r) => r.url().includes('/api/profile/image'), { timeout: 8000 }).catch(() => null); await p.locator('dialog[open] [data-done], dialog[open] [data-use], dialog[open] .btn-app:not(.btn-app--ghost)').last().click(); const ur = await up; t(n('photo uploads'), ur?.status() === 200, ur?.status()); await p.waitForTimeout(500);

  // The preview.
  await p.evaluate(() => scrollTo(0, 0)); await p.click('[data-pv-open]'); await p.waitForTimeout(2500); let f = p.frames().find((x) => x.url().includes('embed=1'));
  t(n('preview opens'), !!f && f.url().includes('as=visitor')); t(n('preview has no owner controls'), f && await f.locator('a[href="/account/profile"]:visible').count() === 0);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/preview-${w}.png` });
  await press('[name="pv-as"][value=""]'); await p.waitForTimeout(2500); f = p.frames().filter((x) => x.url().includes('embed=1')).pop();
  const ed = f && await f.locator('[data-edit]').count(); t(n('tap to edit has targets'), ed > 0, ed);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/tap-${w}.png` });
  if (ed) { await f.locator('[data-edit="displayName"]').first().click({ timeout: 3000, position: { x: 20, y: 12 } }).catch((e) => t(n('tap name'), false, e.message.slice(0, 120))); await p.waitForTimeout(900); t(n('tap lands on the row'), await p.evaluate(() => document.activeElement?.id === 'pe-name')); }

  // Leaving at once still saves.
  await p.fill('[data-f="facts.workingOn"]', 'Left early'); await p.goto(BASE + '/account'); await p.waitForTimeout(900); t(n('saved on leaving'), (await get()).identity.facts.workingOn === 'Left early');
  await p.evaluate((v) => fetch('/api/profile/identity', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(v) }), { facts: { workingOn: was.identity.facts.workingOn } });
  t(n('no page errors'), !errs.length, errs.join(' | ')); await c.close();
}
// One after the other: both change the same member.
for (const w of (process.env.W || '1440,390').split(',')) await run(Number(w));
await b.close(); console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
