// Screenshots of release pages against a local server (after seed.sh).
//   node scripts/qa-releases/shoot.mjs <outdir> [ids...] [--widths=390,1440] [--themes=light,dark] [--as=bogo-qa] [--view=role] [--open] [--sheet] [--scale=1] [--base=http://localhost:4321]
// --as signs in as <handle>@test.local (the qa-profiles password). --view=role shows By role. --open opens every track
// that has credits. --sheet opens the credit sheet. Files: <id>-<width>-<theme>[-suffix].png, full page.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const flag = (n, d) => (args.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1];
const pos = args.filter((a) => !a.startsWith('--'));
const outdir = pos.shift();
if (!outdir) { console.error('usage: shoot.mjs <outdir> [ids...]'); process.exit(2); }
const ids = pos.length ? pos : ['qa-r-scenic', 'qa-r-night', 'qa-r-long', 'qa-r-bare'];
const widths = flag('widths', '390,1440').split(',').map(Number);
const themes = flag('themes', 'light,dark').split(',');
const as = flag('as', ''), view = flag('view', ''), base = flag('base', 'http://localhost:4321'), scale = Number(flag('scale', '1'));
const open = args.includes('--open'), sheet = args.includes('--sheet');
fs.mkdirSync(outdir, { recursive: true });
const root = new URL('../..', import.meta.url).pathname;
// `astro dev` cannot serve /media/* (see qa-profiles/shoot.mjs), so pictures are answered from the seeded files.
const MEDIA = new Map([
  ...JSON.parse(fs.readFileSync(new URL('../qa-profiles/media.json', import.meta.url))).map(([k, f]) => [k, `/tmp/qa-img/${f}`]),
  ...JSON.parse(fs.readFileSync(new URL('./media.json', import.meta.url))).map(([k, f]) => [k, path.isAbsolute(f) ? f : path.join(root, f)]),
]);
const browser = await chromium.launch();
let state;
if (as) {
  const ctx = await browser.newContext();
  const pw = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url))).owner.password;
  const res = await ctx.request.post(`${base}/api/auth/login`, { data: { email: `${as}@test.local`, password: pw }, headers: { origin: base } });
  if (!res.ok()) { console.error('login failed', res.status(), (await res.text()).slice(0, 160)); process.exit(1); }
  state = await ctx.storageState(); await ctx.close();
}
const suffix = [as && 'as-' + as, view, open && 'open', sheet && 'sheet'].filter(Boolean).join('-');
for (const theme of themes) for (const width of widths) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale, ...(state ? { storageState: state } : {}) });
  await ctx.addInitScript(([t, v]) => { try { localStorage.setItem('opus.theme', t); if (v) localStorage.setItem('opus.credits.view', v); } catch {} }, [theme, view]);
  await ctx.route('**/api/guide', (route) => route.abort());
  await ctx.route('**/media/**', (route) => {
    const f = MEDIA.get(decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/media\//, '')));
    return f && fs.existsSync(f) ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: 'Not found' });
  });
  for (const id of ids) {
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const res = await page.goto(`${base}/r/${id}`, { waitUntil: 'load', timeout: 90000 }).catch((e) => { console.error(id, e.message); return null; });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
    if (open) await page.evaluate(() => document.querySelectorAll('.sg-tk details').forEach((d) => (d.open = true)));
    if (sheet) { await page.click('.sec-head [data-sheet-open="cr-sheet"]').catch(() => {}); await page.waitForTimeout(500); }
    await page.addStyleTag({ content: 'astro-dev-toolbar, vite-error-overlay, .hint, .announce { display: none !important }' }).catch(() => {});
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    // A phone shot is one tall screen, so the tab bar sits at the foot instead of across the middle.
    if (width < 700 && !sheet) { const h = await page.evaluate(() => document.documentElement.scrollHeight); await page.setViewportSize({ width, height: Math.min(h, 6000) }); await page.waitForTimeout(200); }
    const file = `${outdir.replace(/\/$/, '')}/${id.replace('qa-r-', '')}-${width}-${theme}${suffix ? '-' + suffix : ''}.png`;
    await page.screenshot({ path: file, fullPage: !sheet });
    console.log(res?.status() ?? 'ERR', file, overflow > 0 ? `OVERFLOW ${overflow}px` : '', errors.length ? 'ERRORS ' + errors.join(' | ') : '');
    await page.close();
  }
  await ctx.close();
}
await browser.close();
