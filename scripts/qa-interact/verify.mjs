// Everyday interactions, checked in a real browser against a local server with the feed fixtures (scripts/qa-feed/seed.mjs
// and scripts/qa-interact/bulk.sql). BASE, STATE (a signed-in storage state), STATE2 (another member). About a minute.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const BASE = process.env.BASE || 'http://localhost:8787', STATE = process.env.STATE || '/tmp/qa/bogo-fixture.json', STATE2 = process.env.STATE2 || '/tmp/qa/writer-test.json';
const only = process.argv[2];
let pass = 0; const bad = [];
const ok = (name, v, more = '') => { if (v) pass++; else { bad.push(name + (more ? ' [' + more + ']' : '')); console.log('FAIL', name, more); } };
const b = await chromium.launch();
const HOME = BASE + '/account/world';
const errs = [];
async function at(url, o = {}) {
  const c = await b.newContext({ storageState: o.state ?? STATE, viewport: o.vp ?? { width: 1440, height: 900 }, hasTouch: !!o.touch, reducedMotion: o.reduced ? 'reduce' : 'no-preference' });
  const p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message));
  await p.route('**/api/guide*', (r) => r.abort());
  await p.goto(url); await p.waitForTimeout(500);
  return { c, p };
}
const T = {
  async optimistic() {
    const { c, p } = await at(HOME);
    const btn = p.locator('[data-act="like"]').first(), on = () => btn.getAttribute('aria-pressed');
    const was = await on(), n0 = await btn.locator('[data-n]').textContent();
    let calls = 0;
    await p.route('**/api/posts/*', async (r) => { calls++; await new Promise((x) => setTimeout(x, 700)); await r.continue(); });
    await btn.click(); await p.waitForTimeout(60);
    ok('a like shows at once on a slow line', (await on()) !== was);
    for (let i = 0; i < 4; i++) await btn.click();
    await p.waitForTimeout(3200);
    ok('five fast presses end where the finger left it', (await on()) !== was);
    ok('five fast presses send at most three requests', calls <= 3, String(calls));
    const said = await btn.locator('[data-n]').textContent();
    await p.reload(); await p.waitForTimeout(500);
    ok('the server agrees after a reload', (await on()) !== was && (await btn.locator('[data-n]').textContent()) === said, `${n0}->${said}`);
    await p.unroute('**/api/posts/*');
    await btn.click(); await p.waitForTimeout(500);
    ok('undone again', (await on()) === was);
    await p.route('**/api/posts/*', (r) => r.fulfill({ status: 500, json: { error: 'No.' } }));
    await btn.click(); await p.waitForTimeout(400);
    ok('a refusal puts the like and its count back', (await on()) === was && (await btn.locator('[data-n]').textContent()) === n0);
    ok('and says so', await p.locator('.toast').count() > 0);
    await c.close();
  },
  async back() {
    const { c, p } = await at(HOME);
    for (let i = 0; i < 14; i++) { await p.mouse.wheel(0, 1500); await p.waitForTimeout(160); }
    const n = await p.locator('[data-feed-list] [data-post]').count(), y = await p.evaluate(() => scrollY);
    const key = () => p.evaluate(() => { const e = [...document.querySelectorAll('[data-feed-list] > [data-key]')].find((x) => x.getBoundingClientRect().bottom > 80); return e && [e.dataset.key, Math.round(e.getBoundingClientRect().top)]; });
    const k = await key();
    await p.evaluate(() => { const a = [...document.querySelectorAll('[data-feed-list] a[href^="/p/"]')].find((x) => x.getBoundingClientRect().top > 100 && x.offsetParent); a.click(); });
    await p.waitForURL('**/p/*'); await p.waitForTimeout(700);
    await p.goBack(); await p.waitForTimeout(900);
    const k2 = await key();
    ok('Back keeps the posts that had loaded', (await p.locator('[data-feed-list] [data-post]').count()) >= n && n > 20, `${n}`);
    ok('Back returns to the same post', k2?.[0] === k?.[0] && Math.abs(k2[1] - k[1]) < 12, JSON.stringify([k, k2, y]));
    const ids = await p.evaluate(() => { const l = [...document.querySelectorAll('[data-feed-list] > [data-key]')].map((x) => x.dataset.key); return l.length - new Set(l).size; });
    ok('no post is listed twice', ids === 0, String(ids));
    await c.close();
  },
  async apart() {
    // Two pages that both hold a feed: neither may be given the other's posts, whichever way you go.
    const { c, p } = await at(HOME), ids = () => p.evaluate(() => [...document.querySelectorAll('[data-feed] [data-feed-list]:not([hidden]) [data-post]')].map((x) => x.dataset.post)), go = async (h) => { await p.evaluate((x) => window.opusGo(x), h); await p.waitForTimeout(1100); };
    const WHO = '/bogo-fixture#posts';
    await go('/bogo-fixture'); const his = await ids(), lists = await p.locator('[data-feed] [data-feed-list]').count(); const authors = () => p.evaluate(() => new Set([...document.querySelectorAll('[data-feed] [data-feed-list]:not([hidden]) article a[href^="/"]')].map((a) => a.getAttribute('href').split('/')[1])).size);
    ok('the profile holds a feed ' + WHO, lists > 0 && his.length > 0, `${lists} ${his.length}`); const n = await authors();
    await go('/account/world'); await p.goBack(); await p.waitForTimeout(1100);
    ok('Back to a profile shows only its own posts', JSON.stringify(await ids()) === JSON.stringify(his) && (await authors()) === n, `${his.length} -> ${(await ids()).length}`);
    await p.goBack(); await p.waitForTimeout(1100); const home = await ids(); ok('Back to Home holds each post once', home.length === new Set(home).size && home.length > 1);
    await c.close();
  },
  async forms() {
    const { c, p } = await at(BASE + '/sounds/new?kind=beat'); const f = p.locator('form [name="title"]').first();
    await f.fill('Working title'); await p.waitForTimeout(500); await p.reload(); await p.waitForTimeout(700);
    ok('a form keeps its words and says so', (await f.inputValue()) === 'Working title' && await p.locator('.fnew__kept').first().isVisible());
    await p.locator('.fnew__kept button').first().click(); ok('and lets them go', (await f.inputValue()) !== 'Working title' && !(await p.locator('.fnew__kept').count())); await c.close();
    const s = await at(BASE + '/sessions/new?kind=remote'); const note = s.p.locator('[name="lookingFor"]'); if (await note.count()) { await note.evaluate((e) => { e.value = 'A singer'; e.dispatchEvent(new Event('input', { bubbles: true })); }); await s.p.waitForTimeout(500); await s.p.reload(); await s.p.waitForTimeout(700); ok('words kept in Options are announced', (await note.inputValue()) === 'A singer' && await s.p.locator('.fnew__kept').isVisible()); } await s.c.close();
  },
  async drafts() {
    const { c, p } = await at(HOME);
    const open = async (pg) => { await pg.evaluate(() => document.querySelector('[data-sheet-open="fd-new"]').click()); await pg.waitForTimeout(400); };
    await open(p); await p.locator('#fd-new textarea').fill('Half a thought'); await p.waitForTimeout(400);
    await p.reload(); await p.waitForTimeout(500); await open(p);
    ok('an unsent post is still there after a reload', (await p.locator('#fd-new textarea').inputValue()) === 'Half a thought');
    ok('and says it is a draft', await p.locator('[data-new-kept]').isVisible());
    const kept = await p.evaluate(() => Object.entries(localStorage).filter(([k]) => k.startsWith('opus.draft')));
    const o = await at(HOME, { state: STATE2 });
    await o.p.evaluate((r) => r.forEach(([k, v]) => localStorage.setItem(k, v)), kept);
    await o.p.reload(); await o.p.waitForTimeout(500); await open(o.p);
    ok('another member on the same device does not see it', (await o.p.locator('#fd-new textarea').inputValue()) === '');
    await o.c.close();
    await p.locator('[data-new-drop]').click();
    ok('Discard empties it', (await p.locator('#fd-new textarea').inputValue()) === '' && (await p.evaluate(() => !Object.keys(localStorage).some((k) => k.startsWith('opus.draft') && k.endsWith('.post')))));
    await c.close();
    const s = await at(BASE + '/sounds/new?kind=beat');
    if (await s.p.locator('[name="title"]').count()) {
      await s.p.locator('[name="title"]').fill('Night drive'); await s.p.waitForTimeout(500); await s.p.reload(); await s.p.waitForTimeout(500);
      ok('a new Sound keeps its name', (await s.p.locator('[name="title"]').inputValue()) === 'Night drive');
    } else console.log('skip: sounds/new form not at that address');
    await s.c.close();
  },
  async menus() {
    for (const o of [{ vp: { width: 1440, height: 900 } }, { vp: { width: 390, height: 844 }, touch: true }]) {
      const w = o.vp.width, { c, p } = await at(HOME, o);
      const d = p.locator('[data-post] details').first(), s = d.locator('summary');
      await s.click(); await p.waitForTimeout(300);
      const r = await d.locator('.menu').boundingBox();
      ok(w + ' the menu opens inside the window', r && r.x >= 0 && r.x + r.width <= w + 1, JSON.stringify(r));
      await p.keyboard.press('Escape'); await p.waitForTimeout(350);
      ok(w + ' Escape closes it and focus returns', (await d.getAttribute('open')) === null && await s.evaluate((e) => e === document.activeElement));
      await s.click(); await p.waitForTimeout(250); await p.mouse.click(5, 400); await p.waitForTimeout(350);
      ok(w + ' a press outside closes it', (await d.getAttribute('open')) === null);
      // at the foot of the window it opens upwards
      await p.evaluate(() => { const e = [...document.querySelectorAll('[data-post] details')][3]; scrollBy({ top: e.getBoundingClientRect().top - innerHeight + 170, behavior: 'instant' }); }); await p.waitForTimeout(250);
      const d3 = p.locator('[data-post] details').nth(3); await d3.locator('summary').evaluate((e) => e.click()); await p.waitForTimeout(400);
      const r3 = await d3.locator('.menu').boundingBox();
      ok(w + ' near the foot it stays in view', r3 && r3.y + r3.height <= o.vp.height + 1, JSON.stringify(r3));
      await c.close();
    }
  },
  async network() {
    const { c, p } = await at(HOME);
    const asked = []; p.on('request', (r) => { if (r.resourceType() === 'fetch') asked.push(new URL(r.url()).pathname); });
    await p.evaluate(() => { const a = document.createElement('a'); a.href = '/messages/test-conversation'; a.textContent = 'x'; a.id = 'qa1'; a.style.cssText = 'position:fixed;left:700px;top:300px;z-index:9999;width:80px;height:40px'; document.body.append(a); const d = a.cloneNode(true); d.id = 'qa2'; d.href = '/search'; d.style.top = '400px'; document.body.append(d); });
    await p.hover('#qa1'); await p.waitForTimeout(300);
    ok('resting on a conversation never fetches it (it would be marked read)', !asked.some((x) => x.startsWith('/messages/')), asked.join());
    await p.hover('#qa2'); await p.waitForTimeout(300);
    ok('resting on a place fetches it once', asked.filter((x) => x === '/search').length === 1);
    ok('the browser is not asked to fetch the same places again', (await p.locator('script[type="speculationrules"]').count()) === 0);
    await c.setOffline(true); await p.waitForTimeout(400);
    ok('offline is said', (await p.locator('.linkbar.is-on').textContent())?.includes('offline'));
    await c.setOffline(false); await p.waitForTimeout(400);
    ok('and so is coming back', (await p.locator('.linkbar').textContent()) === 'Connection restored');
    await p.route('**/api/feed*', (r) => r.abort());
    for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 2500); await p.waitForTimeout(200); }
    const again = p.locator('[data-feed] button', { hasText: 'Try again' });
    ok('posts that will not load say so with a button', await again.count() === 1);
    await p.unroute('**/api/feed*'); const n = await p.locator('[data-feed-list] [data-post]').count();
    if (await again.count()) await again.click(); await p.waitForTimeout(900);
    ok('Try again loads them', (await p.locator('[data-feed-list] [data-post]').count()) > n);
    await c.close();
  },
  async toasts() {
    const { c, p } = await at(HOME, { vp: { width: 390, height: 844 }, touch: true });
    await p.evaluate(() => { for (let i = 0; i < 5; i++) opusToast('Thing ' + i); opusToast('Same'); opusToast('Same'); window.__u = 0; opusToast('Archived', { action: { label: 'Undo', run: () => { window.__u = 1; } } }); });
    await p.waitForTimeout(500);
    ok('at most three at once', (await p.locator('.toast').count()) <= 3, String(await p.locator('.toast').count()));
    ok('the same words are said once', (await p.locator('.toast', { hasText: 'Same' }).count()) === 1);
    const box = await p.locator('.toast').last().boundingBox(), bar = await p.locator('#app-rail').boundingBox();
    ok('clear of the tab bar', box.y + box.height <= bar.y + 1, JSON.stringify([box, bar]));
    await p.locator('.toast button', { hasText: 'Undo' }).click();
    ok('Undo runs', await p.evaluate(() => window.__u === 1));
    await c.close();
  },
  async upload() {
    const { c, p } = await at(HOME);
    await p.evaluate(() => document.querySelector('[data-sheet-open="fd-new"]').click()); await p.waitForTimeout(300);
    const png = await p.evaluate(async () => { const k = document.createElement('canvas'); k.width = 1400; k.height = 900; const x = k.getContext('2d'); for (let i = 0; i < 4000; i++) { x.fillStyle = `hsl(${i % 360} 60% 50%)`; x.fillRect((i * 37) % 1400, (i * 91) % 900, 40, 40); } return k.toDataURL('image/jpeg', .9).split(',')[1]; });
    await p.locator('#fd-new input[type=file][accept*="image"]').first().setInputFiles({ name: 'qa.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(png, 'base64') });
    await p.waitForTimeout(700); await p.locator('#fd-new textarea').fill('QA picture');
    const cdp = await c.newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: 1e6, uploadThroughput: 1.2e5 });
    await p.locator('#fd-new [data-new-send]').click(); let seen = [], guarded = false;
    for (let i = 0; i < 40; i++) { await p.waitForTimeout(100); const t = await p.locator('[data-new-sent-t]').textContent().catch(() => null); if (t && /%/.test(t) && seen.at(-1) !== t) seen.push(t); guarded ||= await p.evaluate(() => document.documentElement.classList.contains('is-uploading')).catch(() => false); }
    ok('sending shows real percentages that only rise', seen.length > 1 && seen.every((s, i) => !i || parseInt(s.match(/\d+/)[0]) >= parseInt(seen[i - 1].match(/\d+/)[0])), seen.join());
    ok('leaving is guarded while it sends', guarded);
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await p.waitForTimeout(1200);
    const im = p.locator('[data-post]', { hasText: 'QA picture' }).first().locator('.fp__pic img');
    ok('a picture keeps its room before it loads', (await im.getAttribute('width')) === '1400' && (await im.getAttribute('height')) === '900', String(await im.getAttribute('src')));
    ok('the guard is lifted after', !(await p.evaluate(() => document.documentElement.classList.contains('is-uploading'))));
    const post = p.locator('[data-post]', { hasText: 'QA picture' }).first();
    await post.locator('details summary').click(); await p.waitForTimeout(200); await post.locator('[data-act="delete"]').click(); await p.waitForTimeout(400);
    await p.locator('dialog[open] button', { hasText: /Delete/ }).last().click(); await p.waitForTimeout(900);
    ok('a deleted post leaves the list', (await p.locator('[data-post]', { hasText: 'QA picture' }).count()) === 0);
    await c.close();
  },
  async reduced() {
    const { c, p } = await at(HOME, { reduced: true });
    await p.locator('[data-post] details summary').first().click();
    const m = await p.evaluate(() => document.getAnimations().filter((a) => a.effect?.getKeyframes?.().some((k) => k.transform && k.transform !== 'none')).length);
    ok('reduced motion: nothing travels when a menu opens', m === 0, String(m));
    ok('reduced motion: a press does not scale', await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--m-tap').trim() === '1'));
    await c.close();
  },
};
const names = Object.keys(T).filter((n) => !only || only.split(',').includes(n));
// Three at a time: a small machine, and each has its own browser context.
const run = async (n) => { try { await T[n](); } catch (e) { bad.push(n + ' threw: ' + e.message.split('\n')[0]); console.log('FAIL', n, e.message.split('\n').slice(0, 6).join(' ')); } };
const q = names.filter((n) => n !== 'upload'); await Promise.all([0, 1, 2].map(async () => { while (q.length) await run(q.shift()); }));
// This one publishes a post, which would move the first post under the others' feet.
if (names.includes('upload')) await run('upload');
await b.close();
ok('no page errors', errs.length === 0, [...new Set(errs)].slice(0, 4).join(' | '));
console.log(`${pass} passed, ${bad.length} failed`); process.exit(bad.length ? 1 : 0);
