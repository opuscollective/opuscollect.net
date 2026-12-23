// Release-readiness checks for the feed, LOCAL server only: the production blockers from the product review of
// 2026-12-22. Pictures and audio of a hidden post, who may repost, upload limits with and without a declared length,
// writes from another site, the Connections switch, and the participation counts.
// Needs the same fixtures as verify.mjs. Usage: BASE=http://localhost:8787 node scripts/qa-feed/verify-release.mjs
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
if (!/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(base)) throw new Error('local only');
const sql = (cmd) => JSON.parse(execFileSync('npx', ['wrangler', 'd1', 'execute', 'opus-db', '--local', '--json', '--command', cmd], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 26 }));
const row = (cmd) => sql(cmd)[0].results[0];
let pass = 0, fail = 0;
const ok = (c, what, got) => { if (c) pass++; else { fail++; console.log('FAIL', what, got === undefined ? '' : '| got: ' + JSON.stringify(got)); } };
const as = (h, headers = { origin: base }) => request.newContext({ baseURL: base, ...(h ? { storageState: `/tmp/qa/${h}.json` } : {}), extraHTTPHeaders: headers });
const [A, B, V] = await Promise.all([as('bogo-fixture'), as('producer-test'), as(null)]);
const UA = 'qa-u-bogo-fixture', UB = 'qa-u-producer-test';
const j = async (r) => { const t = await r.text(); let b = {}; try { b = JSON.parse(t); } catch { /* not JSON */ } return { s: r.status(), b, t }; };
const post = (ctx, url, data) => ctx.post(url, { data, maxRedirects: 0 }).then(j);
const get = (ctx, url) => ctx.get(url, { maxRedirects: 0 }).then(j);
const made = [];
const jpeg = execFileSync('python3', ['-c', 'import sys,io\nfrom PIL import Image\nb=io.BytesIO(); Image.new("RGB",(64,64),(40,40,40)).save(b,"JPEG"); sys.stdout.buffer.write(b.getvalue())']);
const wav = fs.readFileSync(process.env.AUDIO || '/tmp/qa-demo/demi1.wav');
// A raw request, for what a browser client would not send: no Origin, or a body with no declared length.
const cookie = (h) => JSON.parse(fs.readFileSync(`/tmp/qa/${h}.json`, 'utf8')).cookies.map((c) => c.name + '=' + c.value).join('; ');
const raw = (method, path, headers, body, chunked) => new Promise((done) => {
  const u = new URL(base + path);
  const rq = http.request({ host: u.hostname, port: u.port, path: u.pathname + u.search, method, headers }, (rs) => { let t = ''; rs.on('data', (d) => (t += d)); rs.on('end', () => done({ s: rs.statusCode, t })); });
  rq.on('error', () => done({ s: 0, t: 'connection closed' }));
  if (chunked) { let sent = 0; const piece = Buffer.alloc(1 << 20, 1); const go = () => { if (sent >= chunked) return rq.end(); sent += piece.length; rq.write(piece, () => setImmediate(go)); }; go(); }
  else rq.end(body);
});
sql('DELETE FROM rate_limits');
for (const [x, h] of [[A, 'producer-test'], [B, 'bogo-fixture']]) await post(x, '/api/connections/block', { handle: h, on: false });
const before = row("SELECT COUNT(*) AS n FROM product_events WHERE name LIKE 'post_%' OR name = 'follow_added'").n;

try {
  // --- 1. Media of a post that is no longer up
  let r = await post(A, '/api/posts', { body: 'qa release pic ' + Date.now(), pics: 1 });
  const pp = r.b.id; made.push(pp);
  let up = await A.put('/api/posts/' + pp, { data: jpeg, headers: { 'content-type': 'image/jpeg' } });
  ok(up.status() === 200, 'a picture uploads', up.status());
  const key = row(`SELECT key FROM post_media WHERE post_id='${pp}'`).key, pic = '/media/' + key;
  ok((await A.get(pic)).status() === 200, 'draft: its author sees the picture');
  ok((await B.get(pic)).status() === 404, 'draft: nobody else is served the picture');
  await post(A, '/api/posts/' + pp, { action: 'publish' });
  r = await B.get(pic);
  ok(r.status() === 200 && /private/.test(r.headers()['cache-control'] || ''), 'published: a member is served it, privately cached', r.headers()['cache-control']);
  ok((await V.get(pic)).status() !== 200, 'published: a visitor is not served it');
  sql(`UPDATE posts SET status='removed' WHERE id='${pp}'`); // what a moderator's Hide does
  r = await B.get(pic); ok(r.status() === 404, 'hidden by a moderator: the picture address answers 404', r.status());
  ok((await A.get(pic)).status() === 404, 'hidden: its author is not served it either');
  ok((await get(B, '/p/' + pp)).s === 404, 'hidden: the post has no page');
  sql(`UPDATE posts SET status='visible' WHERE id='${pp}'`);

  r = await post(A, '/api/posts', { body: 'qa release sound', audio: { ms: 4000, peaks: null, title: 'QA tone' } });
  const pa = r.b.id; made.push(pa);
  up = await A.put('/api/posts/' + pa + '?audio=1', { data: wav, headers: { 'content-type': 'audio/wav' } });
  await post(A, '/api/posts/' + pa, { action: 'publish' });
  ok(up.status() === 200 && (await B.get('/api/posts/' + pa + '/audio')).status() === 200, 'audio: a member hears it');
  const heldBefore = row(`SELECT COALESCE(SUM(audio_bytes),0) AS n FROM posts WHERE user_id='${UA}' AND audio_key IS NOT NULL AND status != 'removed'`).n;
  sql(`UPDATE posts SET status='removed' WHERE id='${pa}'`);
  ok((await B.get('/api/posts/' + pa + '/audio')).status() === 404, 'hidden: the audio address answers 404');
  ok((await A.get('/api/posts/' + pa + '/audio')).status() === 404, 'hidden: not served to its author either');
  const heldAfter = row(`SELECT COALESCE(SUM(audio_bytes),0) AS n FROM posts WHERE user_id='${UA}' AND audio_key IS NOT NULL AND status != 'removed'`).n;
  ok(heldBefore - heldAfter === wav.length, 'hidden: its audio no longer counts against the allowance', [heldBefore, heldAfter]);
  sql(`UPDATE posts SET status='visible' WHERE id='${pa}'`);

  // --- 2. Who may repost, and what
  ok((await post(B, '/api/posts', { repost: { post: pp, on: true } })).s === 200, 'a published member reposts a post they can see');
  await post(B, '/api/posts', { repost: { post: pp, on: false } });
  sql(`UPDATE profiles SET status='draft' WHERE owner_user_id='${UB}' AND kind='musician'`);
  r = await post(B, '/api/posts', { repost: { post: pp, on: true } });
  ok(r.s === 403 && !row(`SELECT COUNT(*) AS n FROM posts WHERE user_id='${UB}' AND repost_post='${pp}'`).n, 'an unpublished profile cannot repost', r.s);
  sql(`UPDATE profiles SET status='published' WHERE owner_user_id='${UB}' AND kind='musician'`);
  sql(`UPDATE profiles SET status='draft' WHERE owner_user_id='${UA}' AND kind='musician'`);
  r = await post(B, '/api/posts', { repost: { post: pp, on: true } });
  ok(r.s === 404, 'a post whose author is no longer published cannot be reposted', r.s);
  sql(`UPDATE profiles SET status='published' WHERE owner_user_id='${UA}' AND kind='musician'`);
  sql(`UPDATE posts SET status='removed' WHERE id='${pp}'`);
  ok((await post(B, '/api/posts', { repost: { post: pp, on: true } })).s === 404, 'a hidden post cannot be reposted');
  sql(`UPDATE posts SET status='visible' WHERE id='${pp}'`);
  await post(A, '/api/connections/block', { handle: 'producer-test', on: true });
  ok((await post(B, '/api/posts', { repost: { post: pp, on: true } })).s === 404, 'blocked: cannot repost');
  await post(A, '/api/connections/block', { handle: 'producer-test', on: false });

  // --- 3. Upload limits: oversized, and no declared length
  const draft = async (data) => { sql('DELETE FROM rate_limits'); const id = (await post(A, '/api/posts', data)).b.id; made.push(id); return id; };
  const ck = cookie('bogo-fixture');
  let d = await draft({ body: 'qa big audio', audio: { ms: 4000, peaks: null, title: 'big' } });
  let x = await raw('PUT', '/api/posts/' + d + '?audio=1', { cookie: ck, origin: base, 'content-type': 'audio/wav', 'content-length': 11 * 1024 * 1024 }, Buffer.alloc(11 * 1024 * 1024, 1));
  ok(x.s === 413 || x.s === 0, 'audio over 10 MB with its length declared is refused', x.s);
  x = await raw('PUT', '/api/posts/' + d + '?audio=1', { cookie: ck, origin: base, 'content-type': 'audio/wav', 'transfer-encoding': 'chunked' }, null, 12 * 1024 * 1024);
  ok(x.s === 413 || x.s === 0, 'audio over 10 MB with NO declared length is refused', x.s);
  ok(row(`SELECT audio_key AS k FROM posts WHERE id='${d}'`).k === null, 'and nothing was stored for it');
  x = await raw('PUT', '/api/posts/' + d + '?audio=1', { cookie: ck, origin: base, 'content-type': 'audio/wav', 'transfer-encoding': 'chunked' }, wav);
  ok(x.s === 200 && row(`SELECT audio_bytes AS n FROM posts WHERE id='${d}'`).n === wav.length, 'a small file with no declared length uploads, and its real size is recorded', x.s);
  d = await draft({ body: 'qa empty audio', audio: { ms: 4000, peaks: null, title: 'empty' } });
  x = await raw('PUT', '/api/posts/' + d + '?audio=1', { cookie: ck, origin: base, 'content-type': 'audio/wav', 'content-length': 0 }, '');
  ok(x.s === 400, 'an empty audio file is refused', x.s);
  // The allowance is counted from what is really held, so leaving the length out cannot get past it.
  sql(`INSERT INTO posts (id, user_id, body, status, on_feed, created_at, audio_key, audio_bytes, audio_ms) VALUES ('qa-rel-fill', '${UA}', 'qa fill', 'visible', 0, ${Date.now()}, 'po/qa-rel-fill/none', ${500 * 1024 * 1024 - 1000}, 1000)`);
  d = await draft({ body: 'qa over allowance', audio: { ms: 4000, peaks: null, title: 'over' } });
  x = await raw('PUT', '/api/posts/' + d + '?audio=1', { cookie: ck, origin: base, 'content-type': 'audio/wav', 'transfer-encoding': 'chunked' }, wav);
  ok(x.s === 413, 'the 500 MB allowance holds when the length is left out', x.s);
  sql("DELETE FROM posts WHERE id='qa-rel-fill'");
  d = await draft({ body: 'qa big pic', pics: 1 });
  x = await raw('PUT', '/api/posts/' + d, { cookie: ck, origin: base, 'content-type': 'image/jpeg', 'transfer-encoding': 'chunked' }, null, 6 * 1024 * 1024);
  ok(x.s === 413 || x.s === 0, 'a picture over 5 MB with no declared length is refused', x.s);
  ok(!row(`SELECT COUNT(*) AS n FROM post_media WHERE post_id='${d}'`).n, 'and no picture row was made');
  x = await raw('PUT', '/api/posts/' + d, { cookie: ck, origin: base, 'content-type': 'image/jpeg', 'content-length': 30 }, Buffer.from('<html>not a picture</html>....'));
  ok(x.s >= 400 && x.s < 500, 'a file that is not a picture is refused', x.s);

  // --- 4. Writes that do not come from an Opus page
  const like = JSON.stringify({ action: 'like', on: true }), jh = { 'content-type': 'application/json', 'content-length': Buffer.byteLength(like) };
  await post(B, '/api/posts/' + pp, { action: 'like', on: false });
  const liked = () => row(`SELECT COUNT(*) AS n FROM post_likes WHERE post_id='${pp}' AND user_id='${UB}'`).n;
  const ckB = cookie('producer-test');
  x = await raw('POST', '/api/posts/' + pp, { ...jh, cookie: ckB, origin: 'https://evil.example' }, like);
  ok(x.s === 403 && !liked(), 'another site (Origin) with the member’s cookie: refused, nothing changed', x.s);
  x = await raw('POST', '/api/posts/' + pp, { ...jh, cookie: ckB, 'sec-fetch-site': 'cross-site' }, like);
  ok(x.s === 403 && !liked(), 'no Origin but the browser says cross-site: refused', x.s);
  x = await raw('POST', '/api/posts/' + pp, { ...jh, cookie: ckB, 'sec-fetch-site': 'same-site' }, like);
  ok(x.s === 403 && !liked(), 'no Origin, same-site (another subdomain): refused', x.s);
  x = await raw('POST', '/api/posts/' + pp, { ...jh }, like);
  ok(x.s === 401 && !liked(), 'no Origin and no session: 401', x.s);
  x = await raw('DELETE', '/api/posts/' + pp, { origin: 'https://evil.example', cookie: ck }, '');
  ok(x.s === 403 && row(`SELECT status AS s FROM posts WHERE id='${pp}'`).s === 'visible', 'another site cannot delete a post', x.s);
  x = await raw('POST', '/api/posts/' + pp, { ...jh, cookie: ckB, origin: base, 'sec-fetch-site': 'same-origin' }, like);
  ok(x.s === 200 && liked() === 1, 'an Opus page still works', x.s);

  // --- 5. The Connections switch on a profile
  r = await get(B, '/bogo-fixture'); const shownBefore = /id="h-cx"/.test(r.t), countBefore = /pf-hd__conn[^]*?Connections?</.test(r.t);
  const cfg = (await get(A, '/api/page')).b;
  const hideNow = [...new Set([...(cfg.page?.hide ?? cfg.hide ?? []), 'connections'])];
  r = await post(A, '/api/page', { ...(cfg.page ?? cfg), hide: hideNow });
  ok(r.s === 200, 'the member switches Connections off', r.s);
  r = await get(B, '/bogo-fixture');
  ok(!/id="h-cx"/.test(r.t) && !/data-cx/.test(r.t), 'switched off: another member is sent no connection faces' + (shownBefore ? '' : ' (none were shown before either)'));
  ok(!/<b>\d+<\/b> Connections?</.test(r.t), 'switched off: nor the count' + (countBefore ? '' : ' (none before either)'));
  r = await post(A, '/api/page', { ...(cfg.page ?? cfg), hide: hideNow.filter((k) => k !== 'connections') });
  ok(r.s === 200, 'and back on');

  // --- 6. Counts only
  const after = sql("SELECT name, COUNT(*) AS n FROM product_events WHERE name LIKE 'post_%' OR name = 'follow_added' GROUP BY name")[0].results;
  const total = after.reduce((a, e) => a + e.n, 0);
  ok(total > before && after.some((e) => e.name === 'post_published') && after.some((e) => e.name === 'post_liked'), 'participation is counted by name', after);
  const cols = sql('PRAGMA table_info(product_events)')[0].results.map((c) => c.name).sort().join(',');
  ok(cols === 'at,id,name,user_id' || cols === 'at,name,user_id', 'a count row holds only who, what and when (no post, no person looked at)', cols);
} finally {
  for (const id of made) if (id) await A.delete('/api/posts/' + id).catch(() => {});
  sql(`DELETE FROM posts WHERE id='qa-rel-fill'; DELETE FROM rate_limits; UPDATE profiles SET status='published' WHERE owner_user_id IN ('${UA}','${UB}') AND kind='musician'; DELETE FROM blocks WHERE blocker_id IN ('${UA}','${UB}') AND blocked_id IN ('${UA}','${UB}')`);
}
console.log(pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
