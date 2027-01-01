// The fixture owner's signed-in state, kept in a file: sign-in is rate limited, so each script does not sign in again.
import fs from 'node:fs';
const CRED = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url))).owner, FILE = '/tmp/qa/viewport-owner.json';
export async function member(browser, BASE) {
  if (!['localhost', '127.0.0.1'].includes(new URL(BASE).hostname)) throw new Error('Local servers only.');
  for (const f of [FILE, '/tmp/qa/bogo-fixture.json']) {
    if (!fs.existsSync(f)) continue;
    const c = await browser.newContext({ baseURL: BASE, storageState: f }), ok = (await c.request.get('/api/sessions/active')).ok(); await c.close();
    if (ok) return f;
  }
  const c = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE } });
  const r = await c.request.post('/api/auth/login', { data: CRED }); if (!r.ok()) throw new Error('login ' + r.status());
  fs.mkdirSync('/tmp/qa', { recursive: true }); await c.storageState({ path: FILE }); await c.close(); return FILE;
}
// A Session left running puts its bar on every screen, which changes every measurement: say so instead of measuring it.
export async function quiet(browser, BASE, state) {
  const c = await browser.newContext({ baseURL: BASE, storageState: state }), s = (await (await c.request.get('/api/sessions/active')).json()).session; await c.close();
  if (s) throw new Error(`A Session is running (${s.href}): end it first.`);
}
