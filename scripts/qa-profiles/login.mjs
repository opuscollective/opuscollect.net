// Signs the owner fixture in ONCE (login is rate limited) and saves Playwright storageState to /tmp/qa/owner.json.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const { owner } = JSON.parse(fs.readFileSync(new URL('./owner.json', import.meta.url)));
const base = process.env.BASE || 'http://localhost:4321';
fs.mkdirSync('/tmp/qa', { recursive: true });
const browser = await chromium.launch();
const ctx = await browser.newContext();
const res = await ctx.request.post(`${base}/api/auth/login`, { data: owner, headers: { origin: base } });
console.log('login', res.status(), (await res.text()).slice(0, 200));
if (!res.ok()) process.exit(1);
await ctx.storageState({ path: '/tmp/qa/owner.json' });
await browser.close();
console.log('saved /tmp/qa/owner.json');
