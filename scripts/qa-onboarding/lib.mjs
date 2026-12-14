// Shared helpers for the onboarding walk. BASE defaults to the local wrangler dev on 8793.
import { createRequire } from 'node:module';
import fs from 'node:fs';
const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const BASE = process.env.BASE || 'http://localhost:8793';
/** The admin the walks use: an address on ADMIN_EMAILS in .dev.vars (qa-door@test.local there), removed first so the team door is walked fresh. */
export const ADMIN = process.env.ADMIN || 'qa-door@test.local';
export const OUT = process.env.OUT || '/tmp/qa-ob';
fs.mkdirSync(OUT, { recursive: true });
let n = 0, bad = 0;
export function check(ok, label, extra = '') { console.log((ok ? 'PASS ' : 'FAIL ') + label + (extra ? '  ' + extra : '')); if (!ok) bad++; return ok; }
export const failures = () => bad;
export async function shot(page, name) { const f = `${OUT}/${String(++n).padStart(2, '0')}-${name}.png`; await page.screenshot({ path: f, fullPage: true }); return f; }
export function uniq(p) { return p + Date.now().toString(36) + Math.floor(Math.random() * 1e4); }
export async function newCtx(browser, phone = false) {
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
  return ctx;
}
export function watch(page, tag) {
  const errs = [];
  page.on('pageerror', (e) => errs.push(tag + ' pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|ERR_|net::/.test(m.text())) errs.push(tag + ' console: ' + m.text()); });
  return errs;
}

// Local only: forget rate-limit counters so repeated runs from one address aren't refused (never on a preview).
import { execSync } from 'node:child_process';
export function resetLimits() {
  if (!/localhost|127\.0\.0\.1/.test(BASE)) return;
  try { execSync(`npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits"`, { cwd: new URL('../..', import.meta.url).pathname, stdio: 'ignore' }); } catch { /* fine */ }
}

/** Waits on a real condition (never a fixed sleep): polls fn until it returns something truthy, or gives up after ms. */
export async function until(fn, ms = 10000, every = 150) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) return v; await new Promise((r) => setTimeout(r, every)); }
}
/** Local only: one SQL statement against the local database. */
export function sqlLocal(cmd) {
  if (!/localhost|127\.0\.0\.1/.test(BASE)) throw new Error('local only');
  return execSync(`npx wrangler d1 execute opus-db --local --command ${JSON.stringify(cmd)}`, { cwd: new URL('../..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
}
/** The latest reset link the local Worker logged for this address ([email:dev] lines; DEVLOG = this run's wrangler log). */
export async function resetLinkFor(email, ms = 10000) {
  const file = process.env.DEVLOG || '/tmp/ob-wrangler.log';
  return until(() => { try { return [...fs.readFileSync(file, 'utf8').matchAll(new RegExp('to=' + email.replace(/[.+]/g, '\\$&') + ' [^\\n]*reset-password\\?token=([\\w-]+)', 'g'))].pop()?.[1]; } catch { return null; } }, ms);
}
