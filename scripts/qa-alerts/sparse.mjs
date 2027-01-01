// The Live Sessions row when Home has few posts or none (early access), on arrival and when somebody goes live while the
// page is open. LOCAL only, after shoot.mjs or qa-feed/seed.mjs. It hides the fixture posts and puts them back.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:4321', dir = '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/', OUT = process.env.OUT || '/tmp/qa/alerts';
fs.mkdirSync(OUT, { recursive: true });
const db = fs.readdirSync(dir).filter((f) => f.endsWith('.sqlite') && f !== 'metadata.sqlite').map((f) => new DatabaseSync(dir + f)).find((d) => d.prepare("SELECT 1 FROM sqlite_master WHERE name = 'alert_prefs'").get());
db.exec('PRAGMA busy_timeout = 5000');
const T = Date.now(), u = (h) => `qa-u-${h}-test`;
const shown = db.prepare("SELECT id FROM posts WHERE status = 'visible' AND on_feed = 1 ORDER BY created_at DESC").all().map((r) => r.id);
const words = db.prepare("SELECT id FROM posts WHERE status = 'visible' AND on_feed = 1 AND repost_post IS NULL AND user_id IN (?, ?) ORDER BY created_at DESC").all(u('writer'), u('producer')).map((r) => r.id);
const live = (on) => db.exec(`DELETE FROM open_session_joins; DELETE FROM open_session_invites; DELETE FROM open_sessions;` + (on ? `INSERT INTO open_sessions (id, host_user_id, title, looking_for, start_at, end_at, timezone, place_id, spots, status, created_at, updated_at, remote, visibility)
  SELECT 'qalr9', '${u('mina-sato')}', 'Late Night Recording', 'a featured vocalist', ${T - 6e5}, ${T + 72e5}, 'America/Chicago', (SELECT id FROM places LIMIT 1), 4, 'open', ${T}, ${T}, 1, 'public';` : ''));
let ok = 0, bad = 0; const is = (n, v) => { if (v) ok++; else { bad++; console.log('FAIL', n); } };
const b = await chromium.launch();
const order = (p) => p.evaluate(() => [...document.querySelector('[data-feed-list]:not([hidden])').children].filter((x) => x.matches('[data-post], [data-live-row]')).map((x) => (x.matches('[data-post]') ? 'p' : 'L')).join(''));
try {
  for (const n of [0, 1, 2, 3]) {
    db.exec("UPDATE posts SET status = 'draft' WHERE id IN (" + shown.map((x) => `'${x}'`).join() + ')');
    for (const id of words.slice(0, n)) db.exec(`UPDATE posts SET status = 'visible' WHERE id = '${id}'`);
    for (const [name, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
      const c = await b.newContext({ baseURL: base, viewport: { width, height }, storageState: '/tmp/qa/bogo-fixture.json', colorScheme: 'light', hasTouch: width < 500, isMobile: width < 500 });
      await c.addInitScript(() => localStorage.setItem('opus.theme', 'light'));
      const p = await c.newPage(), want = 'p'.repeat(n) + 'L';
      live(true); await p.goto('/account/world'); await p.waitForTimeout(900);
      const got = await order(p); is(`${name}, ${n} posts: on arrival ${got}`, got === want);
      if (n < 2) await p.screenshot({ path: `${OUT}/${name}-sparse-${n}.png` });
      live(false); await p.reload(); await p.waitForTimeout(900);
      is(`${name}, ${n} posts: no row when nobody is live`, (await order(p)) === 'p'.repeat(n));
      live(true); await p.evaluate(() => window.dispatchEvent(new Event('opus:session-changed'))); await p.waitForTimeout(1800);
      const late = await order(p); is(`${name}, ${n} posts: someone goes live while it is open ${late}`, late === want);
      await c.close();
    }
  }
} finally {
  db.exec("UPDATE posts SET status = 'visible' WHERE id IN (" + shown.map((x) => `'${x}'`).join() + ')'); live(false); await b.close();
}
console.log(`${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
