// D16: a connection request in "For you" (Discover and Home) is accepted in place: one tap, the row leaves once it worked.
// Phone emulation 320/390/430, local only. Needs `node scripts/qa-profiles/login.mjs`. BASE=http://localhost:8841
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8841';
const A = 'bogo-fixture', B = 'writer-test';
const b = await chromium.launch(); let checks = 0, fails = 0; const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
const mk = (h, w) => b.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, storageState: `/tmp/qa/${h}.json`, baseURL: BASE });
const api = async (h, url, data) => { const c = await mk(h, 390); const r = await c.request.post(BASE + url, { data, headers: { origin: BASE } }); const t = await r.text(); await c.close(); return { s: r.status(), t }; };
const html = async (h, p) => { const c = await mk(h, 390); const r = await c.request.get(BASE + p); const t = await r.text(); await c.close(); return t; };
async function clean() { for (let i = 0; i < 3; i++) { const t = await html(A, '/' + B); const id = (t.match(/data-conn-id="([^"]+)"/) || [])[1]; if (!id) return; const act = /data-conn-act="withdraw"/.test(t) ? 'withdraw' : /data-conn-act="accept"/.test(t) ? 'decline' : /data-conn-act="remove"/.test(t) ? 'remove' : null; if (!act) return; await api(A, '/api/connections/' + id, { action: act }); } }
for (const w of [320, 390, 430]) for (const page of ['/discover', '/account/world']) {
  await clean(); const r = await api(B, '/api/connections', { to: A, message: 'Hi from QA' }); ok(r.s < 300, `${w} request sent ${r.s}`);
  const c = await mk(A, w); const p = await c.newPage(); await p.addInitScript(() => { try { localStorage.setItem('opus.guide.off', '1'); } catch {} });
  await p.goto(page, { waitUntil: 'networkidle' });
  const btn = p.locator('button[data-accept-conn]'); const n0 = await btn.count(); ok(n0 === 1, `${w} ${page}: one Accept button (${n0})`);
  if (n0) {
    const box = await btn.first().boundingBox(); ok(box.height >= 36 && box.x + box.width <= w, `${w} ${page}: Accept visible inside the screen`);
    await btn.first().tap(); await p.waitForTimeout(1200);
    ok(await p.locator('button[data-accept-conn]').count() === 0, `${w} ${page}: row left after Accept`);
    ok(new URL(p.url()).pathname === page, `${w} ${page}: no navigation`);
    const t = await html(A, '/' + B); ok(/data-conn-act="remove"/.test(t), `${w} ${page}: now connected (server)`);
  }
  await c.close();
}
await clean(); await b.close(); console.log(`d16-accept-in-place: ${checks} checks, ${fails} failed`); process.exit(fails ? 1 : 0);
