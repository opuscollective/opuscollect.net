// Security checks for Demo posts: permanent addresses, artwork, link Demos, Save (LOCAL only).
// Prereqs: scripts/qa-profiles/seed.sh, migration 0047 on the local D1, fixtures signed in to $QA_DIR
// (`node scripts/qa-demos/shots.mjs /tmp/qa-demos/shots --login --only=none`), wrangler dev on BASE.
// Usage: BASE=http://localhost:8853 node scripts/qa-demos/verify.mjs   Exit code 1 on any FAIL. Restores what it changes.
// The "review" blocks (independent security review, 2026-12-14) add: answers identical for unknown and not-yours on every
// new endpoint, artwork type / size / owner rules and R2 removal, link validation and embed-off, prefix collisions,
// an invited-but-unconfirmed collaborator, and what a session request about a Demo tells the recipient.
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
  "DELETE FROM demos WHERE id LIKE 'qa-d-scezz%' OR id LIKE 'qa-sr-%'",
  "DELETE FROM notifications WHERE ref_id IN (SELECT id FROM session_requests WHERE details = 'qa-secrev')",
  "DELETE FROM session_requests WHERE details = 'qa-secrev'",
  "DELETE FROM rate_limits WHERE key LIKE 'sreq:qa-u-writer-test%' OR key LIKE 'sreq:qa-u-producer-test%'",
  "DELETE FROM access_uses WHERE code = 'qa-secrev'",
  "UPDATE users SET email_verified_at = COALESCE(email_verified_at, 1788566400000) WHERE id = 'qa-u-producer-test'",
]);

const mk = (h) => request.newContext({ baseURL: BASE, storageState: h ? `${QA}/${h}.json` : undefined, extraHTTPHeaders: { origin: BASE }, maxRedirects: 0 });
const V = { owner: await mk(OWNER), conn: await mk('producer-test'), member: await mk('writer-test'), blocked: await mk('demos-test'), out: await mk(null) };
const txt = async (r) => { try { return await r.text(); } catch { return ''; } };
const get = async (c, u, headers) => { const r = await c.get(u, { headers }); return { s: r.status(), t: await txt(r), h: r.headers() }; };
const send = async (c, method, u, opts) => { const r = await c.fetch(u, { method, ...opts }); const t = await txt(r); let j = null; try { j = JSON.parse(t); } catch { /* */ } return { s: r.status(), j, t, h: r.headers() }; };
// Sounds (2026-12-16): making a sound needs the rights tick on the server; the Demo checks below are about access, so they tick it.
const post = (c, u, data) => send(c, 'POST', u, { data: u === '/api/demos' ? { rights: true, ...data } : data });
const esc = (s) => s.replace(/&/g, '&amp;');
const has = (html, t) => html.includes(t) || html.includes(esc(t)) || html.includes(esc(t).replace(/'/g, '&#39;'));
const headerNames = (h) => Object.keys(h).filter((k) => !['date', 'set-cookie', 'cf-cache-status', 'etag'].includes(k)).sort().join(',');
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
eq('member: artwork on someone else’s Demo refused (404, as for no Demo)', (await putArt(V.member, 'qa-d-scenic')).s, 404);
eq('art: a PNG declared as JPEG with no JPEG bytes refused', (await send(V.owner, 'PUT', '/api/demos/qa-d-scenic/art', { headers: { 'content-type': 'image/jpeg' }, data: Buffer.from('not an image at all') })).s, 415);
const linkMade = await post(V.owner, '/api/demos', { source: 'link', link: LINK, title: 'Qa link sketch', audience: 'connections' });
eq('owner: link Demo made', linkMade.s, 200);
const LID = linkMade.j?.id;
check('link Demo: canonical address returned', typeof linkMade.j?.href === 'string' && linkMade.j.href.startsWith('/' + OWNER + '/sounds/qa-link-sketch-'), linkMade.t.slice(0, 160));
for (const bad of ['http://untitled.stream/track/x1234', 'https://u:p@example.com/a', 'javascript:alert(1)', 'https://127.0.0.1/a', 'https://localhost/a']) {
  eq(`link Demo: refused ${bad}`, (await post(V.owner, '/api/demos', { source: 'link', link: bad, title: 'x', audience: 'private' })).s, 400);
}
eq('link Demo: an uploaded version refused (409, rights confirmed so only the link rule can refuse)', (await send(V.owner, 'POST', `/api/demos/${LID}/files?role=version`, { headers: { 'content-type': 'audio/mpeg', 'x-opus-rights': '1' }, data: Buffer.alloc(2048, 1) })).s, 409);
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
  check(`owner: /demos/${a} redirect to its permanent address`, [301, 302].includes(r.s) && canon[a].startsWith('/' + OWNER + '/sounds/'), `${r.s} ${r.h.location}`);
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
      check(`${tag}: page 404 headers match an unknown Demo's, no title`, headerNames(p.h) === headerNames(unknownNew.h) && !has(headersText(p.h), d.title), headerNames(p.h));
    }
    // the old address and a stale address (other words, other handle)
    const old = await get(c, `/demos/${d.id}${k}`);
    const stale = await get(c, `/writer-test/demos/old-words-${d.id.slice(0, 8)}${k}`);
    if (v === 'out') {
      check(`${tag}: old address goes to sign-in`, old.s === 302 && old.h.location.startsWith('/sign-in?next='), `${old.s}`);
    } else if (ok) {
      check(`${tag}: old address redirect to the permanent one${k ? ', k carried' : ''}`, [301, 302].includes(old.s) && old.h.location === canon[a] + k, `${old.s} ${old.h.location}`);
      if (d.id.length >= 8 || a === 'linkdemo') check(`${tag}: stale words and handle redirect to the permanent one`, [301, 302].includes(stale.s) && stale.h.location === canon[a] + k, `${stale.s} ${stale.h.location}`);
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
const surfaces = { 'profile': `/${OWNER}`, 'demos list': '/sounds?tab=explore', 'discover': '/discover', 'saved': '/sounds?tab=library', 'api list': '/api/demos' };
for (const [n, u] of Object.entries(surfaces)) {
  const r = await get(V.member, u);
  // Saved may hold the private-link Demo: this member holds its link and saved it.
  const bad = ['connections', 'link', 'private', 'linkdemo'].filter((a) => !(n === 'saved' && a === 'link')).filter((a) => has(r.t, demos[a].title) || r.t.includes(demos[a].id) || (canon[a] && r.t.includes(canon[a])));
  check(`member: ${n} carries no connections / link / only-me / link Demo`, !bad.length && !r.t.includes(LINK), bad.join());
  const rb = await get(V.blocked, u);
  const badB = Object.keys(demos).filter((a) => has(rb.t, demos[a].title) || (canon[a] && rb.t.includes(canon[a])));
  check(`blocked member: ${n} carries none of the owner’s Demos`, !badB.length && !rb.t.includes(LINK), badB.join());
}
const saved = await get(V.member, '/sounds?tab=library');
check('member: Saved lists the public and private-link Demos saved', has(saved.t, demos.public.title) && has(saved.t, demos.link.title));
check('member: a saved private-link Demo opens with its key', saved.t.includes('k=' + TOKEN));
const savedConn = await get(V.conn, '/sounds?tab=library');
check('connection: Saved lists the link Demo and Side B', has(savedConn.t, demos.linkdemo.title) && has(savedConn.t, demos.connections.title));
// Losing access removes the save from view silently.
eq('owner: Scenic to Only me', (await send(V.owner, 'PATCH', '/api/demos/qa-d-scenic', { data: { audience: 'private' } })).s, 200);
eq('owner: new private link for For A&R', (await send(V.owner, 'PATCH', '/api/demos/qa-d-ar', { data: { newLink: true } })).s, 200);
const saved2 = await get(V.member, '/sounds?tab=library');
check('member: lost access = gone from Saved, no trace', !has(saved2.t, demos.public.title) && !has(saved2.t, demos.link.title) && !saved2.t.includes('qa-d-scenic') && !saved2.t.includes('qa-d-ar'));
eq('member: old key no longer opens For A&R', (await get(V.member, canon.link + '?k=' + TOKEN)).s, 404);
eq('member: Scenic page 404 at once', (await get(V.member, canon.public)).s, 404);
eq('member: Scenic artwork 404 at once', (await V.member.get('/api/demos/qa-d-scenic/art')).status(), 404);
// The owner renames: the old address follows, the new one is current.
eq('owner: Scenic back to public', (await send(V.owner, 'PATCH', '/api/demos/qa-d-scenic', { data: { audience: 'public' } })).s, 200);
const ren = await send(V.owner, 'PATCH', `/api/demos/${LID}`, { data: { title: 'Qa renamed sketch' } });
check('owner: rename returns the new address', ren.s === 200 && /qa-renamed-sketch-/.test(ren.j?.href ?? ''), ren.t.slice(0, 120));
const fol = await get(V.conn, canon.linkdemo);
check('connection: the old address redirects to the renamed one', [301, 302].includes(fol.s) && /qa-renamed-sketch-/.test(fol.h.location ?? ''), `${fol.s} ${fol.h.location}`);
// A listener sees the link; nobody gets it through the API list.
const apiConn = await get(V.conn, '/api/demos');
check('connection: public API list never carries the link Demo', !apiConn.t.includes(LINK) && !apiConn.t.includes(LID));

// ---- link previews stay off ----
for (const a of ['public', 'connections']) {
  const r = await get(V.owner, canon[a]);
  check(`owner: ${a} page carries no og: or twitter: tags while previews are off`, r.s === 200 && !/property="og:|name="twitter:/.test(r.t));
}

// ---- review: answers that must not tell "exists, not yours" from "does not exist" ----
const same = (a, b) => a.s === b.s && a.t === b.t;
const NOPE = 'qa-d-zzzzzzzz';
{
  const sv0 = await post(V.member, `/api/demos/${NOPE}`, { action: 'save', on: true });
  const sv1 = await post(V.member, '/api/demos/qa-d-memo', { action: 'save', on: true });
  check('review: Save on an only-me Demo answers exactly as on no Demo', same(sv0, sv1) && sv0.s === 404, `${sv0.s}/${sv1.s}`);
  const tiny = Buffer.from(JPEG.subarray(0, 64));
  const pa0 = await send(V.member, 'PUT', `/api/demos/${NOPE}/art`, { headers: { 'content-type': 'image/png' }, data: tiny });
  const pa1 = await send(V.member, 'PUT', '/api/demos/qa-d-memo/art', { headers: { 'content-type': 'image/png' }, data: tiny });
  check('review: artwork PUT on someone’s only-me Demo answers as on no Demo (owner checked before the type)', same(pa0, pa1) && pa0.s === 404, `${pa0.s}/${pa1.s}`);
  const da0 = await send(V.member, 'DELETE', `/api/demos/${NOPE}/art`), da1 = await send(V.member, 'DELETE', '/api/demos/qa-d-scenic/art');
  check('review: artwork DELETE on someone’s public Demo answers as on no Demo', same(da0, da1) && da0.s === 404, `${da0.s}/${da1.s}`);
  const ga0 = await get(V.member, `/api/demos/${NOPE}/art`), ga1 = await get(V.member, '/api/demos/qa-d-sideb/art');
  check('review: artwork GET on a connections Demo (not connected) answers as on no Demo', same(ga0, ga1) && ga0.s === 404 && headerNames(ga0.h) === headerNames(ga1.h), `${ga0.s}/${ga1.s}`);
  const gk = await get(V.member, '/api/demos/qa-d-ar/art?k=wrong-token-0000000000');
  check('review: artwork with a wrong key answers as on no Demo', same(ga0, gk), `${gk.s}`);
}

// ---- review: signed out, the gate answers before anything about the Demo is read ----
{
  const a0 = await get(V.out, canon.private), a1 = await get(V.out, `/${OWNER}/demos/nothing-here-zzzzzzzz`);
  check('review: signed out, a real only-me address and a made-up one both 302 to sign-in, same body', a0.s === 302 && a1.s === 302 && a0.t === a1.t && a0.h.location.startsWith('/sign-in?next=') && a1.h.location.startsWith('/sign-in?next='), `${a0.s}/${a1.s}`);
  const b0 = await get(V.out, '/api/demos/qa-d-memo/art'), b1 = await get(V.out, `/api/demos/${NOPE}/art`);
  check('review: signed out, artwork of a real and a missing Demo: the same 401', same(b0, b1) && b0.s === 401, `${b0.s}/${b1.s}`);
  const c0 = await post(V.out, '/api/demos/qa-d-scenic', { action: 'save', on: true }), c1 = await post(V.out, `/api/demos/${NOPE}`, { action: 'save', on: true });
  check('review: signed out, Save on a real and a missing Demo: the same 401', same(c0, c1) && c0.s === 401, `${c0.s}/${c1.s}`);
}

// ---- review: artwork rules ----
eq('review: artwork with another declared type refused (415)', (await send(V.owner, 'PUT', '/api/demos/qa-d-scenic/art', { headers: { 'content-type': 'text/html' }, data: Buffer.from('<script>alert(1)</script>') })).s, 415);
eq('review: artwork over 3 MB refused (413)', (await send(V.owner, 'PUT', '/api/demos/qa-d-scenic/art', { headers: { 'content-type': 'image/jpeg' }, data: Buffer.concat([JPEG.subarray(0, 2), Buffer.alloc(3 * 1024 * 1024 + 16, 0)]) })).s, 413);
eq('review: signed out cannot set artwork (401)', (await send(V.out, 'PUT', '/api/demos/qa-d-scenic/art', { headers: { 'content-type': 'image/jpeg' }, data: JPEG })).s, 401);
eq('review: a connection who may listen cannot set artwork (404)', (await putArt(V.conn, 'qa-d-sideb')).s, 404);
eq('review: a collaborator cannot set artwork (404)', (await putArt(V.conn, 'qa-d-latelight')).s, 404);
{
  const k = sql(["SELECT artwork_key AS k FROM demos WHERE id='qa-d-sideb'"], true)[0]?.k ?? '';
  check('review: artwork key lives under demo/<id>/', k.startsWith('demo/qa-d-sideb/art-') && k.endsWith('.jpg'), k);
  const pg = await get(V.owner, canon.connections);
  check('review: the page names the artwork by the Worker address only, never the R2 key', pg.t.includes('/api/demos/qa-d-sideb/art?v=') && !pg.t.includes(k));
  eq('review: the public /media route never serves a Demo artwork key, even to the owner', (await V.owner.get('/media/' + k)).status(), 404);
  const art = await V.owner.get('/api/demos/qa-d-sideb/art');
  check('review: artwork served as JPEG with nosniff', /image\/jpeg/.test(art.headers()['content-type'] ?? '') && art.headers()['x-content-type-options'] === 'nosniff');
}

// ---- review: link Demos ----
for (const bad of ['data:text/html,<b>x</b>', 'vbscript:msgbox(1)', 'https://evil.example:8443/x', 'https://[::1]/a', 'https://10.0.0.1/a', 'https://0x7f000001/a', 'https://2130706433/a',
  'https://user@evil.example/a', 'https://metadata.google.internal/x', 'https://printer.local/a', 'https://evil.example/"><script>alert(1)</script>', 'https://soundcloud.com/']) {
  eq(`review: link refused ${bad}`, (await post(V.owner, '/api/demos', { source: 'link', link: bad, title: 'x', audience: 'private' })).s, 400);
}
eq('review: owner cannot change a link to javascript:', (await send(V.owner, 'PATCH', `/api/demos/${LID}`, { data: { link: 'javascript:alert(1)' } })).s, 400);
eq('review: a connection cannot change the link (404)', (await send(V.conn, 'PATCH', `/api/demos/${LID}`, { data: { link: 'https://evil.example/a' } })).s, 404);
{
  // The owner renamed it above: follow the old address once to the current one.
  const hop = await get(V.conn, canon.linkdemo);
  const pg = [301, 302].includes(hop.s) ? await get(V.conn, hop.h.location) : hop;
  eq('review: the link Demo page opens for a connection', pg.s, 200);
  const a = (pg.t.match(/<a[^>]*dl__go[^>]*>/) || [''])[0];
  check('review: "Listen on" opens the provider with no Referer (noreferrer, noopener, new tab)', a.includes(`href="${LINK}"`) && /rel="[^"]*noreferrer/.test(a) && /rel="[^"]*noopener/.test(a) && a.includes('target="_blank"'), a.slice(0, 200));
  check('review: no provider frame or embed slot on a link Demo (embed is off)', !/<iframe/i.test(pg.t) && !pg.t.includes('data-embed=') && !pg.t.includes('data-embed-play'));
  const ln = sql(["SELECT link_url AS u FROM demos WHERE id='" + LID + "'"], true)[0]?.u;
  eq('review: the link is stored as given (the Worker never rewrites or fetches it)', ln, LINK);
}

// ---- review: 8-character prefix collisions ----
// A second (old-style) Demo whose id shares Scenic's first 8 characters: private, someone else's, other words.
sql(["INSERT INTO demos (id, owner_user_id, title, context, needs, visibility, status, created_at, updated_at) VALUES ('qa-d-scezzPriv', '" + UID('writer-test') + "', 'Qa hidden collide', '', '', 'private', 'active', 1, 1)"]);
{
  const short = 'qa-d-sce';
  const r1 = await get(V.member, `/${OWNER}/demos/scenic-demo-${short}`);
  check('review: collision, the public Demo still opens by its words', [200, 301, 302].includes(r1.s) && !has(r1.t, 'Qa hidden collide') && !(r1.h.location ?? '').includes('scezzPriv'), `${r1.s} ${r1.h.location}`);
  const r2 = await get(V.conn, `/${OWNER}/demos/qa-hidden-collide-${short}`);
  check('review: collision, the private one is a 404 to anyone else, nothing in it', r2.s === 404 && !has(r2.t, 'Qa hidden collide') && r2.t.length === unknownNew.t.length, `${r2.s}`);
  const r2o = await get(V.member, `/${OWNER}/demos/qa-hidden-collide-${short}`);
  check('review: collision, its owner is sent to its full-id address (control)', [301, 302].includes(r2o.s) && r2o.h.location === '/sounds/qa-d-scezzPriv', `${r2o.s} ${r2o.h.location}`);
  const r3 = await get(V.owner, `/${OWNER}/demos/other-words-${short}`);
  check('review: collision, words that match neither resolve to nothing (404)', r3.s === 404 && !has(r3.t, 'Qa hidden collide'), `${r3.s}`);
  const r4 = await get(V.blocked, `/x/demos/qa-hidden-collide-${short}`);
  const r5 = await get(V.conn, '/demos/qa-d-scezzPriv');
  check('review: collision, its owner’s full id in the address is still a 404 to others', r4.s === 404 && r5.s === 404, `${r4.s}/${r5.s}`);
}
sql(["DELETE FROM demos WHERE id = 'qa-d-scezzPriv'"]);

// ---- review: an invited account whose email is not confirmed gets nothing, even as a collaborator ----
{
  const LL = sql(["SELECT title FROM demos WHERE id='qa-d-latelight'"], true)[0]?.title ?? 'Late light';
  sql(["INSERT OR IGNORE INTO access_uses (user_id, code, used_at) VALUES ('" + UID('producer-test') + "', 'qa-secrev', 1)", "UPDATE users SET email_verified_at = NULL WHERE id = '" + UID('producer-test') + "'"]);
  const yours = await get(V.conn, '/sounds?tab=library');
  check('review: unconfirmed collaborator, the gate still lets them in (control)', yours.s === 200, `${yours.s}`);
  check('review: unconfirmed collaborator, Shared lists none of the owner’s Demos (no title, artwork or link)', !has(yours.t, LL) && !yours.t.includes('qa-d-latelight') && !yours.t.includes(LINK));
  eq('review: unconfirmed collaborator, Demo page 404', (await get(V.conn, '/demos/qa-d-latelight')).s, 404);
  eq('review: unconfirmed collaborator, artwork 404', (await get(V.conn, '/api/demos/qa-d-scenic/art')).s, 404);
  eq('review: unconfirmed collaborator, Save 404', (await post(V.conn, '/api/demos/qa-d-latelight', { action: 'save', on: true })).s, 404);
  const sv = await get(V.conn, '/sounds?tab=library');
  check('review: unconfirmed, Saved shows nothing they saved before', !has(sv.t, demos.connections.title) && !has(sv.t, demos.linkdemo.title));
  sql(["DELETE FROM access_uses WHERE code = 'qa-secrev'", "UPDATE users SET email_verified_at = 1788566400000 WHERE id = '" + UID('producer-test') + "'"]);
}

// ---- review: a session request about a Demo ----
{
  const av = JSON.parse((await get(V.member, '/api/availability/bogo-fixture?minutes=60&days=31')).t || '{}');
  const starts = (av.availability?.slots ?? []).flatMap((d) => d.starts).slice(-3);
  const mine = await post(V.member, '/api/demos', { source: 'link', link: 'https://soundcloud.com/qa-secrev/only-me-thing', title: 'Qa only me secret', audience: 'private' });
  sql(["UPDATE demos SET id = 'qa-sr-mine' WHERE id = '" + mine.j?.id + "'"]);
  const req = (c, start, refId) => post(c, '/api/session-requests', { to: OWNER, type: 'recording', mode: 'remote', minutes: 60, start, details: 'qa-secrev', refKind: 'demo', refId });
  if (starts.length < 3) check('review: free times to test session requests', false, 'no free slots');
  else {
    const r0 = await req(V.member, starts[0], 'qa-sr-mine');
    eq('review: a member may attach their own only-me Demo to a request', r0.s, 201);
    const n = sql(["SELECT data FROM notifications WHERE ref_id = '" + r0.j?.id + "'"], true);
    check('review: the recipient’s notification does not carry the requester’s only-me Demo title', n.length === 1 && !String(n[0].data).includes('Qa only me secret'), JSON.stringify(n).slice(0, 200));
    const x0 = await req(V.member, starts[1], NOPE), x1 = await req(V.member, starts[1], 'qa-d-sideb');
    check('review: attaching the recipient’s connections Demo (not connected) answers as an unknown Demo', same(x0, x1) && x0.s === 400, `${x0.s}/${x1.s}`);
    const x2 = await req(V.member, starts[1], 'qa-d-ar');
    check('review: attaching a private-link Demo without being a collaborator answers as an unknown Demo', same(x0, x2), `${x2.s}`);
    const r1 = await req(V.member, starts[2], 'qa-d-scenic');
    const n1 = sql(["SELECT data FROM notifications WHERE ref_id = '" + r1.j?.id + "'"], true);
    check('review: a public Demo of the recipient is named in their notification (control)', r1.s === 201 && String(n1[0]?.data ?? '').includes('Scenic'), `${r1.s} ${JSON.stringify(n1).slice(0, 160)}`);
  }
  const tk = sql(["SELECT COUNT(*) AS n FROM notifications WHERE data LIKE '%" + TOKEN + "%'"], true)[0]?.n;
  eq('review: no notification anywhere carries the private-link token', tk, 0);
}

// ---- remove: artwork and saves go with it ----
eq('owner: artwork on the link Demo before removal', (await putArt(V.owner, LID)).s, 200);
const artKey = sql(["SELECT artwork_key AS k FROM demos WHERE id='" + LID + "'"], true)[0]?.k ?? '';
const r2Has = (key) => { try { execFileSync('npx', ['wrangler', 'r2', 'object', 'get', 'opus-media/' + key, '--local', '--pipe'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'ignore'] }); return true; } catch { return false; } };
check('review: the artwork object is in R2 before removal (control)', !!artKey && r2Has(artKey), artKey);
eq('owner: remove the link Demo', (await send(V.owner, 'DELETE', `/api/demos/${LID}`)).s, 200);
const left = sql(["SELECT (SELECT COUNT(*) FROM demos WHERE id='" + LID + "') AS d, (SELECT COUNT(*) FROM demo_saves WHERE demo_id='" + LID + "') AS s"], true)[0];
check('removed: no row and no saves left', left.d === 0 && left.s === 0, JSON.stringify(left));
eq('connection: removed Demo 404', (await get(V.conn, canon.linkdemo)).s, 404);
eq('owner: delete artwork from Voice memo', (await send(V.owner, 'DELETE', '/api/demos/qa-d-memo/art')).s, 200);
eq('owner: Voice memo artwork 404 after removal', (await V.owner.get('/api/demos/qa-d-memo/art')).status(), 404);
check('review: removing the Demo deletes its artwork from R2', !!artKey && !r2Has(artKey), artKey);

for (const id of ['qa-d-scenic', 'qa-d-sideb', 'qa-d-ar']) await send(V.owner, 'DELETE', `/api/demos/${id}/art`);
restore();
console.log(`\n${passes} PASS, ${fails} FAIL`);
process.exit(fails ? 1 : 0);
