/**
 * Release and credits pages in a real browser (local only, after seed.sh, with `npx wrangler dev --port 4321 --local`).
 *   node scripts/qa-releases/shoot.mjs <outdir> [--as=bogo-qa] [--widths=390,1440] [--theme=light] [--scale=1] [--height=1400] [--top] [path[#open][@all|@sheet]...]
 * `#song-4` in a path opens that song; `@all` opens every song; `@sheet` opens everyone; `@add` opens the picker on a credits page.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const args = process.argv.slice(2), flag = (n, d) => args.find((a) => a.startsWith(`--${n}=`))?.split('=')[1] ?? d, [out, ...paths] = args.filter((a) => !a.startsWith('--'));
const base = 'http://localhost:4321', as = flag('as', 'bogo-qa'), theme = flag('theme', 'light'); fs.mkdirSync(out, { recursive: true });
const password = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url))).owner.password;
const browser = await chromium.launch();
const shot = async (width) => {
  const ctx = await browser.newContext({ viewport: { width, height: Number(flag('height', width < 700 ? '844' : '900')) }, deviceScaleFactor: Number(flag('scale', '1')), hasTouch: width < 700, colorScheme: theme });
  await ctx.request.post(base + '/api/auth/login', { data: { email: as + '@test.local', password }, headers: { origin: base } });
  await ctx.addInitScript((t) => localStorage.setItem('opus.theme', t), theme);
  await ctx.route('**/api/guide', (r) => r.abort());
  for (const p of paths) {
    const [url, act] = p.split('@'), page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(base + url, { waitUntil: 'load' }); await page.waitForTimeout(700);
    if (args.includes('--top')) await page.evaluate(() => scrollTo(0, 0)); if (act === 'all') await page.click('[data-tk-all]'); if (act === 'sheet') await page.click('[data-sheet-open="credits-all"]'); if (act === 'add') await page.click('[data-add]'); if (act === 'edit') await page.click('[data-edit]');
    await page.waitForTimeout(500);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), full = act !== 'sheet' && act !== 'add' && act !== 'edit';
    const f = `${out}/${p.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '')}-${width}.png`; await page.screenshot({ path: f, fullPage: full && args.includes('--full') });
    console.log(f, wide > 0 ? 'OVERFLOW ' + wide : '', errors.join(' | ')); await page.close();
  }
  await ctx.close();
};
await Promise.all(flag('widths', '390,1440').split(',').map(Number).map(shot));
await browser.close();
