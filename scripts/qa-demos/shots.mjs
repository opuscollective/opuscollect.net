// Screenshots of the Demo screens (LOCAL only). Usage: node scripts/qa-demos/shots.mjs <outdir> [--base=http://localhost:8853] [--login]
// --login signs the fixtures in first (storage in $QA_DIR, default /tmp/qa-demos). Phone 390 (touch) and desktop 1440, light, scale 2.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (n, d) => { const a = args.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const out = args.find((a) => !a.startsWith('--'));
const BASE = flag('base', 'http://localhost:8853'), QA = process.env.QA_DIR || '/tmp/qa-demos';
const only = flag('only', '');
const widths = flag('widths', '390,1440').split(',').map(Number);
const cfg = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
fs.mkdirSync(QA, { recursive: true }); fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
if (args.includes('--login')) for (const h of ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test']) {
  const ctx = await browser.newContext();
  const r = await ctx.request.post(`${BASE}/api/auth/login`, { data: cfg.logins[h], headers: { origin: BASE } });
  console.log('login', h, r.status());
  await ctx.storageState({ path: `${QA}/${h}.json` }); await ctx.close();
}
const SHOTS = JSON.parse(flag('shots', JSON.stringify([
  ['add-upload', 'bogo-fixture', '/demos/new'],
  ['demos-yours', 'bogo-fixture', '/demos'],
  ['post-owner', 'bogo-fixture', '/demos/qa-d-scenic'],
  ['post-listener', 'writer-test', '/demos/qa-d-scenic'],
])));
const MEDIA = new Map(JSON.parse(fs.readFileSync(new URL('../qa-profiles/media.json', import.meta.url))).map(([k, f]) => [k, `/tmp/qa-img/${f}`]));
for (const [name, who, path, act, file] of SHOTS) {
  if (only && !only.split(',').includes(name)) continue;
  for (const w of widths) {
    const phone = w < 900;
    const ctx = await browser.newContext({ viewport: { width: w, height: phone ? 844 : 900 }, deviceScaleFactor: 2, isMobile: phone, hasTouch: phone, storageState: who ? `${QA}/${who}.json` : undefined });
    await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
    await ctx.route('**/api/guide', (r) => r.abort());
    await ctx.route('**/media/**', (route) => {
      const f = MEDIA.get(decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/media\//, '')));
      return f && fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(f) }) : route.continue();
    });
    const page = await ctx.newPage();
    await page.goto(BASE + path, { waitUntil: 'load', timeout: 60000 });
    await page.waitForLoadState('networkidle', { timeout: 4000 }).catch(() => {});
    if (file) { await page.setInputFiles('[data-file]', file); await page.waitForTimeout(1500); }
    if (act) { await page.evaluate(act).catch((e) => console.log('act', e.message)); await page.waitForTimeout(900); }
    const words = await page.evaluate(() => (document.querySelector('main')?.innerText ?? document.body.innerText).split(/\s+/).filter(Boolean).length);
    await page.screenshot({ path: `${out}/${name}-${w}.png`, fullPage: true });
    console.log(name, w, page.url().replace(BASE, ''), 'words', words);
    await ctx.close();
  }
}
await browser.close();
