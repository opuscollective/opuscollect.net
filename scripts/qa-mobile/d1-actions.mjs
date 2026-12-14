// D1 re-runnable check: the profile action row never overlaps or clips, in every relationship state, with and
// without published availability, own profile, at 320/390/430 phone emulation, with a long display name.
// Local only. Needs `node scripts/qa-profiles/login.mjs` first (storage states in /tmp/qa). BASE=http://localhost:8841
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:8841';
const SHOTS = process.env.SHOTS || '';
const A = 'bogo-fixture', B = 'producer-test';
const browser = await chromium.launch();
const mk = async (h, w) => { const c = await browser.newContext({ viewport: { width: w, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, storageState: `/tmp/qa/${h}.json`, baseURL: BASE }); await c.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); localStorage.setItem('opus.guide.off', '1'); } catch {} }); return c; };
const api = async (h, url, data, method = 'POST') => { const c = await mk(h, 390); const r = await c.request.fetch(BASE + url, { method, data, headers: { origin: BASE } }); const t = await r.text(); await c.close(); return { s: r.status(), t }; };
const html = async (h, p) => { const c = await mk(h, 390); const r = await c.request.get(BASE + p); const t = await r.text(); await c.close(); return t; };
const connId = (t) => (t.match(/data-conn-id="(\d+|[\w-]+)"/) || [])[1];
async function reset() {
  for (let i = 0; i < 3; i++) {
    const t = await html(A, '/' + B); const id = connId(t); if (!id) return;
    const act = /data-conn-act="withdraw"/.test(t) ? 'withdraw' : /data-conn-act="accept"/.test(t) ? 'decline' : /data-conn-act="remove"/.test(t) ? 'remove' : null;
    if (!act) return; await api(A, '/api/connections/' + id, { action: act });
  }
}
async function setAvail(on) {
  const r = await api(B, '/api/availability', on ? { status: 'open', types: ['recording'], remote: true, weekly: [{ weekday: 1, start_min: 600, end_min: 1020 }, { weekday: 2, start_min: 600, end_min: 1020 }], tz: 'America/Chicago' } : { status: 'off' });
  if (r.s >= 300) console.log('avail set failed', r.s, r.t.slice(0, 120));
}
const states = {
  none: async () => {},
  sent: async () => { await api(A, '/api/connections', { to: B, message: 'Hi' }); },
  received: async () => { await api(B, '/api/connections', { to: A, message: 'Hi' }); },
  connected: async () => { await api(B, '/api/connections', { to: A, message: 'Hi' }); const id = connId(await html(A, '/' + B)); await api(A, '/api/connections/' + id, { action: 'accept' }); },
};
let fails = 0, checks = 0;
const ok = (c, m) => { checks++; if (!c) { fails++; console.log('FAIL', m); } };
async function measure(page, label) {
  const r = await page.evaluate(() => {
    const act = document.querySelector('.pf-hd__act'); if (!act) return null;
    const ar = act.getBoundingClientRect();
    const kids = [...act.children].filter((e) => e.getBoundingClientRect().width > 0).map((e) => { const q = e.getBoundingClientRect(); const lab = e.matches('details') ? e.querySelector('summary') : e; return { t: (e.textContent || '').trim().slice(0, 24), l: q.left, r: q.right, t0: q.top, b: q.bottom, h: q.height, clip: lab.scrollWidth > lab.clientWidth + 1 }; });
    return { al: ar.left, ar: ar.right, ab: ar.bottom, at: ar.top, kids, vw: innerWidth, ov: document.documentElement.scrollWidth - innerWidth };
  });
  ok(!!r, label + ' no action row'); if (!r) return;
  ok(r.ov <= 0, `${label} horizontal overflow ${r.ov}`);
  r.kids.forEach((k, i) => {
    ok(k.l >= r.al - 0.5 && k.r <= r.ar + 0.5, `${label} "${k.t}" outside row (${k.l.toFixed(0)}-${k.r.toFixed(0)} in ${r.al.toFixed(0)}-${r.ar.toFixed(0)})`);
    ok(!k.clip, `${label} "${k.t}" label clipped`);
    ok(k.h >= 43.5, `${label} "${k.t}" height ${k.h}`);
    if (i) ok(k.l >= r.kids[i - 1].r - 0.5 || k.t0 >= r.kids[i - 1].b - 0.5, `${label} "${k.t}" overlaps previous`);
  });
}
const widths = [320, 390, 430];
for (const av of [false, true]) {
  await reset(); await setAvail(av);
  for (const st of Object.keys(states)) {
    await reset(); await states[st]();
    for (const w of widths) {
      const c = await mk(A, w); const p = await c.newPage();
      await p.goto('/' + B, { waitUntil: 'networkidle' });
      const label = `${av ? 'avail' : 'noavail'}/${st}/${w}`;
      const hasReq = await p.locator('button[aria-label="Request session"]').count();
      ok(!!hasReq === av, label + ' request button presence');
      await p.evaluate(() => { const n = document.querySelector('.pf-hd__name'); if (n) n.firstChild.textContent = 'Alexandria Montgomery-Livingstone the Third'; });
      await measure(p, label);
      if (av && w === 320) { const t = await p.locator('button[aria-label="Request session"]').innerText(); ok(/^Request\s*$/.test(t.trim()), label + ' short label below 360: ' + t); }
      if (av && w >= 360) { const t = await p.locator('button[aria-label="Request session"]').innerText(); ok(/Request session/.test(t), label + ' full label at ' + w + ': ' + t); }
      if (SHOTS && (w === 390 || w === 320)) { await p.locator('.pf-hd__act').scrollIntoViewIfNeeded(); await p.screenshot({ path: `${SHOTS}d1-${label.replace(/\//g, '-')}.png`, clip: undefined }); }
      await c.close();
    }
  }
}
// own profile (availability published)
for (const w of widths) { const c = await mk(B, w); const p = await c.newPage(); await p.goto('/' + B, { waitUntil: 'networkidle' }); await p.evaluate(() => { const n = document.querySelector('.pf-hd__name'); if (n) n.firstChild.textContent = 'Alexandria Montgomery-Livingstone the Third'; }); await measure(p, 'own/' + w); await c.close(); }
await reset(); await setAvail(false);
await browser.close();
console.log(`d1-actions: ${checks} checks, ${fails} failed`);
process.exit(fails ? 1 : 0);
