import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { portraitHtml, portraitRowHtml } from '../src/lib/person.ts';

const root = new URL('..', import.meta.url).pathname;

test('a portrait is the circle and the name, nothing else by default', () => {
  const html = portraitHtml({ name: 'June Park', href: '/june', photo: '/media/p/x/photo-a.jpg' });
  assert.match(html, /^<li class="ptr"><a class="ptr__hit" href="\/june">/);
  assert.match(html, /<img class="ptr__img" src="\/media\/p\/x\/photo-a.jpg" alt="" loading="lazy"/);
  assert.match(html, /<span class="ptr__n">June Park<\/span>/);
  assert.doesNotMatch(html, /ptr__line|ptr__sample|ptr__vb/);
});

test('no photo: the quiet Opus mark, never initials', () => {
  const html = portraitHtml({ name: 'June Park', href: '/june' });
  assert.match(html, /class="ptr__pic st-blank"/);
  assert.doesNotMatch(html, /<img|>JP<|>J</);
});

test('verified sits beside the name; a sample is labelled; names are escaped', () => {
  const v = portraitHtml({ name: 'A <b>', verified: true, sample: true, line: 'Producer' });
  assert.match(v, /<span class="ptr__name"><span class="ptr__n">A &lt;b&gt;<\/span><span class="ptr__vb" title="Opus Verified">/);
  assert.match(v, /<span class="ptr__sample">Sample<\/span>/);
  assert.match(v, /<span class="ptr__line">Producer<\/span>/);
  // No address: not a link.
  assert.match(v, /<span class="ptr__hit">/);
});

test('World opens its own card: a button with a full label, and the item keeps its hooks', () => {
  const html = portraitHtml({ name: 'Kai' }, { tag: 'li', attrs: 'data-id="p1" data-pid="p1"', open: 'Kai, Producer, Atlanta. Open preview' });
  assert.match(html, /^<li class="ptr" data-id="p1" data-pid="p1"><button type="button" class="ptr__hit" data-open aria-label="Kai, Producer, Atlanta. Open preview">/);
  assert.match(html, /data-face/);
});

test('a row names itself so its place can be put back', () => {
  assert.equal(portraitRowHtml(['<li></li>'], { key: 'spec-dj', label: 'DJs' }), '<ul class="prow" role="list" data-prow="spec-dj" aria-label="DJs"><li></li></ul>');
});

// Sample people are development and preview data only. They come from one file, and every place that loads it must
// check both switches, so production (SHOW_SAMPLE_DATA=0, SITE_ENV=production) never lists one in any discovery list.
test('sample people never reach production', () => {
  const cfg = fs.readFileSync(path.join(root, 'wrangler.jsonc'), 'utf8');
  const prodVars = /"vars":\s*\{[^}]*\}/.exec(cfg)?.[0] ?? '';
  assert.match(prodVars, /"SITE_ENV":\s*"production"/);
  assert.match(prodVars, /"SHOW_SAMPLE_DATA":\s*"0"/);
  const files: string[] = [];
  const walk = (d: string) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(ts|astro)$/.test(e.name)) files.push(p); } };
  walk(path.join(root, 'src'));
  const users = files.filter((f) => !f.endsWith(path.join('data', 'sample-world.ts')) && /sample-world/.test(fs.readFileSync(f, 'utf8')));
  assert.ok(users.length > 0, 'the sample loader is somewhere');
  for (const f of users) {
    const src = fs.readFileSync(f, 'utf8');
    // Only a lazy import, and only right behind the two switches.
    assert.doesNotMatch(src, /^import[^\n]*sample-world/m, `${f} imports sample data statically`);
    for (const m of src.matchAll(/import\(['"]@\/data\/sample-world['"]\)/g)) {
      const before = src.slice(Math.max(0, m.index! - 400), m.index);
      assert.match(before, /SHOW_SAMPLE_DATA\s*(===\s*'1'|!==\s*'1')/, `${f}: sample data behind SHOW_SAMPLE_DATA`);
      assert.match(before, /SITE_ENV\s*(!==|===)\s*'production'/, `${f}: sample data never on production`);
    }
  }
});
