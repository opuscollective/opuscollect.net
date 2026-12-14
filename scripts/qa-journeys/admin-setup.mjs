// Signs up the admin (ADMIN_EMAILS address) through /sign-up?team=1 and saves its session to /tmp/qa-j/admin.json.
import fs from 'node:fs';
import { chromium, BASE, newCtx, signUpForm } from './lib.mjs';
fs.mkdirSync((process.env.QJ || '/tmp/qa-j')+'', { recursive: true });
const b = await chromium.launch(); const ctx = await newCtx(b); const p = await ctx.newPage();
await p.goto(BASE + '/sign-up?team=1&setup=individual'); await signUpForm(p, process.env.ADMIN_EMAIL || 'qa-admin@test.local');
await p.waitForURL(/\/start/, { timeout: 20000 }); await ctx.storageState({ path: (process.env.QJ || '/tmp/qa-j')+'/admin.json' }); console.log('admin saved'); await b.close();
