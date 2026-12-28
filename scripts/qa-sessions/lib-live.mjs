// Shared by verify-live.mjs and verify-studio.mjs: the local site, the simulated Discord and the QA fixtures. LOCAL only.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8792';
const MOCK = process.env.MOCK || 'http://127.0.0.1:8793';
const ROOT = new URL('../..', import.meta.url).pathname;
const CRED = JSON.parse(fs.readFileSync(new URL('../qa-profiles/owner.json', import.meta.url)));
const STATE = process.env.QA_STATE || '/tmp/qa-sl';
const UID = (h) => 'qa-u-' + h;
const QA = ['bogo-fixture', 'producer-test', 'writer-test', 'demos-test'].map(UID);
const inQa = `(${QA.map((u) => `'${u}'`).join(',')})`;
const GUILD = '800000000000000001';
const DISCORD_INVITE = (fs.readFileSync(path.join(ROOT, 'src/data/site.ts'), 'utf8').match(/DISCORD_INVITE = '([^']+)'/) || [])[1];
const DC = { 'bogo-fixture': '700000000000000001', 'producer-test': '700000000000000002', 'writer-test': '700000000000000003' };
const ALL_BOT = String((1n << 10n) | (1n << 20n) | (1n << 4n) | (1n << 0n) | (1n << 28n) | (1n << 24n) | (1n << 22n) | (1n << 11n));
const NO_ROLES = String((1n << 10n) | (1n << 20n) | (1n << 4n) | (1n << 0n) | (1n << 24n));
const CONNECT = 1n << 20n;

const score = { fails: 0, passes: 0 };
function check(name, ok, detail = '') {
  if (ok) score.passes++; else score.fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : detail ? '  [' + detail + ']' : ''}`);
}
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const wrangler = (args) => execFileSync('npx', ['wrangler', ...args], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } });

function sql(statements, json = false) {
  const f = path.join(os.tmpdir(), `qa-sl-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = wrangler(['d1', 'execute', 'opus-db', '--local', '--file', f, ...(json ? ['--json'] : [])]);
    if (!json) return null;
    return JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results ?? []);
  } finally { fs.rmSync(f, { force: true }); }
}
const kvPut = (k, v) => wrangler(['kv', 'key', 'put', '--local', '--binding', 'WAITLIST', k, typeof v === 'string' ? v : JSON.stringify(v)]);
const kvDel = (k) => { try { wrangler(['kv', 'key', 'delete', '--local', '--binding', 'WAITLIST', k]); } catch { /* absent */ } };
const kvList = (prefix) => { try { const o = wrangler(['kv', 'key', 'list', '--local', '--binding', 'WAITLIST', '--prefix', prefix]); return JSON.parse(o.slice(o.indexOf('['))).map((k) => k.name); } catch { return []; } };
const linkDoc = (h, extra = {}) => ({ id: DC[h], name: h.split('-')[0] + '_dc', at: 1, ...extra });
const linkMember = (h, extra) => { kvPut('dc:u:' + UID(h), linkDoc(h, extra)); kvPut('dc:d:' + DC[h], UID(h)); };

// ---- mock control ----
const ctl = async (p, body = {}) => (await fetch(MOCK + '/__ctl/' + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const mockState = async () => (await fetch(MOCK + '/__ctl/state', { method: 'POST' })).json();
const voice = (h, channel, extra = {}) => ctl('voice', { user: DC[h], channel, ...extra });
const voiceChannels = (st) => st.channels.filter((c) => c.type === 2 && !/lobby/i.test(c.name));

// ---- the listener (Discord Gateway, simulated by the mock) ----
const gwCtl = async (body = {}) => (await fetch(MOCK + '/__ctl/gateway', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();
const { WebSocket: NodeWS } = createRequire(import.meta.url)('ws');
/** Open the Session page's "the call changed" socket as this member. Resolves { status } when refused, else { ws, got: [] }. */
async function listenAs(c, id, origin = BASE) {
  const cookies = c ? (await c.storageState()).cookies.map((k) => k.name + '=' + k.value).join('; ') : '';
  return new Promise((done) => {
    const ws = new NodeWS(BASE.replace(/^http/, 'ws') + '/api/sessions/socket?id=' + encodeURIComponent(id), { headers: { origin, ...(cookies ? { cookie: cookies } : {}) } });
    const got = [];
    ws.on('message', (d) => got.push(String(d)));
    ws.on('open', () => done({ ws, got }));
    ws.on('unexpected-response', (_q, r) => done({ status: r.statusCode }));
    ws.on('error', () => done({ status: 0 }));
  });
}

// ---- http ----
const text = async (r) => { try { return await r.text(); } catch { return ''; } };
async function ctxFor(h) {
  fs.mkdirSync(STATE, { recursive: true });
  const file = `${STATE}/${h}.json`;
  if (fs.existsSync(file)) {
    const c = await request.newContext({ baseURL: BASE, storageState: file, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
    if ((await c.get('/api/messages/unread')).ok()) return c;
    await c.dispose();
  }
  const c = await request.newContext({ baseURL: BASE, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
  const r = await c.post('/api/auth/login', { data: CRED.logins?.[h] ?? CRED.owner });
  if (!r.ok()) throw new Error(`login ${h}: ${r.status()} ${await text(r)}`);
  await c.storageState({ path: file });
  return c;
}
const timed = async (fn) => { const t = Date.now(); const v = await fn(); return { ...v, ms: Date.now() - t }; };
const get = (c, u) => timed(async () => { const r = await c.get(u, { timeout: 60_000 }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), t, j, h: r.headers() }; });
const post = (c, u, data) => timed(async () => { const r = await c.post(u, { data, timeout: 60_000 }); const t = await text(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; });
const act = (c, id, action, userId) => post(c, `/api/sessions/${id}`, { action, userId });
const active = async (c) => (await get(c, '/api/sessions/active')).j?.session ?? null;
/** The room as this member sees it, with `members` (in the call) and `others` (guests' names) read out of it. */
const room = async (c, id) => { const j = (await get(c, `/api/sessions/${id}`)).j; return j ? { ...j, members: (j.people ?? []).filter((p) => p.call).map((p) => ({ ...p, userId: p.id })), others: (j.guests ?? []).map((g) => g.name) } : j; };
async function until(fn, ms = 14_000, step = 1000) {
  const end = Date.now() + ms; let v;
  while (Date.now() < end) { v = await fn(); if (v) return v; await sleep(step); }
  return fn();
}
const startNow = (c, title, extra = {}) => post(c, '/api/sessions', { title, where: 'remote', now: true, spots: 4, address: DISCORD_INVITE, visibility: 'public', ...extra });

function reset() {
  sql([
    `DELETE FROM open_session_invites WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa})`,
    `DELETE FROM open_session_joins WHERE session_id IN (SELECT id FROM open_sessions WHERE host_user_id IN ${inQa}) OR user_id IN ${inQa}`,
    `DELETE FROM open_sessions WHERE host_user_id IN ${inQa}`,
    ...['session_people', 'discord_people', 'discord_sessions', 'session_rooms', 'discord_scope', 'discord_links'].map((t) => `DELETE FROM ${t}`),
    `INSERT INTO discord_links (discord_id, user_id, linked_at) VALUES ${Object.entries(DC).map(([h, d]) => `('${d}', '${UID(h)}', 1)`).join(', ')}`,
    `DELETE FROM notifications WHERE user_id IN ${inQa}`,
    `DELETE FROM rate_limits WHERE key LIKE 'osession%' OR key LIKE 'discord-%'`,
  ]);
}
const made = [];
/** The community's own category, chosen on Opus as one that holds Sessions (what an admin does at /account/access/discord). */
const HALL = '820000000000000100';
const openHall = async (skip = []) => { await ctl('seed', { channels: [{ id: HALL, type: 4, name: 'Voice Rooms' }] }); sql([`INSERT OR REPLACE INTO discord_scope (guild_id, categories, skip, updated_at) VALUES ('${GUILD}', '["${HALL}"]', '${JSON.stringify(skip)}', 1)`]); };

const profiles = {};
const PID = (h) => profiles[UID(h)];

/** Everything back to a known start; the four fixtures signed in. */
async function prepare() {
console.log(`BASE ${BASE}  MOCK ${MOCK}  invite ${DISCORD_INVITE}`);
try { const r = await fetch(MOCK + '/__ctl/state', { method: 'POST' }); if (!r.ok) throw new Error(String(r.status)); } catch (e) { console.error('The mock Discord is not running:', e.message); process.exit(2); }
await ctl('reset');
await ctl('bot-perms', { permissions: ALL_BOT });
for (const h of Object.keys(DC)) await ctl('member', { user: DC[h], in: true, name: h.split('-')[0] + '_dc' });
reset();
for (const k of kvList('dc:room:')) kvDel(k);
kvDel('dc:bot');
for (const h of Object.keys(DC)) linkMember(h);
kvPut('dc:all', Object.keys(DC).map((h) => [UID(h), DC[h]]));
kvDel('dc:u:' + UID('demos-test'));
kvPut('status:v1', { off: [], quiet: [], conn: [], notes: {} });
Object.assign(profiles, Object.fromEntries(sql([`SELECT id, owner_user_id FROM profiles WHERE owner_user_id IN ${inQa} AND kind = 'musician'`], true).map((r) => [r.owner_user_id, r.id])));

  const B = await ctxFor('bogo-fixture'), P = await ctxFor('producer-test'), W = await ctxFor('writer-test'), M = await ctxFor('demos-test');
  return { B, P, W, M };
}

export { HALL, openHall, BASE, MOCK, ROOT, CRED, UID, QA, inQa, GUILD, DISCORD_INVITE, DC, ALL_BOT, NO_ROLES, CONNECT, score, check, eq, sleep, wrangler, sql, kvPut, kvDel, kvList, linkMember, ctl, mockState, voice, voiceChannels, gwCtl, listenAs, ctxFor, get, post, act, active, room, until, startNow, reset, made, PID, prepare };
