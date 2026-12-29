/**
 * Explore, third round (Bogo 2026-12-29: "I want the entire page to feel intentionally composed, curated and cohesive").
 *   g  Immersive    one lattice, edge to edge, two shapes of tile and no captions
 *   h  Contextual   what is being made, asked and needed today, and a column that follows what you look at
 *   i  Signature    the score: full-width rows of pictures, sound and words, in movements, that open where they stand
 *
 * What is shared, so that a page is one thing and not a set of parts:
 *   - a sound is drawn from its own measurement, edge to edge, and lights up from the left as it plays (`printHtml`)
 *   - words are set as large as their place allows (`fit`), and never put in a box
 *   - one way to look closer (`aboutHtml`), laid out by where it opens
 *   - spacing in steps of 8, three sizes of type a page, and one picture gap
 * The order things come in is explore-pieces.ts, unchanged. Placing: src/scripts/explore-3-pack.js.
 */
import { clock, connect, esc, face, follow, playBtn, playSound, playWork, seal, seat } from './explore-html.ts';
import { byMaker, close, craftOf, reason, weave, widest, type Cat, type Maker, type Piece, type Shot } from './explore-pieces.ts';
import { complements, type Me } from './explore.ts';
import { strokes } from './feed-html.ts';

export type Round3 = 'g' | 'h' | 'i';
export const ROUND3: Record<Round3, string> = { g: 'Immersive', h: 'Contextual', i: 'Signature' };
export interface Said { by: Maker; body: string }
export interface Want { need: string; role: string; paid: boolean; act: string }
export interface Piece3 extends Piece { says?: Said[]; /** How many answers there really are; `says` holds a few. */ replies?: number; want?: Want; /** The colour this picture lends the page. */ tone?: string }
/** `opus`: chosen by a person, the same for everyone. `you`: a rule about this reader, and `line` says which. */
export interface Edit { id: string; by: 'opus' | 'you'; title: string; line: string; ids: string[] }
export interface World3 { pieces: Piece3[]; people: Maker[]; edits: Edit[]; me: Me; t: number }

const DAY = 86_400_000, first = (n: string) => n.split(' ')[0]!;
const hash = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const asPerson = (b: Maker) => ({ ...b, pid: b.handle, region: '', why: '', mutual: b.through.length, hire: null, works: [], sound: null, live: null });
const track = (p: Piece) => playSound({ ...p.sound!, cover: p.sound!.cover || p.by.photo || '' });
const plays = (p: Piece) => (p.sound ? track(p) : p.release ? playWork({ id: p.id, href: p.href, title: p.title, artist: p.by.name, kind: '', year: '', cover: p.shots[0]!.src, music: true, saved: false }) : null);
const trackKey = (p: Piece) => (p.sound ? ` data-xtrack="${esc(p.sound.src)}"` : p.release ? ` data-xtrack="work:${esc(p.id)}"` : '');
const img = (s: Shot, eager = false) => `<img src="${esc(s.src)}" alt="${esc(s.alt)}" width="${s.w}" height="${s.h}"${eager ? '' : ' loading="lazy"'} decoding="async" />`;
const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
const connectIcon = (b: Maker) => (b.tie === 'none' && b.roleKey !== 'studio' ? `<button class="x3-add" type="button" data-xconnect="${esc(b.handle)}" data-name="${esc(b.name)}" data-icon aria-label="Connect with ${esc(b.name)}">${PLUS}</button>` : '');
const label = (p: Piece) => (p.title || p.shots[0]?.alt || p.body) + ', by ' + p.by.name;

// ---------- a sound, as a picture of itself ----------

type Print = 'bars' | 'ridge' | 'body' | 'ring';
const printOf = (p: Piece): Print => { const k = (p.sound as { kindKey?: string }).kindKey ?? ''; return ['beat', 'drums', 'oneshot', 'sample'].includes(k) ? 'bars' : k === 'remix' || k === 'melody' ? 'ring' : k === 'verse' || p.genres.includes('Ambient') || p.genres.includes('Folk') ? 'ridge' : 'body'; };
const at = (k: number[], f: number) => k[Math.max(0, Math.min(k.length - 1, Math.round(f * (k.length - 1))))] ?? 0;
/** Four ways to draw one measurement, chosen by what kind of sound it is. Every line is a value that was measured. */
function drawing(p: Piece): string {
  const k = p.sound!.peaks ?? [], n = (v: number) => v.toFixed(1); if (!k.length) return '<path d="M0 62H100V63H0Z"/>';
  const how = printOf(p);
  if (how === 'bars') { const m = 25; return `<path d="${Array.from({ length: m }, (_, i) => { const h = Math.max(1.5, at(k, i / (m - 1)) * 0.5); return `M${n(i * 4 + 0.6)} ${n(62.5 - h)}h2.8v${n(h * 2)}h-2.8z`; }).join('')}"/>`; }
  if (how === 'body') { const m = 50, up = Array.from({ length: m + 1 }, (_, i) => [(i * 100) / m, Math.max(0.8, ((at(k, (i - 0.6) / m) + at(k, i / m) * 2 + at(k, (i + 0.6) / m)) / 4) * 0.47)] as const); return `<path d="M${up.map(([x, h]) => n(x) + ' ' + n(62.5 - h)).join('L')}L${[...up].reverse().map(([x, h]) => n(x) + ' ' + n(62.5 + h)).join('L')}Z"/>`; }
  if (how === 'ring') { const m = 96; return `<path class="s" d="${Array.from({ length: m }, (_, i) => { const a = (i / m) * Math.PI * 2 - Math.PI / 2, r = 17, h = 3 + at(k, i / m) * 0.25; return `M${n(50 + Math.cos(a) * r)} ${n(62.5 + Math.sin(a) * r)}L${n(50 + Math.cos(a) * (r + h))} ${n(62.5 + Math.sin(a) * (r + h))}`; }).join('')}"/>`; }
  const rows = 13, m = 30; return Array.from({ length: rows }, (_, r) => { const y = 27 + r * 6.6; const line = `M-2 ${n(y)}${Array.from({ length: m + 1 }, (_, i) => { const f = i / m, w = Math.sin(Math.PI * f) ** 2, v = at(k, (r + f) / rows); return `L${n(f * 100)} ${n(y - v * w * 0.24)}`; }).join('')}L102 ${n(y)}`; return `<path class="o" d="${line}V${n(y + 9)}H-2Z"/><path class="l" d="${line}"/>`; }).join('');
}
/** Edge to edge, in ink or on paper. What has played is the same drawing the other way round, so the picture is also where you are. */
export const printHtml = (p: Piece) => { const how = printOf(p), s = `<svg viewBox="0 0 100 125" preserveAspectRatio="${how === 'ring' ? 'xMidYMid meet' : 'none'}" aria-hidden="true">${drawing(p)}</svg>`; return `<span class="x3-print" data-tone="${hash(p.id) % 3}">${s}<span class="x3-print__on">${s}</span></span>`; };

// ---------- words, as large as their place allows ----------

/** The size of type, in hundredths of the tile's own width, that fills an upright tile (4:5) and a wide one (8:5). */
export function fit(text: string): { up: number; wide: number } {
  const n = Math.max(6, text.length + (text.split('\n').length - 1) * 8), word = Math.max(...text.split(/\s+/).map((x) => x.length)), step = (area: number, w: number) => Math.round(Math.min(Math.sqrt(area / (n * 0.66)), w / (word * 0.57)) * 10) / 10;
  return { up: Math.min(24, step(7600, 84)), wide: Math.min(13, step(4000, 90)) };
}
const set = (text: string) => { const f = fit(text); return `<q style="--f:${f.up};--fw:${f.wide}">${esc(text).replace(/\n/g, '<br>')}</q>`; };

// ---------- the tile ----------

const ICON = { play: '<path d="M8.500 5.800v12.400L18.500 12z" fill="currentColor"/>', many: '<rect x="8" y="4" width="12" height="12" rx="2.500"/><path d="M5 8.500V17a2.500 2.500 0 0 0 2.500 2.500H16"/>', film: '<path d="M4 8.500h10v9H4zM14 12l6-3.500v9L14 14z"/>' };
const mark = (k: keyof typeof ICON) => `<svg class="x3-mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${ICON[k]}</svg>`;
/** One thing somebody made, filling its place. Whose it is comes with the pointer or with a press; a sound plays where it stands. */
export function tileHtml(p: Piece3, eager = false, more = ''): string {
  const s = p.shots[0], n = p.body.length, words = p.medium === 'words', wide = words ? n > 24 : p.sound ? true : !!s && s.w / s.h > 1.15 && s.w >= 700, big = words ? n > 60 : p.sound && !s ? true : !!s && s.w >= 800;
  const can = `${big ? ' data-big' : ''}${wide ? ' data-wide' : ''}${words && n > 118 ? ' data-long' : ''}`, tone = hash(p.id) % 3, song = plays(p);
  const inner = p.room ? `<span class="x3-said" data-tone="0">${set(p.title)}</span>` : words ? `<span class="x3-said" data-tone="${tone}">${set(p.body)}</span>` : s ? `<span class="x3-pic"${p.tone ? ` style="--c:${p.tone}"` : ''}>${img(s, eager)}</span>` : printHtml(p);
  const sleeve = !!s && !p.sound && p.medium !== 'photo' && p.medium !== 'film' && Math.abs(s.w / s.h - 1) < 0.12;
  const icon = p.room ? '<i class="x3-live">Live</i>' : p.sound || p.release ? mark('play') : p.shots.length > 1 ? mark('many') : p.medium === 'film' ? mark('film') : '';
  const hit = p.sound ? `<button class="x3-hit" type="button" data-xp="${esc(JSON.stringify(song))}" aria-label="Play ${esc(label(p))}">${inner}</button><button class="x3-name" type="button" data-open="${esc(p.id)}">${esc(p.title)}</button>` : `<button class="x3-hit" type="button" data-open="${esc(p.id)}" aria-label="${esc(label(p))}">${inner}</button>`;
  return `<li class="x3-t x3-t--${p.medium}${s ? ' has-pic' : ''}${sleeve ? ' is-sleeve' : ''}" data-piece="${esc(p.id)}"${trackKey(p)}${can}${more}>${hit}${sleeve ? `<span class="x3-under" aria-hidden="true">${esc(p.by.name)}</span>` : ''}${icon}<span class="x3-cap"><button type="button" data-open="${esc(p.id)}" tabindex="-1"><b>${esc(p.by.name)}</b><small>${esc(p.part ? p.part + ' this' : p.by.role)}</small></button>${connectIcon(p.by)}</span></li>`;
}
/** The first tile of an edit. On paper when a person at Opus chose it, in ink when it is a rule about the reader: the line says which. */
const editTile = (e: Edit) => { const f = fit(e.title); return `<li class="x3-t x3-t--edit" data-edit="${esc(e.id)}" data-by="${e.by}"><div class="x3-said"><small>${e.by === 'opus' ? 'Chosen by Opus' : 'For you'}</small><h2 style="--f:${Math.min(17, f.up)}">${esc(e.title)}</h2><p>${esc(e.line)}</p></div></li>`; };

// ---------- what belongs together ----------

/** The reader's own edits: a plain rule each, and only when enough answers to it. */
export function yours(w: World3): Edit[] {
  const voice = w.me.roles.some((r) => ['recording-artist', 'vocalist', 'singer-songwriter', 'rapper'].includes(r)), out: Edit[] = [], ids = (f: (p: Piece3) => boolean) => w.pieces.filter(f).map((p) => p.id);
  const need = ids((p) => !!p.sound && ((p.sound as { needKeys?: string[] }).needKeys ?? []).includes('vocals')); if (voice && need.length > 2) out.push({ id: 'voice', by: 'you', title: 'Missing a voice', line: 'Because you’re a recording artist.', ids: need });
  const near = ids((p) => p.by.city === w.me.city && p.medium !== 'room'); if (w.me.city && near.length > 4) out.push({ id: 'near', by: 'you', title: 'Around ' + w.me.city, line: 'People in your city.', ids: near });
  return out;
}
export interface Topic { label: string; q: string; n: number; pieces: Piece3[] }
/**
 * What is moving: a genre, a craft or a city in which at least three different people put something up in the last two weeks.
 * It is a count of real pieces and is said as one. With fewer, there is no such thing as moving, and nothing is shown.
 */
export function topics(l: Piece3[], t: number, days = 14): Topic[] {
  const m = new Map<string, Piece3[]>(); for (const p of l) if (t - p.at <= days * DAY && !p.want && p.medium !== 'room' && !p.release) for (const k of new Set([...p.genres, craftOf(p.by.roleKey), p.by.city])) if (k && k !== 'Music' && k !== 'Other') (m.get(k) ?? m.set(k, []).get(k)!).push(p);
  const towns = new Set(l.map((p) => p.by.city)); let two = 2; // a town counts more than a style, so towns may not fill the list
  return [...m].filter(([, x]) => new Set(x.map((p) => p.by.handle)).size > 2).map(([label, pieces]) => ({ label, q: label.toLowerCase(), n: pieces.length, pieces })).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).filter((x) => !towns.has(x.label) || two-- > 0);
}

// ---------- g: the lattice ----------

export const inKind = (p: Piece3, c: Cat) => c === 'all' || c === 'people' || (c === 'visual' ? ['photo', 'film', 'art', 'work', 'place'].includes(p.medium) : c === 'sound' ? p.medium === 'sound' : p.medium === 'words');
const nameTile = (b: Maker) => `<li class="x3-t x3-t--person" data-big><a class="x3-hit" href="${esc(b.href)}"><span class="x3-said" data-tone="${hash(b.handle) % 3}"><span>${set(b.name)}<small>${esc([b.role, b.city].filter(Boolean).join(', '))}</small></span></span></a><span class="x3-cap"><button type="button" tabindex="-1"><b>${esc(b.name)}</b><small>New here</small></button>${connectIcon(b)}</span></li>`;
/** Everything in its order, an edit now and then with its own pieces beside it, and people who have nothing up yet among them by name. */
export function latticeHtml(w: World3, cat: Cat = 'all', order = weave(w.pieces, w.me, w.t) as Piece3[]): string {
  const covers = new Set<string>(), once = (p: Piece3) => { const u = p.shots[0]?.src; if (!u || p.sound) return true; if (covers.has(u)) return false; covers.add(u); return true; }; // one cover, once, whoever else worked on it
  const l = order.filter((p) => inKind(p, cat)).filter(once), edits = cat === 'all' ? [yours(w)[0], w.edits[0], yours(w)[1], w.edits[1]].filter((e): e is Edit => !!e) : [], id = new Map(l.map((p) => [p.id, p])), used = new Set<string>(), out: string[] = [], { bare } = byMaker(order, w.people), names = cat === 'all' || cat === 'people' ? [...bare] : [];
  // A piece shows up once: in its edit when it has one coming, else in the run.
  const sets = edits.map((e) => { const s = e.ids.filter((i) => id.has(i) && !used.has(i)).slice(0, 10); s.forEach((i) => used.add(i)); return { e, s }; }).filter((x) => x.s.length > 2);
  sets.forEach(({ s }) => s.forEach((i) => used.add(i)));
  const run = l.filter((p) => !sets.some((x) => x.s.includes(p.id))); let i = 0, seen = 0;
  const step = Math.max(6, Math.min(13, Math.floor(run.length / (sets.length + 1))));
  const put = (n: number) => { for (const p of run.slice(i, i + n)) { out.push(tileHtml(p, seen < 14)); seen++; if (seen % 11 === 7 && names.length) out.push(nameTile(names.shift()!)); } i += n; };
  put(sets.length ? step : run.length);
  for (const { e, s } of sets) { out.push(editTile(e), ...s.map((x) => tileHtml(id.get(x)!, false, ` data-set="${esc(e.id)}"`))); put(step); }
  put(run.length); out.push(...names.map(nameTile));
  out.push(`<li class="x3-t x3-t--end" data-last><div class="x3-said"><p>That’s everything so far.</p><a class="btn-app btn-app--soft btn-app--sm" href="/p/new">Add yours</a></div></li>`);
  return `<ul class="x3-lat" data-lattice role="list">${out.join('')}</ul>`;
}
/** What going down from an opened piece leads to: theirs, then what is close to it, then everything else. */
export function after(p: Piece3, order: Piece3[]): Piece3[] { const near = close(p, order, 8) as Piece3[], own = order.filter((q) => q.by.handle === p.by.handle && q.id !== p.id && q.medium !== 'room').slice(0, 1), l = [p, ...own, ...near], has = new Set(l.map((x) => x.id)); return [...l, ...order.filter((q) => !has.has(q.id))]; }
export const pageHtml = (p: Piece3): string => { const b = p.by, s = p.shots; return `<section class="gv" data-piece="${esc(p.id)}"${trackKey(p)}><div class="gv__m${s.length > 1 ? ' x-row' : ''}">${s.length && !p.sound ? s.map((x) => `<span class="gv__p" style="--r:${(x.w / x.h).toFixed(3)};--most:${Math.max(widest(x), 420)}px">${img(x)}</span>`).join('') : p.sound ? `<button class="gv__s" type="button" data-xp="${esc(JSON.stringify(track(p)))}" aria-label="Play ${esc(label(p))}">${s[0] ? img(s[0]) : printHtml(p)}</button>` : `<div class="gv__w">${esc(p.room ? p.title : p.body).replace(/\n/g, '<br>')}</div>`}</div>
  <footer class="gv__f"><a class="gv__by" href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc([p.part ? p.part + ' this' : b.role, b.city].filter(Boolean).join(' · '))}</small></span></a>${p.medium !== 'words' && (p.title || p.body) ? `<p>${p.title ? `<b>${esc(p.title)}</b> ` : ''}${esc(p.body)}</p>` : p.says ? `<p>${esc(first(p.says[0]!.by.name))}: ${esc(p.says[0]!.body)}</p>` : '<p></p>'}<div class="gv__a">${actions(p)}</div></footer></section>`; };

/** What can be done with this one thing. The strongest first; never more than two. */
export function actions(p: Piece3): string {
  const b = p.by, need = ((p.sound as { needKeys?: string[] } | undefined)?.needKeys ?? [])[0];
  if (p.room) return seat(p.room, '');
  if (p.release || b.roleKey === 'studio') return `<a class="btn-app btn-app--soft" href="${esc(p.href)}">${p.release ? 'Credits' : 'See the studio'}</a>`;
  if (p.want) return `<button class="btn-app" type="button" data-do="offer" data-to="${esc(b.name)}">${esc(p.want.act)}</button>${follow(asPerson(b))}`;
  if (p.says) return `<button class="btn-app" type="button" data-do="reply" data-to="${esc(b.name)}">Answer</button>${follow(asPerson(b))}`;
  if (need) return `<button class="btn-app" type="button" data-do="offer" data-to="${esc(b.name)}">${need === 'vocals' ? 'Sing on this' : 'Work on this'}</button>${follow(asPerson(b))}`;
  return connect(asPerson(b)) + follow(asPerson(b));
}

// ---------- looking closer, wherever it opens ----------

const voices = (l: Said[], n = 9) => `<ul class="x3-voices" role="list">${l.slice(0, n).map((s) => `<li><a href="${esc(s.by.href)}">${esc(s.by.name)}</a> ${esc(s.body)}</li>`).join('')}</ul>`;
const strip = (l: Piece3[], n: number) => `<ul class="x3-strip" role="list" style="--n:${n}">${l.slice(0, n).map((p) => tileHtml(p)).join('')}</ul>`;
export function aboutHtml(p: Piece3, w: World3): string {
  const b = p.by, why = reason(b, w.me, w.t), whole = p.release || b.roleKey === 'studio', theirs = (w.pieces.filter((x) => x.by.handle === b.handle && x.id !== p.id && x.medium !== 'room') as Piece3[]), near = close(p, w.pieces, 8) as Piece3[], on = p.title && !p.sound ? w.pieces.filter((x) => x.title === p.title && x.by.handle !== b.handle && (x.part || x.medium === 'art')) : [];
  const facts = p.sound ? [p.sound.kind, p.sound.bpm && p.sound.bpm + ' BPM', p.sound.mkey, p.sound.genre, clock(p.sound.ms)].filter(Boolean).join(' · ') : '';
  const media = p.sound ? `<button class="o3-s${p.shots[0] ? ' has-pic' : ''}" type="button" data-xp="${esc(JSON.stringify(track(p)))}" aria-label="Play ${esc(label(p))}">${p.shots[0] ? img(p.shots[0], true) : printHtml(p)}</button>` : p.shots.length ? p.shots.map((s) => `<span class="o3-p" style="--r:${(s.w / s.h).toFixed(3)};--most:${widest(s)}px">${img(s, true)}</span>`).join('') : `<div class="o3-w">${esc(p.room ? p.title : p.body).replace(/\n/g, '<br>')}</div>`;
  return `<div class="o3" data-n="${p.shots.length}"><div class="o3-m"${trackKey(p)}>${media}</div><div class="o3-t"><a class="o3-by" href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc([p.part ? p.part + ' this' : b.role, whole ? '' : b.city].filter(Boolean).join(' · '))}</small></span></a>
    ${p.title ? `<h2>${esc(p.title)}</h2>` : ''}${p.body && p.medium !== 'words' ? `<p>${esc(p.body)}</p>` : ''}${facts ? `<small class="o3-f">${esc(facts)}</small>` : ''}<div class="o3-a">${actions(p)}</div>${why && !whole ? `<small class="o3-why">${esc(why)}</small>` : ''}
    ${on.length ? `<div class="o3-on"><h3>Also on this</h3><p>${on.map((x) => `<a href="${esc(x.by.href)}">${esc(x.by.name)}</a> ${esc((x.part || 'designed the cover').toLowerCase())}`).join('<br>')}</p></div>` : ''}${p.says?.length ? `<div class="o3-v"><h3>${p.replies === 1 ? '1 answer' : (p.replies ?? p.says.length) + ' answers'}</h3>${voices(p.says)}</div>` : ''}</div>
    <div class="o3-n">${theirs.length ? `<div><h3>More from ${esc(first(b.name))}</h3>${strip(theirs, 4)}</div>` : ''}${near.length ? `<div><h3>Close to this</h3>${strip(near, 4)}</div>` : ''}</div></div>`;
}

// ---------- h: what is going on, and what it has to do with you ----------

export type Tab = 'you' | 'today' | 'sounds' | 'wanted' | 'people';
export const TABS: [Tab, string][] = [['you', 'For you'], ['today', 'Everyone'], ['sounds', 'Sounds'], ['wanted', 'Wanted'], ['people', 'People']];
const ago = (at: number, t: number) => { const d = Math.floor((t - at) / DAY); return d < 1 ? 'today' : d === 1 ? 'yesterday' : d < 7 ? d + ' days ago' : d < 14 ? 'last week' : ''; };
const entry = (kind: string, ctx: string, head: string, rest = '', act = '') => `<article class="hx hx--${kind}"><p class="hx__c">${ctx}</p>${head}${rest}${act ? `<div class="hx__a">${act}</div>` : ''}</article>`;
const who = (b: Maker) => `<a href="${esc(b.href)}">${esc(b.name)}</a>`;
const talk = (p: Piece3, w: World3) => entry('talk', `${who(p.by)} asked ${esc(ago(p.at, w.t))}`, `<h2><button type="button" data-open="${esc(p.id)}">${esc(p.body)}</button></h2>`, voices(p.says!, 2), `<button class="hx__b" type="button" data-do="reply" data-to="${esc(p.by.name)}">Answer</button>${(p.replies ?? 0) > 2 ? `<button class="hx__b" type="button" data-open="${esc(p.id)}">Read all ${p.replies}</button>` : ''}`);
const wanted = (p: Piece3) => entry('want', `${who(p.by)} needs ${esc(p.want!.need.toLowerCase().replace(/^spoken/, 'spoken'))}${p.want!.paid ? ' · Paid' : ''}`, `<h2><button type="button" data-open="${esc(p.id)}">${esc(p.body)}</button></h2>`, '', `<button class="hx__b" type="button" data-do="offer" data-to="${esc(p.by.name)}">${esc(p.want!.act)}</button>`);
const topic = (x: Topic) => entry('topic', `${x.n} new in two weeks`, `<h2><a href="?q=${encodeURIComponent(x.q)}" data-xq="${esc(x.q)}">${esc(x.label)}</a></h2>`, strip(x.pieces.filter((p) => !(p.says && p.medium === 'words')), 4));
const line = (p: Piece3) => `<li class="hl" data-piece="${esc(p.id)}"${trackKey(p)}>${playBtn(track(p), 'hl__p')}<button type="button" data-open="${esc(p.id)}"><b>${esc(p.title)}</b><small>${esc(p.by.name)}</small></button><span class="x-wave" data-xseek role="slider" tabindex="0" aria-label="Position in ${esc(p.title)}" aria-valuemin="0" aria-valuemax="${Math.round(p.sound!.ms / 1000)}" aria-valuenow="0"><svg viewBox="0 0 224 100" preserveAspectRatio="none" aria-hidden="true"><path d="${strokes(p.sound!.peaks ?? [], 56)}"/></svg><span class="x-wave__on"><svg viewBox="0 0 224 100" preserveAspectRatio="none" aria-hidden="true"><path d="${strokes(p.sound!.peaks ?? [], 56)}"/></svg></span></span></li>`;
const lines = (l: Piece3[]) => `<ul class="hls" role="list">${l.map(line).join('')}</ul>`;
const edit = (e: Edit, id: Map<string, Piece3>) => { const l = e.ids.map((i) => id.get(i)!).filter((p) => p && !p.want && !(p.says && p.medium === 'words')), s = l.filter((p) => p.sound); return entry('edit', e.by === 'opus' ? 'Chosen by Opus' : esc(e.line), `<h2>${esc(e.title)}</h2>`, (e.by === 'opus' ? `<p class="hx__l">${esc(e.line)}</p>` : '') + (s.length === l.length ? lines(l.slice(0, 4)) : strip(l, 4))); };
const personRow = (b: Maker, w: World3, l: Piece3[]) => { const p = l.find((x) => x.by.handle === b.handle && x.shots[0] && !x.sound) ?? l.find((x) => x.by.handle === b.handle && x.sound); return `<li class="hp"><a href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc([b.role, reason(b, w.me, w.t)].filter(Boolean).join(' · '))}</small></span></a>${p ? `<ul role="list">${tileHtml(p)}</ul>` : ''}${connectIcon(b)}</li>`; };
/** The people a reader should meet: who they both know, what they do beside what the reader does, and who has just arrived. */
export const meet = (w: World3) => w.people.filter((b) => b.tie === 'none').map((b) => ({ b, s: Math.min(b.through.length, 3) * 1.5 + (w.me.roles.some((r) => complements(r, b.roleKey)) ? 2 : 0) + (b.city === w.me.city ? 1.5 : 0) + (w.t - b.at < 14 * DAY ? 1.2 : 0) + (b.photo ? 0.4 : 0) })).sort((a, b) => b.s - a.s || a.b.handle.localeCompare(b.b.handle)).map((x) => x.b);
const people = (l: Maker[], w: World3) => `<ul class="hps" role="list">${l.map((b) => personRow(b, w, w.pieces)).join('')}</ul>`;
/** One column of things that are going on. Each is said in a line, shown in a strip or a few voices, and can be answered. */
export function streamHtml(w: World3, tab: Tab = 'you'): string {
  const id = new Map(w.pieces.map((p) => [p.id, p])), order = weave(w.pieces, w.me, w.t) as Piece3[], talks = w.pieces.filter((p) => p.says && p.medium === 'words').sort((a, b) => b.at - a.at), asks = w.pieces.filter((p) => p.want), mine = yours(w), top = topics(w.pieces, w.t), out: string[] = [], add = (h: string | false | undefined) => { if (h) out.push(h); };
  const rest = (n: number) => entry('rest', 'Just put up', '', strip(order.filter((p) => !p.want && !p.says && p.medium !== 'room').slice(n, n + 8), 8));
  const fresh = w.people.filter((b) => w.t - b.at < 14 * DAY).sort((a, b) => b.at - a.at), newcomers = fresh.length > 2 && entry('people', 'New in the last two weeks', '<h2>Say hello</h2>', people(fresh.slice(0, 4), w));
  if (tab === 'you') { add(talks[0] && talk(talks[0], w)); add(mine[1] ? edit(mine[1], id) : top[0] && topic(top[0])); add(asks[0] && wanted(asks[0])); add(mine[0] && edit(mine[0], id)); add(w.edits[0] && edit(w.edits[0], id)); add(talks[1] && talk(talks[1], w)); add(newcomers); add(mine[1] && top[0] && top[0].label !== w.me.city && topic(top[0])); add(asks[1] && wanted(asks[1])); add(top[1] && topic(top[1])); add(talks[2] && talk(talks[2], w)); add(w.edits[1] && edit(w.edits[1], id)); add(rest(0)); }
  else if (tab === 'today') { add(w.edits[0] && edit(w.edits[0], id)); add(talks[0] && talk(talks[0], w)); top.slice(0, 2).forEach((x) => add(topic(x))); add(talks[1] && talk(talks[1], w)); add(w.edits[1] && edit(w.edits[1], id)); top.slice(2, 6).forEach((x) => add(topic(x))); add(rest(8)); }
  else if (tab === 'sounds') { const s = order.filter((p) => p.sound); add(mine[0]?.id === 'voice' && edit(mine[0], id)); add(entry('edit', 'Newest first', '<h2>Everything you can hear</h2>', lines([...s].sort((a, b) => b.at - a.at)))); }
  else if (tab === 'wanted') { asks.forEach((p) => add(wanted(p))); const s = order.filter((p) => p.sound?.needs.length); if (s.length) add(entry('edit', 'Unfinished, on purpose', '<h2>Sounds that need somebody</h2>', lines(s))); }
  else { add(newcomers); add(entry('people', 'Who you both know, and what they do', '<h2>People to know</h2>', people(meet(w), w))); }
  return out.join('');
}
/** The column at rest. Pressing or playing something puts that in its place (`aboutHtml`), and it goes back when it is closed. */
export const asideHtml = (w: World3) => { const top = topics(w.pieces, w.t).slice(0, 5); const asks = w.pieces.filter((p) => p.want).slice(0, 2); return `<div class="ha">${top.length > 1 ? `<section><h2>Moving</h2><ul class="ha-t" role="list">${top.map((x) => `<li><a href="?q=${encodeURIComponent(x.q)}" data-xq="${esc(x.q)}"><b>${esc(x.label)}</b><small>${x.n} new</small></a></li>`).join('')}</ul></section>` : ''}<section><h2>People to know</h2><ul class="hps" role="list">${meet(w).slice(0, 5).map((b) => `<li class="hp"><a href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc(reason(b, w.me, w.t) || b.role)}</small></span></a>${connectIcon(b)}</li>`).join('')}</ul></section>${asks.length ? `<section><h2>Somebody needs you</h2><ul class="ha-w" role="list">${asks.map((p) => `<li><button type="button" data-open="${esc(p.id)}"><b>${esc(p.want!.need)}</b><small>${esc(p.by.name)}${p.want!.paid ? ' · Paid' : ''}</small></button></li>`).join('')}</ul></section>` : ''}</div>`; };

// ---------- i: the score ----------

const cap = (p: Piece3) => `<figcaption>${p.title && p.title !== p.by.name ? `<b>${esc(p.title)}</b> ` : ''}<a href="${esc(p.by.href)}">${esc(p.by.name)}</a></figcaption>`;
/** Pictures side by side, whole, all of one height, from one edge of the page to the other. Nothing is cropped to make it fit. */
const pics = (l: Piece3[], size: 'l' | 's', eager = false) => (l.length ? `<div class="ir ir--pics" data-jrow="${size}">${l.map((p) => `<figure data-piece="${esc(p.id)}" data-r="${(p.shots[0]!.w / p.shots[0]!.h).toFixed(4)}" data-h="${p.shots[0]!.h}"${p.tone ? ` data-tone="${p.tone}"` : ''}${trackKey(p)}><button type="button" data-open="${esc(p.id)}" aria-label="${esc(label(p))}">${img(p.shots[0]!, eager)}</button>${p.sound || p.release ? playBtn(plays(p)!, 'x-play--on') : ''}${cap(p)}</figure>`).join('')}</div>` : '');
/** A sound across the whole page. Press anywhere in it. */
const band = (p: Piece3) => { const d = strokes(p.sound!.peaks ?? [], 150), s = (n: number, cls: string) => `<svg class="${cls}" viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${n === 150 ? d : strokes(p.sound!.peaks ?? [], n)}"/></svg>`, both = s(150, 'w') + s(64, 'n'), need = ((p.sound as { needKeys?: string[] }).needKeys ?? [])[0]; return `<div class="ir ir--sound" data-piece="${esc(p.id)}"${trackKey(p)}>${playBtn(track(p), 'ib-play')}<div class="ib-t"><button type="button" data-open="${esc(p.id)}">${esc(p.title)}</button><a href="${esc(p.by.href)}">${esc(p.by.name)}</a></div><span class="x-wave" data-xseek role="slider" tabindex="0" aria-label="Position in ${esc(p.title)}" aria-valuemin="0" aria-valuemax="${Math.round(p.sound!.ms / 1000)}" aria-valuenow="0">${both}<span class="x-wave__on">${both}</span></span>${need ? `<button class="ib-do" type="button" data-do="offer" data-to="${esc(p.by.name)}">${need === 'vocals' ? 'Sing on this' : 'Work on this'}</button>` : `<span class="ib-do">${clock(p.sound!.ms)}</span>`}</div>`; };
/** Something somebody said, at the size of the page, signed in the same breath. */
const line2 = (p: Piece3) => `<div class="ir ir--say" data-piece="${esc(p.id)}" data-len="${p.body.length <= 60 ? 'l' : p.body.length <= 120 ? 'm' : 's'}"><button type="button" data-open="${esc(p.id)}">${esc(p.body).replace(/\n/g, ' ')}</button> <a href="${esc(p.by.href)}">${esc(p.by.name)}</a></div>`;
const round = (p: Piece3) => `<div class="ir ir--talk" data-piece="${esc(p.id)}"><div class="ir--say" data-len="${p.body.length <= 60 ? 'l' : 'm'}"><button type="button" data-open="${esc(p.id)}">${esc(p.body)}</button> <a href="${esc(p.by.href)}">${esc(p.by.name)}</a></div><ul role="list">${p.says!.slice(0, 4).map((s) => `<li><p>${esc(s.body)}</p><a href="${esc(s.by.href)}">${esc(s.by.name)}</a></li>`).join('')}</ul><div class="ir__a"><button class="btn-app btn-app--soft" type="button" data-do="reply" data-to="${esc(p.by.name)}">Answer</button>${(p.replies ?? 0) > 4 ? `<button class="btn-app btn-app--quiet" type="button" data-open="${esc(p.id)}">Read all ${p.replies}</button>` : ''}</div></div>`;
const VERB: Record<string, string> = { photographer: 'photographs people', 'concert-photographer': 'shoots the front row', producer: 'makes beats', songwriter: 'writes songs', 'mixing-engineer': 'mixes', 'mastering-engineer': 'masters', vocalist: 'sings', 'album-cover-designer': 'designs covers', filmmaker: 'makes films', drummer: 'drums', stylist: 'styles', 'creative-director': 'directs', 'recording-artist': 'records', 'film-composer': 'scores films', 'singer-songwriter': 'writes and sings', curator: 'plays records', 'makeup-artist': 'does make-up', dj: 'DJs', lyricist: 'writes lyrics', guitarist: 'plays guitar', choreographer: 'choreographs', painter: 'paints', 'type-designer': 'draws letters', illustrator: 'illustrates', 'textile-designer': 'prints cloth', 'lighting-designer': 'lights stages', poet: 'writes poems', 'storyboard-artist': 'draws films', muralist: 'paints walls', 'music-video-director': 'directs videos' };
/** People as one paragraph: a name, and what they do. It needs no picture of anybody, and it reads the same with nine people or ninety. */
const roll = (l: Maker[]) => `<p class="ir ir--roll">${l.map((b) => `<a href="${esc(b.href)}">${b.photo ? face(b.photo) : ''}<b>${esc(b.name)}</b> ${esc(VERB[b.roleKey] ?? b.role.toLowerCase())}</a>`).join('<i>, </i>')}.</p>`;

export interface Movement { by: 'all' | 'opus' | 'you'; title: string; line: string; html: string }
/**
 * The page, in movements. Each is one idea held by different kinds of work, and each is a rule about what it needs, so a
 * small Opus has fewer of them and never an empty one. Opus's own and the reader's take turns.
 */
export function scoreHtml(w: World3): string {
  const order = weave(w.pieces, w.me, w.t) as Piece3[], id = new Map(w.pieces.map((p) => [p.id, p])), used = new Set<string>(), told = new Set<string>(), out: Movement[] = [];
  const held = new Set([...w.edits, ...yours(w).slice(0, 1)].flatMap((e) => e.ids)); // kept for the movement they belong to
  const seen = (p: Piece3) => !!p.shots[0] && !p.room, tall = (p: Piece3) => seen(p) && p.shots[0]!.h >= 640, said = (p: Piece3) => p.medium === 'words' && !p.says && !p.want, heard = (p: Piece3) => !!p.sound;
  const take = (from: Piece3[], f: (p: Piece3) => boolean, n: number, min = 1): Piece3[] => { const l: Piece3[] = []; for (const p of from) if (l.length < n && !used.has(p.id) && f(p) && !l.some((x) => x.by.handle === p.by.handle || (p.title && x.title === p.title)) && !(p.title && told.has(p.title))) l.push(p); if (l.length < min) return []; l.forEach((p) => { used.add(p.id); if (p.title) told.add(p.title); }); return l; };
  const free = order.filter((p) => !held.has(p.id)), push = (by: Movement['by'], title: string, line: string, rows: string[]) => { const html = rows.filter(Boolean).join(''); if (html) out.push({ by, title, line, html }); };
  const fromEdit = (e: Edit | undefined) => { if (!e) return; const l = e.ids.map((i) => id.get(i)!).filter((p) => p && !used.has(p.id)); if (l.length < 3) return; push(e.by, e.title, e.line, e.id === 'voice' ? take(l, heard, 4).map(band) : [take(l, said, 1).map(line2).join(''), pics(take(l, tall, 3), 'l'), take(l, heard, 1).map(band).join(''), pics(take(l, seen, 5, 3), 's'), take(l, heard, 1).map(band).join('')]); };
  const talks = w.pieces.filter((p) => p.says && p.medium === 'words').sort((a, b) => b.at - a.at), mine = yours(w);
  push('all', 'Today', '', [pics(take(free, tall, 4), 'l', true), take(free, heard, 1).map(band).join(''), take(free, said, 1).map(line2).join(''), pics(take(free, seen, 5, 4), 's', true)]);
  fromEdit(mine[0]); fromEdit(w.edits[0]);
  if (talks[0]) { used.add(talks[0].id); push('all', '', '', [round(talks[0])]); }
  const known = meet(w).slice(0, 14); if (known.length > 3) push('you', 'People to know', 'From who you know, what you do and who has just arrived.', [roll(known)]);
  fromEdit(w.edits[1]); fromEdit(mine[1]);
  const asks = w.pieces.filter((p) => p.want); if (asks.length) { asks.forEach((p) => used.add(p.id)); push('all', 'Somebody needs you', '', [`<ul class="ir ir--asks" role="list">${asks.map((p) => `<li data-piece="${esc(p.id)}"><button type="button" data-open="${esc(p.id)}">${esc(p.body)}</button><a href="${esc(p.by.href)}">${esc(p.by.name)}${p.want!.paid ? ' · Paid' : ''}</a><button class="btn-app btn-app--soft btn-app--sm" type="button" data-do="offer" data-to="${esc(p.by.name)}">${esc(p.want!.act)}</button></li>`).join('')}</ul>`]); }
  if (talks[1]) { used.add(talks[1].id); push('all', '', '', [round(talks[1])]); }
  const live = w.pieces.find((p) => p.room); if (live) used.add(live.id);
  // Everything else, in the same three kinds of row, for as long as there is something.
  const rest: string[] = []; for (let i = 0; i < 60 && order.some((p) => !used.has(p.id) && !told.has(p.title)); i++) { const a = [pics(take(order, i % 2 ? seen : tall, i % 2 ? 5 : 3, i % 2 ? 4 : 2), i % 2 ? 's' : 'l'), take(order, heard, 1).map(band).join(''), take(order, (p) => p.medium === 'words', 1).map(line2).join('')]; if (!a.some(Boolean)) { const l = take(order, seen, 6); if (!l.length) break; a.push(pics(l, 's')); } rest.push(...a); }
  push('all', 'Everything else', '', rest);
  return `<div class="is">${out.map((m, i) => `<section class="im" data-by="${m.by}">${m.title ? `<header class="im__h"><h2>${esc(m.title)}</h2>${m.by === 'all' && !m.line ? (i ? '' : liveHtml(w)) : `<p>${m.by === 'opus' ? '<b>Chosen by Opus</b> ' : m.by === 'you' ? '<b>For you</b> ' : ''}${esc(m.line)}</p>`}</header>` : ''}${m.html}</section>`).join('')}<footer class="is__end"><p>That’s everything so far.</p><a class="btn-app btn-app--soft" href="/p/new">Add yours</a></footer></div>`;
}
/** What is on: people in a room, said in one line beside the first heading. Nothing when nobody is. */
export const liveHtml = (w: World3) => { const p = w.pieces.find((x) => x.room); return p ? `<a class="x3-room" href="${esc(p.href)}"><i></i>${esc(p.title)}</a>` : ''; };

export const barHtml = (l: [string, string][]) => `<div class="x3-bar" data-x3bar role="group" aria-label="Show">${l.map(([k, t], i) => `<button type="button" data-k="${k}" aria-pressed="${!i}">${esc(t)}</button>`).join('')}</div>`;
