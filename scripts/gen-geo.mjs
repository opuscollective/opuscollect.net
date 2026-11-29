// World's city list: every town of 1,000+ people (GeoNames, CC BY 4.0, via the `all-the-cities` package),
// written as small text files the browser fetches by the first two letters typed. No service is called at
// search time, so it costs nothing and what a member types never leaves Opus.
//   public/data/geo/<aa>.txt   one town per line: name \t country \t US state \t lat*100 \t lng*100 \t population in thousands
//   public/data/geo/hubs.txt   the same lines for cities of 100,000+, used to fold a suburb into its city
// Run by astro.config.mjs before dev and build; the output is not committed.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const GEO_VERSION = '1';
const out = fileURLToPath(new URL('../public/data/geo/', import.meta.url));
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const shardKey = (s) => (fold(s).replace(/ /g, '') + '__').slice(0, 2);

export function generate(force = false) {
  const stamp = out + 'v' + GEO_VERSION + '.txt';
  if (!force && existsSync(stamp)) return false;
  const cities = createRequire(import.meta.url)('all-the-cities');
  rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true });
  const shards = new Map(), hubs = [], seen = new Set();
  for (const c of [...cities].sort((a, b) => b.population - a.population)) {
    const name = c.name.replace(/[\t\n]/g, ' ').trim();
    if (!name || name.length > 40 || !/^[A-Z]{2}$/.test(c.country)) continue;
    const region = c.country === 'US' && /^[A-Z]{2}$/.test(c.adminCode) ? c.adminCode : '';
    const [lng, lat] = c.loc.coordinates;
    const dup = `${fold(name)}|${c.country}|${region}|${Math.round(lat)}|${Math.round(lng)}`;
    if (seen.has(dup)) continue; seen.add(dup);
    const line = [name, c.country, region, Math.round(lat * 100), Math.round(lng * 100), Math.round(c.population / 1000)].join('\t');
    const k = shardKey(name);
    (shards.get(k) ?? shards.set(k, []).get(k)).push(line);
    if (c.population >= 100000) hubs.push(line);
  }
  for (const [k, lines] of shards) writeFileSync(out + k + '.txt', lines.join('\n'));
  writeFileSync(out + 'hubs.txt', hubs.join('\n'));
  writeFileSync(stamp, 'City data: GeoNames (geonames.org), CC BY 4.0.\n');
  return true;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(generate(true) ? 'City list written.' : 'Up to date.');
