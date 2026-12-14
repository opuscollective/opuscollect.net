// Screenshots of profile pages. Usage:
//   node scripts/qa-profiles/shoot.mjs <outdir> [handles...] [--widths=390,1440] [--themes=light,dark] [--owner] [--base=http://localhost:4321]
// No handles = the nine fixtures. --owner signs in with /tmp/qa/owner.json (run login.mjs first) and adds "-owner" to the names.
// Files: <handle>-<width>-<theme>[-owner].png, full page, deviceScaleFactor 1. Theme is localStorage 'opus.theme' (set before load).
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const FIXTURES = ['bogo-fixture', 'new-test', 'one-test', 'disco-test', 'producer-test', 'writer-test', 'multi-test', 'long-test', 'photo-test'];
const args = process.argv.slice(2);
const flag = (n, d) => (args.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1];
const pos = args.filter((a) => !a.startsWith('--'));
const outdir = pos.shift();
if (!outdir) { console.error('usage: shoot.mjs <outdir> [handles...] [--widths=390,1440] [--themes=light,dark] [--owner]'); process.exit(2); }
const handles = pos.length ? pos : FIXTURES;
const widths = flag('widths', '390,1440').split(',').map(Number);
const themes = flag('themes', 'light').split(',');
const owner = args.includes('--owner');
// --as=<handle>: signed in as that fixture (/tmp/qa/<handle>.json from login.mjs); adds "-as-<handle>" to the names.
const as = flag('as', '');
const base = flag('base', 'http://localhost:4321');
fs.mkdirSync(outdir, { recursive: true });
// `astro dev` cannot serve /media/* (the route hands request.headers to R2 through the platform proxy: "Cannot stringify
// arbitrary non-POJOs", the request hangs). So the images are answered here from the same files seed.sh uploaded.
const MEDIA = new Map(JSON.parse(fs.readFileSync(new URL('./media.json', import.meta.url))).map(([k, f]) => [k, `/tmp/qa-img/${f}`]));
const browser = await chromium.launch();
for (const theme of themes) for (const width of widths) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: 1, ...(owner ? { storageState: '/tmp/qa/owner.json' } : as ? { storageState: `/tmp/qa/${as}.json` } : {}) });
  await ctx.addInitScript((t) => { try { localStorage.setItem('opus.theme', t); } catch {} }, theme);
  await ctx.route('**/api/guide', (route) => route.abort()); // feature hints would cover the page being judged
  await ctx.route('**/media/**', (route) => {
    const key = decodeURIComponent(new URL(route.request().url()).pathname.replace(/^\/media\//, ''));
    const f = MEDIA.get(key);
    return f ? route.fulfill({ status: 200, contentType: 'image/jpeg', body: fs.readFileSync(f) }) : route.fulfill({ status: 404, body: 'Not found' });
  });
  for (const h of handles) {
    const page = await ctx.newPage();
    const res = await page.goto(`${base}/${h}`, { waitUntil: 'load', timeout: 60000 }).catch((e) => { console.error(h, e.message); return null; });
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {}); // pages with a live connection never go fully idle
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    // Lazy images: scroll through once so everything loads, then return to the top for the full-page capture.
    await page.evaluate(async () => { for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 120)); } window.scrollTo(0, 0); });
    await page.waitForTimeout(900); // let scroll-driven header states settle back to the top
    await page.waitForLoadState('networkidle', { timeout: 3000 }).catch(() => {});
    await page.addStyleTag({ content: 'astro-dev-toolbar, vite-error-overlay, .hint, .announce { display: none !important } [data-guide-on] { outline: none !important; box-shadow: none !important }' }).catch(() => {});
    const file = `${outdir.replace(/\/$/, '')}/${h.replace(/[\/?=&]/g, '_')}-${width}-${theme}${owner ? '-owner' : as ? '-as-' + as : ''}.png`;
    await page.screenshot({ path: file, fullPage: true });
    console.log(res?.status() ?? 'ERR', file);
    await page.close();
  }
  await ctx.close();
}
await browser.close();
