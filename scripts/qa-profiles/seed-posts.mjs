// Gives the LOCAL fixture owner a grid with one of every kind of post: a picture, several, words of three lengths, audio,
// a YouTube link, a shared release. Usage: BASE=http://localhost:8787 node scripts/qa-profiles/seed-posts.mjs (after seed.sh, login.mjs)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import { execSync } from 'node:child_process';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const unlimit = () => execSync('npx wrangler d1 execute opus-db --local --command "DELETE FROM rate_limits"', { stdio: 'ignore' });
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
const A = await as('bogo-fixture'), B = await as('producer-test');
const img = fs.readdirSync('/tmp/qa-img').filter((f) => f.endsWith('.jpg')).map((f) => '/tmp/qa-img/' + f);
const mk = async (data, files = {}) => {
  const r = await (await A.post('/api/posts', { data: { ...data, pics: files.pics?.length ?? 0 } })).json();
  if (!r.id) { console.log('post failed', r); return null; }
  for (const f of files.pics ?? []) await A.put('/api/posts/' + r.id, { data: fs.readFileSync(f), headers: { 'content-type': 'image/jpeg' } });
  if (files.audio) await A.put('/api/posts/' + r.id + '?audio=1', { data: fs.readFileSync(files.audio), headers: { 'content-type': 'audio/wav' } });
  if (r.draft) await A.post('/api/posts/' + r.id, { data: { action: 'publish' } });
  return r.id;
};
const peaks = Array.from({ length: 160 }, (_, i) => Math.round(18 + 70 * Math.abs(Math.sin(i / 7) * Math.cos(i / 23)) + (i * 37) % 12)).join(',');
unlimit();
const ids = [];
ids.push(await mk({ body: 'Tape hiss is an instrument.' }));
ids.push(await mk({ body: 'Three from the balcony, the night we finished tracking.' }, { pics: img.slice(8, 11) }));
ids.push(await mk({ body: 'Hook sketch, one take.', audio: { ms: 6000, peaks, title: 'Hook sketch' } }, { audio: '/tmp/qa-demo/latelight.wav' }));
ids.push(await mk({ body: 'What I learned mixing in a bedroom for six years: the room is never the problem people say it is. Learn three records so well that you can hear when your own low end is lying to you, then leave the plug-ins alone and move the fader.' }));
unlimit();
ids.push(await mk({ body: '' }, { pics: img.slice(12, 13) }));
ids.push(await mk({ body: 'The video is up. https://www.youtube.com/watch?v=dQw4w9WgXcQ' }));
const at = await (await A.get('/api/feed/attach')).json(), rel = at.items?.find((x) => x.kind === 'release') ?? at.items?.[0];
if (rel) ids.push(await mk({ body: 'Out everywhere.', ref: { kind: rel.kind, id: rel.id } }));
unlimit();
ids.push(await mk({ body: 'Contact sheet.' }, { pics: img.slice(20, 24) }));
for (const id of ids.slice(0, 5)) if (id) await B.post('/api/posts/' + id, { data: { action: 'like', on: true } });
if (ids[1] && ids[5]) await A.post('/api/page', { data: { pinPosts: [ids[1], ids[5]] } });
console.log('seeded', ids);
