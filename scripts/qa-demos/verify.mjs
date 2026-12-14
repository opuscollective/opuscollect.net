// Security checks for Demo posts: permanent addresses, artwork, link Demos, Save (LOCAL only).
// Prereqs: scripts/qa-profiles/seed.sh, migration 0047 on the local D1, fixtures signed in to $QA_DIR
// (`node scripts/qa-demos/shots.mjs /tmp/qa-demos/shots --login --only=none`), wrangler dev on BASE.
// Usage: BASE=http://localhost:8853 node scripts/qa-demos/verify.mjs   Exit code 1 on any FAIL. Restores what it changes.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { request } = require('playwright');

const BASE = process.env.BASE || 'http://localhost:8853';
const QA = process.env.QA_DIR || '/tmp/qa-demos';
const ROOT = new URL('../..', import.meta.url).pathname;
const FIX = JSON.parse(fs.readFileSync(new URL('../qa-profiles/demos.json', import.meta.url)));
const D = FIX.demos, TOKEN = FIX.linkToken;
const OWNER = 'bogo-fixture', UID = (h) => 'qa-u-' + h;
const JPEG = fs.readFileSync('/tmp/qa-img/cover-00.jpg');
const LINK = 'https://untitled.stream/library/track/QaSecret9xYz';

let passes = 0, fails = 0;
const check = (name, ok, detail = '') => { ok ? passes++ : fails++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : '  [' + detail + ']'}`); };
const eq = (name, got, want) => check(name, Array.isArray(want) ? want.includes(got) : got === want, `got ${got}, want ${want}`);

function sql(statements, json = false) {
  const f = path.join(os.tmpdir(), `qa-dv-${process.pid}-${Math.random().toString(36).slice(2)}.sql`);
  fs.writeFileSync(f, statements.join(';\n') + ';\n');
  try {
    const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--file', f, ...(json ? ['--json'] : [])], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return json ? JSON.parse(out.slice(out.indexOf('['))).flatMap((r) => r.results ?? []) : null;
  } finally { fs.rmSync(f, { force: true }); }
}
const restore = () => sql([
  "UPDATE demos SET visibility='public', audience='', link_token=NULL WHERE id IN ('qa-d-scenic','qa-d-latelight')",
  "UPDATE demos SET visibility='shared', audience='connections', link_token=NULL WHERE id='qa-d-sideb'",
  "UPDATE demos SET visibility='shared', audience='link', link_token='" + TOKEN + "' WHERE id='qa-d-ar'",
  "UPDATE demos SET visibility='private', audience='', link_token=NULL WHERE id='qa-d-memo'",
  "DELETE FROM blocks WHERE blocker_id='" + UID(OWNER) + "' AND blocked_id='" + UID('demos-test') + "'",
  "DELETE FROM demo_saves WHERE user_id LIKE 'qa-u-%'",
  "DELETE FROM rate_limits WHERE key LIKE 'demo%'",
]);

const mk = (h) => request.newContext({ baseURL: BASE, storageState: h ? `${QA}/${h}.json` : undefined, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
const V = { owner: await mk(OWNER), conn: await mk('producer-test'), member: await mk('writer-test'), blocked: await mk('demos-test'), out: await mk(null) };
const txt = async (r) => { try { return await r.text(); } catch { return ''; } };
const get = async (c, u, headers) => { const r = await c.get(u, { headers }); return { s: r.status(), t: await txt(r), h: r.headers() }; };
const send = async (c, method, u, opts) => { const r = await c.fetch(u, { method, ...opts }); const t = await txt(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; };
const post = (c, u, data) => send(c, 'POST', u, { data });
const esc = (s) => s.replace(/&/g, '&amp;');
const has = (html, t) => html.includes(t) || html.includes(esc(t)) || html.includes(esc(t).replace(/'/g, '&#39;'));
const headersText = (h) => Object.entries(h).filter(([k]) => k !== 'set-cookie').map(([k, v]) => k + ': ' + v).join('\n');

console.log('Restoring fixtures, signing check...');
restore();
const me = await get(V.owner, '/api/messages/unread');
if (me.s !== 200) { console.log('Fixtures are not signed in; run shots.mjs --login first.'); process.exit(1); }

// ---- set up: artwork on two Demos, a link Demo, a block ----
const putArt = (c, id) => send(c, 'PUT', `/api/demos/${id}/art`, { headers: { 'content-type': 'image/jpeg' }, data: JPEG });
eq('owner: artwork on Scenic (public)', (await putArt(V.owner, 'qa-d-scenic')).s, 200);
eq('owner: artwork on Voice memo (only me)', (await putArt(V.owner, 'qa-d-memo')).s, 200);
eq('owner: artwork on Side B (connections)', (await putArt(V.owner, 'qa-d-sideb')).s, 200);
eq('owner: artwork on For A&R (link)', (await putArt(V.owner, 'qa-d-ar')).s, 200);
eq('member: artwork on someone else’s Demo refused', (await putArt(V.member, 'qa-d-scenic')).s, [403, 404]);
eq('art: a PNG declared as JPEG with no JPEG bytes refused', (await send(V.owner, 'PUT', '/api/demos/qa-d-scenic/art', { headers: { 'content-type': 'image/jpeg' }, data: Buffer.from('not an image at all') })).s, 415);
const linkMade = await post(V.owner, '/api/demos', { source: 'link', link: LINK, title: 'Qa link sketch', audience: 'connections' });
eq('owner: link Demo made', linkMade.s, 200);
const LID = linkMade.j?.id;
check('link Demo: canonical address returned', typeof linkMade.j?.href === 'string' && linkMade.j.href.startsWith('/' + OWNER + '/demos/qa-link-sketch-'), linkMade.t.slice(0, 160));
for (const bad of ['http://untitled.stream/track/x1234', 'https://u:p@example.com/a', 'javascript:alert(1)', 'https://127.0.0.1/a', 'https://localhost/a']) {
  eq(`link Demo: refused ${bad}`, (await post(V.owner, '/api/demos', { source: 'link', link: bad, title: 'x', audience: 'private' })).s, 400);
}
eq('link Demo: an uploaded version refused', (await send(V.owner, 'POST', `/api/demos/${LID}/files`, { headers: { 'content-type': 'audio/mpeg', 'x-file-name': 'a.mp3', 'x-role': 'version' }, data: Buffer.alloc(2048, 1) })).s, [400, 409, 415]);
sql(["INSERT OR IGNORE INTO blocks (blocker_id,blocked_id,created_at) VALUES ('" + UID(OWNER) + "','" + UID('demos-test') + "'," + Date.now() + ')']);

// ---- the matrix ----
const demos = {
  public: { id: 'qa-d-scenic', title: 'Scenic (demo)' },
  connections: { id: 'qa-d-sideb', title: 'Side B sketch' },
  link: { id: 'qa-d-ar', title: 'For A&R' },
  private: { id: 'qa-d-memo', title: 'Voice memo 14' },
  linkdemo: { id: LID, title: 'Qa link sketch', url: LINK },
};
// who may listen: owner always; conn (connected to owner) public+connections+linkdemo(connections); member public; link holder = member+k; blocked none.
const may = {
  owner: () => true,
  conn: (a) => ['public', 'connections', 'linkdemo'].includes(a),
  member: (a) => a === 'public',
  holder: (a) => a === 'public' || a === 'link',
  blocked: () => false,
  out: () => false,
};
const ctx = (v) => (v === 'holder' ? V.member : V[v]);
const q = (v, a) => (v === 'holder' && a === 'link' ? '?k=' + TOKEN : '');

// The canonical paths, as the owner sees them.
const canon = {};
for (const [a, d] of Object.entries(demos)) {
  const r = await get(V.owner, `/demos/${d.id}`);
  canon[a] = (r.h.location || '').split('?')[0];
  check(`owner: /demos/${a} 301 to its permanent address`, r.s === 301 && canon[a].startsWith('/' + OWNER + '/demos/'), `${r.s} ${r.h.location}`);
}
const unknownOld = await get(V.member, '/demos/qa-d-nothere');
const unknownNew = await get(V.member, `/${OWNER}/demos/nothing-here-zzzzzzzz`);
eq('unknown Demo (old address): 404', unknownOld.s, 404);
eq('unknown Demo (new address): 404', unknownNew.s, 404);

for (const v of ['owner', 'conn', 'member', 'holder', 'blocked', 'out']) {
  for (const [a, d] of Object.entries(demos)) {
    const c = ctx(v), k = q(v, a), ok = may[v](a), tag = `${v} / ${a}`;
    // permanent address
    const p = await get(c, canon[a] + k);
    if (v === 'out') {
      check(`${tag}: page goes to sign-in, nothing else`, p.s === 302 && p.h.location.startsWith('/sign-in?next=') && !has(p.t, d.title), `${p.s} ${p.h.location}`);
    } else if (ok) {
      eq(`${tag}: page 200`, p.s, 200);
      check(`${tag}: page shows the title`, has(p.t, d.title));
    } else {
      check(`${tag}: page 404 like an unknown Demo, nothing in it`, p.s === 404 && !has(p.t, d.title) && !p.t.includes(d.id) && p.t.length === unknownNew.t.length && !p.h.location, `${p.s} len ${p.t.length}/${unknownNew.t.length}`);
    }
    // the old address and a stale address (other words, other handle)
    const old = await get(c, `/demos/${d.id}${k}`);
    const stale = await get(c, `/writer-test/demos/old-words-${d.id.slice(0, 8)}${k}`);
    if (v === 'out') {
      check(`${tag}: old address goes to sign-in`, old.s === 302 && old.h.location.startsWith('/sign-in?next='), `${old.s}`);
    } else if (ok) {
      check(`${tag}: old address 301 to the permanent one${k ? ', k carried' : ''}`, old.s === 301 && old.h.location === canon[a] + k, `${old.s} ${old.h.location}`);
      if (d.id.length >= 8 || a === 'linkdemo') check(`${tag}: stale words and handle 301 to the permanent one`, stale.s === 301 && stale.h.location === canon[a] + k, `${stale.s} ${stale.h.location}`);
    } else {
      check(`${tag}: old address 404, no title in headers or body`, old.s === 404 && !old.h.location && !has(old.t, d.title) && !has(headersText(old.h), d.title) && old.t.length === unknownOld.t.length, `${old.s} ${old.h.location ?? ''}`);
      check(`${tag}: stale address 404, no redirect`, stale.s === 404 && !stale.h.location && !has(stale.t, d.title), `${stale.s} ${stale.h.location ?? ''}`);
    }
    // artwork
    if (a !== 'linkdemo') {
      const art = await c.get(`/api/demos/${d.id}/art${k}`);
      const body = await art.body().catch(() => Buffer.alloc(0));
      if (ok) check(`${tag}: artwork served privately`, art.status() === 200 && /image\/jpeg/.test(art.headers()['content-type'] ?? '') && /no-store/.test(art.headers()['cache-control'] ?? '') && body.length > 100, `${art.status()}`);
      else check(`${tag}: artwork not served`, [401, 404].includes(art.status()) && !/image/.test(art.headers()['content-type'] ?? ''), `${art.status()}`);
    }
    // audio (uploaded Demos)
    if (a !== 'linkdemo') {
      const f = D[Object.keys(D).find((x) => D[x].demo === d.id)].file;
      const r = await c.get(`/api/demos/${d.id}/files/${f}${k}`, { headers: { range: 'bytes=0-99' } });
      const s = r.status(); await txt(r);
      if (ok) check(`${tag}: audio plays`, s === 206 || s === 200, `${s}`);
      else check(`${tag}: audio not served`, [401, 404].includes(s), `${s}`);
    }
    // the link address of a link Demo
    if (a === 'linkdemo') {
      if (ok && v !== 'out') check(`${tag}: link shown to a listener`, p.t.includes(LINK));
      else check(`${tag}: link address never in the answer`, !p.t.includes(LINK) && !old.t.includes(LINK) && !stale.t.includes(LINK));
    }
    // Save
    if (v !== 'out') {
      const sv = await post(c, `/api/demos/${d.id}`, { action: 'save', on: true, k: k ? TOKEN : undefined });
      if (ok && v !== 'owner') eq(`${tag}: save`, sv.s, 200);
      else if (!ok) check(`${tag}: save refused like a missing Demo`, sv.s === 404 && !has(sv.t, d.title), `${sv.s} ${sv.t.slice(0, 80)}`);
    } else {
      eq(`${tag}: save needs sign-in`, (await post(c, `/api/demos/${d.id}`, { action: 'save', on: true })).s, 401);
    }
  }
}

// ---- lists: what a member sees elsewhere ----
const surfaces = { 'profile': `/${OWNER}`, 'demos list': '/demos?tab=open', 'discover': '/discover', 'saved': '/demos?tab=saved', 'api list': '/api/demos' };
for (const [n, u] of Object.entries(surfaces)) {
  const r = await get(V.member, u);
  // Saved may hold the private-link Demo: this member holds its link and saved it.
  const bad = ['connections', 'link', 'private', 'linkdemo'].filter((a) => !(n === 'saved' && a === 'link')).filter((a) => has(r.t, demos[a].title) || r.t.includes(demos[a].id) || (canon[a] && r.t.includes(canon[a])));
  check(`member: ${n} carries no connections / link / only-me / link Demo`, !bad.length && !r.t.includes(LINK), bad.join());
  const rb = await get(V.blocked, u);
  const badB = Object.keys(demos).filter((a) => has(rb.t, demos[a].title) || (canon[a] && rb.t.includes(canon[a])));
  check(`blocked member: ${n} carries none of the owner’s Demos`, !badB.length && !rb.t.includes(LINK), badB.join());
}
const saved = await get(V.member, '/demos?tab=saved');
check('member: Saved lists the public and private-link Demos saved', has(saved.t, demos.public.title) && has(saved.t, demos.link.title));
check('member: a saved private-link Demo opens with its key', saved.t.includes('k=' + TOKEN));
const savedConn = await get(V.conn, '/demos?tab=saved');
check('connection: Saved lists the link Demo and Side B', has(savedConn.t, demos.linkdemo.title) && has(savedConn.t, demos.connections.title));
// Losing access removes the save from view silently.
eq('owner: Scenic to Only me', (await send(V.owner, 'PATCH', '/api/demos/qa-d-scenic', { data: { audience: 'private' } })).s, 200);
eq('owner: new private link for For A&R', (await send(V.owner, 'PATCH', '/api/demos/qa-d-ar', { data: { newLink: true } })).s, 200);
const saved2 = await get(V.member, '/demos?tab=saved');
check('member: lost access = gone from Saved, no trace', !has(saved2.t, demos.public.title) && !has(saved2.t, demos.link.title) && !saved2.t.includes('qa-d-scenic') && !saved2.t.includes('qa-d-ar'));
eq('member: old key no longer opens For A&R', (await get(V.member, canon.link + '?k=' + TOKEN)).s, 404);
eq('member: Scenic page 404 at once', (await get(V.member, canon.public)).s, 404);
eq('member: Scenic artwork 404 at once', (await V.member.get('/api/demos/qa-d-scenic/art')).status(), 404);
// The owner renames: the old address follows, the new one is current.
eq('owner: Scenic back to public', (await send(V.owner, 'PATCH', '/api/demos/qa-d-scenic', { data: { audience: 'public' } })).s, 200);
const ren = await send(V.owner, 'PATCH', `/api/demos/${LID}`, { data: { title: 'Qa renamed sketch' } });
check('owner: rename returns the new address', ren.s === 200 && /qa-renamed-sketch-/.test(ren.j?.href ?? ''), ren.t.slice(0, 120));
const fol = await get(V.conn, canon.linkdemo);
check('connection: the old address 301s to the renamed one', fol.s === 301 && /qa-renamed-sketch-/.test(fol.h.location ?? ''), `${fol.s} ${fol.h.location}`);
// A listener sees the link; nobody gets it through the API list.
const apiConn = await get(V.conn, '/api/demos');
check('connection: public API list never carries the link Demo', !apiConn.t.includes(LINK) && !apiConn.t.includes(LID));

// ---- link previews stay off ----
for (const a of ['public', 'connections']) {
  const r = await get(V.owner, canon[a]);
  check(`owner: ${a} page carries no og: or twitter: tags while previews are off`, r.s === 200 && !/property="og:|name="twitter:/.test(r.t));
}

// ---- remove: artwork and saves go with it ----
const art = sql(["SELECT artwork_key FROM demos WHERE id='" + LID + "'"], true);
eq('owner: remove the link Demo', (await send(V.owner, 'DELETE', `/api/demos/${LID}`)).s, 200);
const left = sql(["SELECT (SELECT COUNT(*) FROM demos WHERE id='" + LID + "') AS d, (SELECT COUNT(*) FROM demo_saves WHERE demo_id='" + LID + "') AS s"], true)[0];
check('removed: no row and no saves left', left.d === 0 && left.s === 0, JSON.stringify(left));
eq('connection: removed Demo 404', (await get(V.conn, canon.linkdemo)).s, 404);
eq('owner: delete artwork from Voice memo', (await send(V.owner, 'DELETE', '/api/demos/qa-d-memo/art')).s, 200);
eq('owner: Voice memo artwork 404 after removal', (await V.owner.get('/api/demos/qa-d-memo/art')).status(), 404);
void art;

for (const id of ['qa-d-scenic', 'qa-d-sideb', 'qa-d-ar']) await send(V.owner, 'DELETE', `/api/demos/${id}/art`);
restore();
console.log(`\n${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
