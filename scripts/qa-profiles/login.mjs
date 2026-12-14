// Signs fixtures in ONCE each (login is rate limited) and saves Playwright storageState to /tmp/qa/<handle>.json.
// Usage: node login.mjs [handle ...]   (default: bogo-fixture producer-test writer-test demos-test). bogo-fixture also writes /tmp/qa/owner.json.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const cfg = JSON.parse(fs.readFileSync(new URL('./owner.json', import.meta.url)));
const base = process.env.BASE || 'http://localhost:4321';
const handles = process.argv.slice(2).length ? process.argv.slice(2) : ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'];
fs.mkdirSync('/tmp/qa', { recursive: true });
const browser = await chromium.launch();
let bad = 0;
for (const h of handles) {
  const cred = cfg.logins?.[h] ?? (h === 'bogo-fixture' ? cfg.owner : null);
  if (!cred) { console.log('no credentials for', h); bad++; continue; }
  const ctx = await browser.newContext();
  const res = await ctx.request.post(`${base}/api/auth/login`, { data: cred, headers: { origin: base } });
  console.log(h, 'login', res.status(), (await res.text()).slice(0, 120));
  if (!res.ok()) { bad++; await ctx.close(); continue; }
  await ctx.storageState({ path: `/tmp/qa/${h}.json` });
  if (h === 'bogo-fixture') await ctx.storageState({ path: '/tmp/qa/owner.json' });
  await ctx.close();
}
await browser.close();
process.exit(bad ? 1 : 0);
