// Simplified profile compositions (/lab/profile?x=a|b): every tab at five widths, six states, two themes; sheets, menu, address, playback.
// Run against a local server: npx astro dev --port 4321, then node scripts/qa-profile-simple/verify.mjs
import { createRequire } from 'module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch(); let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('FAIL', m); } };
const B = 'http://localhost:4321/lab/profile';
for (const x of ['a', 'b']) {
  for (const w of [320, 390, 768, 1024, 1440]) for (const st of ['d=real', 'd=full', 'who=limited', 'd=full&v=owner', 'd=full&live=1', 'd=real&v=owner']) for (const t of ['light', 'dark']) {
    const c = await b.newContext({ viewport: { width: w, height: 844 } }); const p = await c.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(`${B}?x=${x}&${st}&t=${t}`, { waitUntil: 'domcontentloaded' }); await p.waitForTimeout(250);
    const tabs = await p.$$eval('[data-tab]', (e) => e.map((t) => t.dataset.tab));
    for (const id of tabs) {
      await p.click(`[data-tab="${id}"]`);
      const r = await p.evaluate(() => ({ vis: [...document.querySelectorAll('[data-panel]')].filter((e) => !e.hidden).map((e) => e.dataset.panel), ov: document.documentElement.scrollWidth - innerWidth, h: document.querySelector('[data-panel]:not([hidden])').offsetHeight, hash: location.hash }));
      ok(r.vis.length === 1 && r.vis[0] === id, `${x} ${w} ${st} ${t} tab ${id} shows ${r.vis}`);
      ok(r.ov <= 0, `${x} ${w} ${st} ${t} tab ${id} overflow ${r.ov}`);
      ok(r.h > 20, `${x} ${w} ${st} ${t} tab ${id} empty panel`);
      ok(id === 'overview' ? r.hash === '' : r.hash === '#' + id, `${x} ${w} ${st} hash ${r.hash}`);
    }
    ok(errs.length === 0, `${x} ${w} ${st} errors ${errs[0]}`);
    await c.close();
  }
  // behaviour, once per composition
  const c = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await c.newPage();
  await p.goto(`${B}?x=${x}&d=full`, { waitUntil: 'networkidle' });
  await p.click('[data-tab="works"]'); await p.goBack(); ok(await p.$eval('[data-panel="overview"]', (e) => !e.hidden), x + ' back returns to overview');
  await p.goto(`${B}?x=${x}&d=full#about`, { waitUntil: 'networkidle' }); ok(await p.$eval('[data-panel="about"]', (e) => !e.hidden), x + ' deep link');
  await p.focus('[data-tab="about"]'); await p.keyboard.press('ArrowLeft'); ok(await p.$eval('[data-panel="highlights"]', (e) => !e.hidden), x + ' arrow key');
  await p.click('[data-tab="overview"]'); await p.click('.pz-all[data-go="highlights"]'); ok(await p.$eval('[data-panel="highlights"]', (e) => !e.hidden), x + ' see all');
  await p.click('[data-tab="overview"]');
  await p.click('.pz-feat__cover'); ok(await p.$eval('#pz-rel', (d) => d.open && d.querySelectorAll('[data-rs-tracks] li').length === 9), x + ' release sheet with 9 tracks'); await p.click('#pz-rel [data-sheet-close]'); await p.waitForTimeout(400);
  await p.click('[data-sheet-open="pz-req"]'); ok(await p.$eval('#pz-req', (d) => d.open), x + ' request sheet'); await p.click('#pz-req [data-sheet-close]'); await p.waitForTimeout(400);
  await p.click('.pz-dots'); ok(await p.$eval('.pz-menu', (d) => d.open), x + ' menu opens'); await p.keyboard.press('Escape'); ok(await p.$eval('.pz-menu', (d) => !d.open), x + ' menu closes');
  // playback: overview row, then the same sound's card in the Sounds tab follows it
  await p.click('.pz-minis .snd__play'); await p.waitForTimeout(1200);
  const playing = () => p.$$eval('.pz [data-card][data-state="playing"]', (e) => e.map((h) => h.dataset.sound + ':' + h.dataset.size));
  let pl = await playing(); ok(pl.includes('s-scenic-b:track'), x + ' overview sound plays ' + pl);
  await p.click('[data-tab="sounds"]'); await p.waitForTimeout(400); pl = await playing();
  ok(pl.includes('s-scenic-b:compact'), x + ' same sound shown playing in Sounds ' + pl);
  ok(await p.$eval('[data-panel="sounds"] .snd', (e) => e.getBoundingClientRect().width > 300), x + ' sounds card sized after switch');
  await p.click('[data-panel="sounds"] li:nth-child(2) .snd__play'); await p.waitForTimeout(900); pl = await playing();
  ok(pl.length > 0 && pl.every((k) => k.startsWith('s-late')), x + ' one sound at a time ' + pl);
  // visitor never sees the owner-only sound
  ok(!(await p.content()).includes('Voice memo'), x + ' visitor has no owner-only sound');
  await c.close();
}
console.log(n - bad, 'of', n, 'pass'); await b.close();
