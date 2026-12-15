import { chromium } from 'playwright';
const [,, theme='dark', width='390'] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +width, height: 800 }, deviceScaleFactor: 1 });
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type()==='error') errs.push(m.text()); });
await p.goto('http://localhost:4321/lab/motion'); await p.waitForTimeout(1500);
await p.click(`[data-ctl="theme"] [data-v="${theme}"]`);
await p.click('[data-ctl="speed"] [data-v="2"]');
const film = async (name, sel, act, times, pre) => {
  const sc = p.locator(sel); await sc.scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, 60));
  if (pre) await pre();
  await p.click(`[data-act="${act}"]`); const t0 = Date.now(); let i = 0;
  for (const t of times) { const w = t*2 - (Date.now()-t0); if (w>0) await p.waitForTimeout(w); await sc.screenshot({ path: `${name}-${theme}-${width}-${i++}.jpg`, quality: 70 }); }
};
const S = s => `section:has([data-scene="${s}"])`;
await film('cat', S('catalogue'), 'cat-first', [500, 900, 1400, 1900, 2600, 3400]);
await film('catp', S('catalogue'), 'cat-partial', [2600]);
await film('pro', S('profile'), 'pro-play', [300, 800, 1200, 1700, 2600]);
await film('con', S('connection'), 'con-request', [700]);
await film('con2', S('connection'), 'con-accept', [700, 1300, 1700, 2100, 3000]);
await film('demo', S('demo'), 'demo-play', [350, 600, 900, 1300, 2200]);
await film('ses', S('session'), 'ses-start', [450, 800, 1100, 1500, 2300]);
await film('ses2', S('session'), 'ses-end', [300, 1200]);
// line forms
const lb = p.locator('section:has([data-lnbox])'); await lb.scrollIntoViewIfNeeded();
let k=0; for (const f of ['progress','check','waveform','arc','connection','ring']) { await p.click(`[data-form="${f}"]`); await p.waitForTimeout(450); await lb.screenshot({ path:`line-${theme}-${width}-${k++}m.jpg`, quality:70}); await p.waitForTimeout(1600); await lb.screenshot({ path:`line-${theme}-${width}-${k++}.jpg`, quality:70}); }
// confirm
await p.click('[data-ctl="speed"] [data-v="1"]');
await p.locator('[data-confirm="Demo published"]').scrollIntoViewIfNeeded();
await p.click('[data-confirm="Demo published"]'); for (const [i,t] of [300,560,900].entries()) { await p.waitForTimeout(i?t-[300,560,900][i-1]:t); await p.screenshot({ path:`ok-${theme}-${width}-${i}.jpg`, quality:70 }); }
await p.click('[data-micro="Saved"]'); await p.waitForTimeout(700); await p.locator('section:has([data-micro])').screenshot({ path:`micro-${theme}-${width}.jpg`, quality:70 });
await p.screenshot({ path:`top-${theme}-${width}.jpg`, quality:70 }); 
console.log('errors', errs);
await b.close();
