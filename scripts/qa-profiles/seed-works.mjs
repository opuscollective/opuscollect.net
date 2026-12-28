// Gives two LOCAL fixtures works that are not music: the owner a music video and a cover, the photographer three projects.
// Usage: BASE=http://localhost:8787 node scripts/qa-profiles/seed-works.mjs (after seed.sh; signs lens-test in itself)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { request } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:8787';
const img = fs.readdirSync('/tmp/qa-img').filter((f) => f.endsWith('.jpg')).map((f) => '/tmp/qa-img/' + f);
const as = (h) => request.newContext({ baseURL: base, storageState: `/tmp/qa/${h}.json`, extraHTTPHeaders: { origin: base } });
const size = (b) => { for (let i = 2; i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } return [0, 0]; };
export async function work(ctx, w, pics = []) {
  const r = await ctx.post('/api/releases', { data: { quick: true, ...w } }), d = await r.json();
  if (!d.id) { console.log('not added', w.title, r.status(), d.error); return null; }
  for (const p of pics) { const b = fs.readFileSync(p), [x, y] = size(b), s = await ctx.post(`/api/releases/${d.id}/shots?w=${x}&h=${y}`, { data: b, headers: { 'content-type': 'image/jpeg' } }); if (!s.ok()) console.log('shot', s.status(), await s.text()); }
  const p = await ctx.post('/api/releases/' + d.id, { data: { action: 'publish' } }); if (!p.ok()) console.log('publish', await p.text());
  return d.id;
}
if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('seed-works.mjs')) {
const A = await as('bogo-fixture');
console.log(await work(A, { medium: 'music-video', title: 'Scenic, the film', role: 'video-director', mediaUrl: 'https://vimeo.com/76979871' }, img.slice(14, 15)));
console.log(await work(A, { medium: 'artwork', title: 'Night Bus cover', role: 'artwork', artist: 'Dre Halston' }, img.slice(30, 31)));
if (fs.existsSync('/tmp/qa/lens-test.json')) {
  const L = await as('lens-test');
  console.log(await work(L, { medium: 'photography', title: 'Sloss, after dark', role: 'photographer' }, img.slice(2, 8)));
  console.log(await work(L, { medium: 'campaign', title: 'Winter lookbook', role: 'photographer', artist: 'North Avenue', mediaUrl: 'https://example.com/lookbook' }, img.slice(16, 19)));
  console.log(await work(L, { medium: 'film', title: 'Six minutes in Ensley', role: 'cinematographer', mediaUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, img.slice(24, 25)));
}
}
