// Fills a LOCAL feed with a few real-shaped posts (words, pictures, audio, a shared sound) from the fixture members.
// Usage: BASE=http://localhost:8787 node scripts/qa-feed/seed.mjs   (after qa-profiles/seed.sh and login.mjs)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const require = createRequire(import.meta.url);
const { request } = require('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const unlimit = () => execSync('npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits"', { stdio: 'ignore' });
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
const A = await as('bogo-fixture'), B = await as('producer-test'), C = await as('writer-test'), D = await as('demos-test');
const mk = async (ctx, data, files = {}) => {
  const r = await (await ctx.post('/api/posts', { data: { ...data, pics: files.pics?.length ?? 0 } })).json();
  if (!r.id) { console.log('post failed', r); return null; }
  for (const f of files.pics ?? []) await ctx.put('/api/posts/' + r.id, { data: fs.readFileSync(f), headers: { 'content-type': 'image/jpeg' } });
  if (files.audio) await ctx.put('/api/posts/' + r.id + '?audio=1', { data: fs.readFileSync(files.audio), headers: { 'content-type': 'audio/wav' } });
  if (r.draft) await ctx.post('/api/posts/' + r.id, { data: { action: 'publish' } });
  return r.id;
};
const peaks = (n = 160) => Array.from({ length: n }, (_, i) => Math.round(18 + 70 * Math.abs(Math.sin(i / 7) * Math.cos(i / 23)) + (i * 37) % 12)).join(',');
const img = fs.readdirSync('/tmp/qa-img').filter((f) => f.endsWith('.jpg')).map((f) => '/tmp/qa-img/' + f);
unlimit();
for (const [x, h] of [[A, 'producer-test'], [A, 'writer-test'], [C, 'bogo-fixture'], [D, 'bogo-fixture']]) await x.post('/api/follow', { data: { handle: h, on: true } });
const p1 = await mk(C, { body: 'Second verse finally sits right. Rewrote the bridge three times this week and the simplest version won.' });
const p2 = await mk(B, { body: 'Late session at the studio. Tracking drums tomorrow.' }, { pics: img.slice(0, 2) });
const p3 = await mk(B, { body: 'Rough bounce from tonight. Hook is a placeholder, tell me if the low end is too much.', audio: { ms: 6000, peaks: peaks(), title: 'Late Light (rough)' } }, { audio: '/tmp/qa-demo/latelight.wav' });
const at = await (await D.get('/api/feed/attach')).json();
const p4 = at.items?.[0] ? await mk(D, { body: 'Open verse on this one if anyone hears something.', ref: { kind: at.items[0].kind, id: at.items[0].id } }) : null;
unlimit();
const p5 = await mk(A, { body: 'Birmingham, who is around this weekend? Looking to put a room together Saturday night.' }, { pics: img.slice(2, 3) });
const p6 = await mk(C, { body: 'Not everything has to be a release. Sometimes it is just a good day in the room.' });
for (const [ctx, id] of [[A, p3], [C, p3], [D, p3], [A, p1], [B, p5], [C, p5], [D, p2]]) if (id) await ctx.post('/api/posts/' + id, { data: { action: 'like', on: true } });
if (p3) { const c = await (await A.post('/api/posts/' + p3 + '/comments', { data: { body: 'Low end is right. Keep the hook exactly like that.' } })).json(); await B.post('/api/posts/' + p3 + '/comments', { data: { body: 'Appreciate that. Sending stems tonight.', parent: c.id } }); await C.post('/api/posts/' + p3 + '/comments', { data: { body: 'I have a second verse idea for this.' } }); }
if (p1) await B.post('/api/posts', { data: { repost: { post: p1 } } });
console.log('seeded', { p1, p2, p3, p4, p5, p6 });
