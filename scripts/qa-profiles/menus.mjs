// Every menu in the profile header is on top of everything it covers (the sticky tabs above all).
//   BASE=http://localhost:8787 OWNER=<state.json> HANDLE=<owner's handle> OTHER=<another handle> node scripts/qa-profiles/menus.mjs [shots dir]
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const { BASE = 'http://localhost:8787', OWNER, HANDLE, OTHER } = process.env;
const dir = process.argv[2];
let ok = 0, bad = 0;
const b = await chromium.launch();
await Promise.all([1440, 1024, 768, 390].map(async (width) => {
  const c = await b.newContext({ storageState: OWNER, viewport: { width, height: 860 } });
  for (const h of [HANDLE, OTHER]) {
    const p = await c.newPage();
    await p.goto(`${BASE}/${h}`, { waitUntil: 'load' });
    await p.waitForTimeout(500);
    for (const sel of ['.pf-hd details.pf-st', '.pf-hd details.mp__more', '.pf-hd details.mp__vf']) {
      const d = p.locator(sel).first();
      if (!(await d.count()) || !(await d.isVisible())) continue;
      if (width <= 600 && sel.endsWith('mp__more')) continue; // a bottom sheet on phones
      await d.locator('summary').click();
      await p.waitForTimeout(400);
      const r = await d.evaluate((el) => {
        const m = el.querySelector(':scope > :not(summary)'); m.scrollIntoView({ block: 'nearest' });
        const q = m.getBoundingClientRect(), over = new Set(); let n = 0;
        for (let x = q.left + 12; x < q.right - 8; x += 12) for (let y = q.top + 12; y < q.bottom - 8; y += 8) {
          const t = document.elementFromPoint(x, y); if (!t) continue; n++;
          if (!m.contains(t)) over.add(t.className?.baseVal ?? t.className ?? t.tagName);
        }
        const tabs = document.querySelector('.pft')?.getBoundingClientRect();
        return { n, over: [...over], crosses: !!tabs && q.bottom > tabs.top && q.top < tabs.bottom };
      });
      const pass = r.n > 20 && !r.over.length;
      pass ? ok++ : bad++;
      console.log(pass ? 'ok  ' : 'FAIL', width, h, sel, r.crosses ? 'over the tabs' : '', r.over.join(' | '));
      if (dir && r.crosses) await p.screenshot({ path: `${dir}/menu-${width}-${h}-${sel.slice(-2)}.png` });
      await p.keyboard.press('Escape'); await d.evaluate((el) => { el.open = false; });
    }
    await p.close();
  }
}));
await b.close();
console.log(`${ok} ok, ${bad} failed`);
process.exit(bad ? 1 : 0);
