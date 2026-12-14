// Shared helpers for the phone journey (Part 1 of the mobile QA). Local only.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const BASE = process.env.BASE || 'http://localhost:8832';
export const SHOTS = process.env.SHOTS || '/mnt/project-files/mobile-2026-12-14/qa/shots/';
export const PW = 'QaPhone-Passw0rd-2026';
export const rows = [];
export let taps = 0, fields = 0;
export async function ctxFor(browser, w, h, state) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, baseURL: BASE, storageState: state });
  ctx.setDefaultTimeout(10000);
  await ctx.addInitScript(() => { try { localStorage.setItem('opus.theme', 'light'); } catch {} });
  return ctx;
}
export const T = async (page, sel, opts) => { taps++; await page.locator(sel).first().tap(opts); };
export const F = async (page, sel, v) => { fields++; await page.fill(sel, v); };
export async function body(page, n = 500) { return (await page.locator('body').innerText().catch(() => '')).replace(/\n+/g, ' | ').slice(0, n); }
export async function hOverflow(page) { return page.evaluate(() => document.documentElement.scrollWidth - innerWidth); }
export async function step(w, name, fn, page) {
  const t0 = taps, f0 = fields; let notes = '';
  try {
    notes = (await fn()) || '';
    const ov = page ? await hOverflow(page).catch(() => 0) : 0;
    if (ov > 0) notes += ` [h-overflow ${ov}px]`;
    rows.push({ w, name, status: ov > 0 ? 'FAIL' : 'PASS', taps: taps - t0, fields: fields - f0, notes });
  } catch (e) {
    const shot = `j${w}-FAIL-${name.replace(/\W+/g, '-').slice(0, 30)}.png`;
    if (page) await page.screenshot({ path: SHOTS + shot }).catch(() => {});
    rows.push({ w, name, status: 'FAIL', taps: taps - t0, fields: fields - f0, notes: String(e.message).split('\n')[0].slice(0, 200) + ' shot=' + shot });
  }
  const r = rows.at(-1); console.log(`[${w}] ${r.status} ${name} taps=${r.taps} fields=${r.fields} ${r.notes}`);
}
export function ok(c, m) { if (!c) throw new Error('expected ' + m); }
export const TL = async (loc) => { taps++; await loc.tap(); };
// A real finger swipe: raw touch events through CDP (synthesizeScrollGesture does not scroll in emulation). dx negative = swipe left.
export async function swipe(page, x, y, dx, dy = 0) {
  const c = await page.context().newCDPSession(page);
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  for (let i = 1; i <= 10; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 10, y: y + (dy * i) / 10 }] }); await page.waitForTimeout(16); }
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await c.detach(); await page.waitForTimeout(600);
}
