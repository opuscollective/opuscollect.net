// Evidence check: after sessions have ended, do their "asked to join" notifications still sit in the host's Home "For you"?
import { chromium, BASE, newCtx, shot, text, users } from './lib.mjs';
const b = await chromium.launch(); const U = await users(b);
const p = await (await newCtx(b, 'desktop', 'dark', U.host.state)).newPage();
await p.goto(BASE + '/account/world'); await p.waitForTimeout(2500);
const t = await text(p, 1500); await shot(p, 'B-stale-for-you-after-session-ended');
console.log(t.slice(0, 900));
const href = await p.locator('a:has-text("Answer")').first().getAttribute('href').catch(() => null); console.log('Answer href', href);
if (href) { const r = await p.goto(BASE + href); await p.waitForTimeout(1500); console.log('status', r.status(), p.url()); console.log((await text(p, 500)).slice(100, 400)); await shot(p, 'B-stale-answer-target'); }
await b.close();
