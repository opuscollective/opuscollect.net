// Screenshots of the two profile explorations. Local server on :4321; the video still is a stand-in (YouTube is not reachable here).
import { createRequire } from 'module'; import fs from 'fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2] || '/tmp/hl-shots'; fs.mkdirSync(OUT, { recursive: true });
const dir = new URL('../../src/assets/lab/profile/', import.meta.url).pathname;
const still = dir + (fs.readdirSync(dir).find((f) => /scenic.*\.jpe?g$/i.test(f)) || fs.readdirSync(dir).find((f) => /jpe?g$/.test(f)));
const b = await chromium.launch();
for (const x of ['signature', 'editorial']) for (const [w, h, n] of [[1440, 900, 'desktop'], [390, 844, 'phone']]) for (const t of ['light', 'dark']) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: w < 500, hasTouch: w < 500, colorScheme: t });
  const p = await c.newPage();
  await p.route('**/api/highlights/thumb**', (r) => r.fulfill({ path: still, contentType: 'image/jpeg' }));
  await p.goto(`http://localhost:4321/lab/profile?x=${x}&d=${process.argv[3] || 'full'}&t=${t}&bar=0`, { waitUntil: 'networkidle' });
  await p.addStyleTag({ content: 'astro-dev-toolbar{display:none!important} .pxs-line__rule{animation:none!important}' });
  await p.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 60)); } scrollTo(0, 0); document.querySelectorAll('img[loading=lazy]').forEach((i) => { i.loading = 'eager'; }); });
  await p.waitForTimeout(1500);
  await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch {} }));
  await p.screenshot({ path: `${OUT}/${x}-${n}-${t}.jpg`, fullPage: true, type: 'jpeg', quality: 80 });
  await c.close();
}
await b.close();
