/**
 * What the second round of Explore draws (docs/explore.md). Rules: explore-pieces.ts. Styles: explore-surface.css.
 * Behaviour: src/scripts/explore-surface.ts. Searching and results are the first round's, unchanged.
 *   d  Discovery   one continuous surface of everything people make
 *   e  Network     the people, each beside their own work
 *   f  Editorial   spreads composed from whatever is good right now, and the surface after them
 *
 * There are no cards. A picture is its own edge, words stand on the page, and a sound with no cover is drawn as its own
 * measured waveform. A profile picture is only ever a face: it is never enlarged to fill a layout.
 */
import { clock, connect, esc, face, facePile, follow, playBtn, playSound, playWork, seal, seat, XI } from './explore-html.ts';
import { byMaker, cinematic, close, craftOf, leading, reason, widest, type Cat, type Maker, type Piece, type Shot } from './explore-pieces.ts';
import { manyOf, type Me } from './explore.ts';
import { strokes } from './feed-html.ts';

export type Round2 = 'd' | 'e' | 'f';
export const ROUND2: Record<Round2, string> = { d: 'Discovery', e: 'Network', f: 'Editorial' };
export interface Ctx { me: Me; t: number }

const LIVE = '<i class="xs-dot" aria-hidden="true"></i>';
const picture = (s: Shot, o: { flex?: boolean; eager?: boolean; cls?: string } = {}) => `<span class="xs-p${o.cls ? ' ' + o.cls : ''}"${o.flex ? ' data-flex' : ''} style="--r:${(s.w / s.h).toFixed(4)};--most:${widest(s)}px"><img src="${esc(s.src)}" alt="${esc(s.alt)}" width="${s.w}" height="${s.h}"${o.eager ? '' : ' loading="lazy"'} decoding="async" /></span>`;
/** Whose it is. Under every piece, always the way to the person. `did` replaces the role where they did one thing on somebody else's record. */
const by = (b: Maker, did = '') => `<a class="xs-by" href="${esc(b.href)}">${b.roleKey === 'studio' ? `<span class="x-face xs-by__pin" aria-hidden="true">${XI.pin}</span>` : face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc(did || b.role)}</small></span></a>`;
/** What the shell's player shows: the cover, else the face of whoever made it. */
const track = (p: Piece) => playSound({ ...p.sound!, cover: p.sound!.cover || p.by.photo || '' });
/** The measured waveform at any size. It is the picture of a sound that has none, and it is where you are in it. */
const wave = (p: Piece, n: number, cls = '') => { const s = p.sound!, d = s.peaks?.length ? strokes(s.peaks, n) : '', bars = d ? `<svg viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}"/></svg>` : '<i class="x-wave__flat"></i>';
  return `<span class="x-wave ${cls}" data-xseek role="slider" tabindex="0" aria-label="Position in ${esc(s.title)}" aria-valuemin="0" aria-valuemax="${Math.round(s.ms / 1000)}" aria-valuenow="0">${bars}<span class="x-wave__on">${bars}</span></span>`; };
const facts = (p: Piece) => { const s = p.sound!; return [s.kind, s.bpm && s.bpm + ' BPM', s.mkey].filter(Boolean).join(' · '); };
/** Words are set by how many there are; they are never cut on the piece itself, only on the surface. */
const step = (t: string) => (t.length <= 34 ? 'xl' : t.length <= 90 ? 'l' : t.length <= 160 ? 'm' : 's');
const said = (t: string) => `<q data-step="${step(t)}">${esc(t).replace(/\n/g, '<br>')}</q>`;
const open = (p: Piece, inner: string, label = '') => `<button class="xs-open" type="button" data-open="${esc(p.id)}" aria-label="${esc(label || p.title || p.shots[0]?.alt || p.body)}, by ${esc(p.by.name)}">${inner}</button>`;

/** One piece on the surface. */
export function pieceHtml(p: Piece, eager = false): string {
  const s = p.shots[0], wide = s && p.medium !== 'art' && p.medium !== 'work' && s.w / s.h > 1.4 && cinematic(s) ? ` data-wide="${widest(s)}"` : '';
  const attrs = `class="xs-t xs-t--${p.medium}" data-piece="${esc(p.id)}"`;
  if (p.medium === 'room' && p.room) return `<li ${attrs}><a class="xs-room" href="${esc(p.room.href)}">${facePile(p.room)}<b>${esc(p.title)}</b><small>${LIVE}Live, ${p.room.left} places left</small></a>${seat(p.room, 'btn-app--sm btn-app--soft')}</li>`;
  if (p.medium === 'sound') { const cover = p.shots[0]; return `<li ${attrs} data-xtrack="${esc(p.sound!.src)}">
    <div class="xs-snd${cover ? ' has-cover' : ''}"${cover ? '' : ' data-flex'}>${cover ? open(p, picture(cover, { eager })) : ''}<div class="xs-snd__w">${wave(p, cover ? 44 : 40)}</div>${playBtn(track(p), 'xs-play')}<span class="xs-snd__ms" data-xtime>${clock(p.sound!.ms)}</span></div>
    ${open(p, `<b>${esc(p.title)}</b><small>${esc(facts(p))}</small>`, p.title)}${by(p.by)}</li>`; }
  if (p.medium === 'words') return `<li ${attrs}>${open(p, said(p.body), 'Read this')}${by(p.by)}</li>`;
  const more = p.shots.length > 1 ? `<i class="xs-n" aria-label="${p.shots.length} pictures">${p.shots.length}</i>` : p.medium === 'film' ? '<i class="xs-n">Film</i>' : '';
  const name = p.medium === 'photo' || p.title === p.by.name ? '' : `<b>${esc(p.title)}</b>`;
  return `<li ${attrs}${wide}${p.release ? ` data-xtrack="work:${esc(p.id)}"` : ''}>${open(p, picture(s!, { flex: p.medium === 'photo' || p.medium === 'film' || p.medium === 'place', eager }) + more + name)}${p.release ? playBtn(playWork({ id: p.id, href: p.href, title: p.title, artist: p.by.name, kind: '', year: '', cover: s!.src, music: true, saved: false }), 'x-play--on xs-rel') : ''}${by(p.by, p.part ? p.part + ' this' : p.release ? 'Out now' : p.medium === 'art' ? 'Designed this' : '')}</li>`;
}

/** Faces with a true reason under each. Where somebody has nothing up yet, this is how they are met. */
export const facesHtml = (l: Maker[], c: Ctx, label: string) => `<section class="xs-faces" aria-label="${esc(label)}"><h2>${esc(label)}</h2><ul class="x-row" role="list">${l.map((b) => `<li><a href="${esc(b.href)}">${face(b.photo)}<b>${esc(b.name)}</b><small>${esc(b.role)}</small></a></li>`).join('')}</ul></section>`;
/** The crafts somebody here works in, as a line of words. */
const crafts = (people: Maker[]) => { const n = new Map<string, number>(); for (const p of people) n.set(p.role, (n.get(p.role) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r); };

export const PER = 13;
/** One measure of the surface: about a dozen pieces that end on one line. `turn` alternates where the wide one stands. */
export const measureHtml = (l: Piece[], turn: number, eager = false) => `<ul class="xs-m" data-measure data-turn="${turn}" role="list">${l.map((p, i) => pieceHtml(p, eager && i < 8)).join('')}</ul>`;
export const bandHtml = (turn: number, people: Maker[], bare: Maker[], c: Ctx): string => {
  if (turn === 0) { const l = [...bare, ...people.filter((p) => p.through.length > 1 && !bare.includes(p))].sort((a, b) => Number(!a.photo) - Number(!b.photo)).slice(0, 9); return l.length > 2 ? facesHtml(l, c, l.every((p) => bare.includes(p)) ? 'New faces' : 'People to know') : ''; }
  if (turn === 1) { const w = crafts(people); return w.length > 5 ? `<nav class="xs-crafts" aria-label="Crafts">${w.slice(0, 14).map(manyOf).map((r) => `<a href="?q=${encodeURIComponent(r)}" data-xq="${esc(r)}">${esc(r)}</a>`).join(' ')}</nav>` : ''; }
  return '';
};
export const endHtml = (all: boolean) => `<div class="xs-end"><p>${all ? 'That’s everything people have put up so far.' : 'That’s all of it for now.'}</p><a class="btn-app btn-app--soft" href="/sounds/new">Add something of yours</a></div>`;

// ---------- e: the network ----------

const mini = (p: Piece) => {
  if (p.medium === 'sound') return `<li class="xn-w xn-w--sound" data-piece="${esc(p.id)}" data-xtrack="${esc(p.sound!.src)}"><div>${playBtn(track(p), 'xs-play')}${wave(p, 34)}</div>${open(p, `<b>${esc(p.title)}</b><small>${esc(p.sound!.kind)}</small>`, p.title)}</li>`;
  if (p.medium === 'words') return `<li class="xn-w xn-w--words" data-piece="${esc(p.id)}">${open(p, `<q>${esc(p.body)}</q>`, 'Read this')}</li>`;
  return p.shots.slice(0, 3).map((s, i) => `<li class="xn-w xn-w--pic"${i ? '' : ` data-piece="${esc(p.id)}"`}>${open(p, picture(s), s.alt)}</li>`).join('');
};
export const personHtml = (x: { by: Maker; pieces: Piece[] }, c: Ctx) => { const b = x.by, why = reason(b, c.me, c.t); const n = x.pieces.length === 1 && (!x.pieces[0]!.shots[0] || x.pieces[0]!.shots[0]!.w <= x.pieces[0]!.shots[0]!.h) && x.pieces[0]!.shots.length < 2; return `<li class="xn-p${n ? ' xn-p--one' : ''}" data-role="${esc(craftOf(b.roleKey))}"><div class="xn-who"><a href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc([b.role, b.city].filter(Boolean).join(' · '))}</small></span></a>${why ? `<p>${esc(why)}</p>` : ''}<div class="xn-acts">${connect(asPerson(b), 'btn-app--sm')}${follow(asPerson(b), 'btn-app--sm')}</div></div><ul class="xn-ws x-row" role="list" aria-label="By ${esc(b.name)}">${x.pieces.map(mini).join('')}</ul></li>`; };
const roleBtns = (roles: string[]) => `<button type="button" class="xs-cat" data-role="" aria-pressed="true">Everyone</button>${roles.map((r) => `<button type="button" class="xs-cat" data-role="${esc(r)}" aria-pressed="false">${esc(r)}</button>`).join('')}`;
/** The disciplines of the people who are shown, most people first. */
export const craftsOf = (order: Piece[], people: Maker[]) => { const n = new Map<string, number>(); for (const { by } of byMaker(order, people).shown) n.set(craftOf(by.roleKey), (n.get(craftOf(by.roleKey)) ?? 0) + 1); return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([r]) => r); };
const asPerson = (b: Maker) => ({ ...b, pid: b.handle, region: '', why: '', mutual: b.through.length, hire: null, works: [], sound: null, live: null });
/**
 * The people, each with their own work beside them, in the order their work was woven. Who knows them is said in words
 * under the name. People with nothing up yet stand together, between the others, instead of in a list of their own at the end.
 */
export function networkHtml(order: Piece[], people: Maker[], c: Ctx, bar = true): string {
  const { shown, bare } = byMaker(order, people), rows = shown.map((x) => personHtml(x, c)), roles = craftsOf(order, people);
  if (bare.length) rows.splice(Math.min(3, rows.length), 0, `<li class="xn-new">${facesHtml(bare, c, 'New faces')}</li>`);
  return `${bar && roles.length > 3 ? `<div class="xn-bar x-row" role="group" aria-label="Craft">${roleBtns(roles)}</div>` : ''}<ul class="xn" role="list">${rows.join('')}</ul>`;
}

// ---------- f: the edition ----------

const listen = (l: Piece[]) => `<ul class="xe-listen" role="list">${l.map((p) => `<li data-piece="${esc(p.id)}" data-xtrack="${esc(p.sound!.src)}">${playBtn(track(p), 'xs-play')}<div>${open(p, `<b>${esc(p.title)}</b><small>${esc(p.by.name)}</small>`, p.title)}${wave(p, 60)}</div></li>`).join('')}</ul>`;
const quote = (p: Piece) => `<div class="xe-q" data-piece="${esc(p.id)}">${open(p, said(p.body), 'Read this')}${by(p.by)}</div>`;
/** The words of a story are its maker's: their title, their caption, their name. Opus writes none of it. */
const story = (p: Piece, cls = '') => `<div class="xe-s ${cls}" data-piece="${esc(p.id)}">${p.title ? `<h2>${esc(p.title)}</h2>` : ''}${p.body ? `<p>${esc(p.body)}</p>` : ''}${by(p.by, p.part ? p.part + ' this' : '')}</div>`;
export interface Edition { html: string; used: Set<string> }
/**
 * The edition: each spread is a rule about what it needs, and is left out when Opus doesn't have it. The first one is
 * never a single thing: a picture, something to hear and something somebody said stand together in it.
 */
export function editionHtml(order: Piece[], people: Maker[], c: Ctx): Edition {
  const used = new Set<string>(), who = new Set<string>(), out: string[] = [];
  const take = (f: (p: Piece) => boolean, n = 1): Piece[] => { const l: Piece[] = []; for (const fresh of [true, false]) for (const p of order) if (l.length < n && !used.has(p.id) && f(p) && (!fresh || !who.has(p.by.handle)) && !l.includes(p) && !l.some((x) => fresh && x.by.handle === p.by.handle)) l.push(p); l.forEach((p) => { used.add(p.id); who.add(p.by.handle); }); return l; };
  const one = (f: (p: Piece) => boolean) => take(f)[0], look = (p: Piece) => ['photo', 'film', 'art'].includes(p.medium);
  const lead = one((p) => p.medium === 'photo' && p.shots.length > 1 && leading(p.shots[0]!)) ?? one((p) => look(p) && leading(p.shots[0]!)) ?? one(look), talk = one((p) => p.medium === 'words' && p.body.length > 24), hear = take((p) => p.medium === 'sound', 4), also = one((p) => p.medium === 'words'), side = one((p) => look(p) && p !== lead);
  if (lead || talk || hear.length) out.push(`<section class="xe xe--open${lead ? '' : ' no-lead'}">${lead ? `<div class="xe-lead${lead.medium === 'photo' ? '' : ' xe-lead--whole'}">${open(lead, picture(lead.shots[0]!, { eager: true }))}${story(lead)}</div>` : ''}<div class="xe-a">${talk ? quote(talk) : ''}${side ? `<div class="xe-side">${open(side, picture(side.shots[0]!, { eager: true }))}${by(side.by, side.medium === 'art' ? 'Designed this' : '')}</div>` : ''}</div>${hear.length ? `<div class="xe-b">${listen(hear)}${also ? quote(also) : ''}</div>` : ''}</section>`);
  const film = one((p) => look(p) && cinematic(p.shots[0]!));
  if (film) out.push(`<section class="xe xe--film">${open(film, picture(film.shots[0]!))}${story(film)}</section>`);
  const { bare } = byMaker(order, people); if (bare.length > 2) out.push(facesHtml(bare, c, 'New faces'));
  // One record, and everyone Opus knows was on it.
  const rec = order.find((p) => p.part && order.some((q) => q !== p && q.title === p.title)), on = rec ? order.filter((p) => p.title === rec.title) : [];
  if (rec) { on.forEach((p) => used.add(p.id)); out.push(`<section class="xe xe--record">${open(rec, picture(rec.shots[0]!))}<div class="xe-s"><h2>${esc(rec.title)}</h2><p>${esc(rec.body)}</p><ul role="list">${on.map((p) => `<li>${by(p.by, p.part ?? (p.medium === 'art' ? 'Cover' : ''))}</li>`).join('')}</ul></div></section>`); }
  const set = one((p) => p.shots.length > 2);
  if (set) out.push(`<section class="xe xe--set">${story(set)}<div>${set.shots.slice(0, 3).map((s) => open(set, picture(s), s.alt)).join('')}</div></section>`);
  const lines = take((p) => p.medium === 'words', 3);
  if (lines.length > 1) out.push(`<section class="xe xe--words">${lines.map(quote).join('')}</section>`);
  return { html: `<div class="xe-all">${out.join('')}</div>`, used };
}

// ---------- one piece, opened ----------

const small = (p: Piece) => `<li class="xv-m xv-m--${p.medium}">${open(p, p.shots[0] ? picture(p.shots[0]) : p.sound ? `<span class="xv-m__w"><svg viewBox="0 0 112 100" preserveAspectRatio="none" aria-hidden="true"><path d="${strokes(p.sound.peaks ?? [], 28)}"/></svg></span>` : `<q>${esc(p.body)}</q>`)}<small>${esc(p.by.name)}</small></li>`;
/** The piece at the size it deserves, the person beside it, the rest of what they made, and then other people close to it. */
export function openHtml(p: Piece, all: Piece[], c: Ctx): string {
  const b = p.by, theirs = all.filter((x) => x.by.handle === b.handle && x.id !== p.id && x.medium !== 'room').slice(0, 6), near = close(p, all), on = p.title && p.medium !== 'sound' ? all.filter((x) => x.title === p.title && x.by.handle !== b.handle && (x.part || x.medium === 'art')) : [], why = reason(b, c.me, c.t), whole = b.roleKey === 'studio' || p.release;
  const main = p.sound ? `<div class="xv-snd" data-xtrack="${esc(p.sound.src)}">${p.shots[0] ? picture(p.shots[0]) : ''}${wave(p, 90)}<div>${playBtn(track(p), 'xs-play')}<span data-xtime>${clock(p.sound.ms)}</span></div></div>` : p.shots.length ? `<div class="xv-shots${p.shots.length > 1 ? ' x-row' : ''}">${p.shots.map((s) => picture(s, { eager: true })).join('')}</div>` : `<div class="xv-words">${said(p.body)}</div>`;
  return `<div class="xv"><div class="xv-main" data-hero>${main}</div><div class="xv-side">
    <a class="xv-by" href="${esc(b.href)}">${face(b.photo)}<span><b>${esc(b.name)}${seal(b.verified)}</b><small>${esc([p.part ? p.part + ' this' : '', b.role, b.city].filter(Boolean).join(' · '))}</small></span></a>
    ${why && !whole ? `<p class="xv-why">${esc(why)}</p>` : ''}${p.title || (p.body && p.medium !== 'words') ? `<div class="xv-t">${p.title ? `<h2 id="xv-t">${esc(p.title)}</h2>` : ''}${p.sound ? `<small>${esc([facts(p), p.sound.genre].filter(Boolean).join(' · '))}</small>` : ''}${p.body && p.medium !== 'words' ? `<p>${esc(p.body)}</p>` : ''}</div>` : ''}
    <div class="xv-acts">${whole ? `<a class="btn-app" href="${esc(p.href)}">${p.release ? 'See the credits' : 'See the studio'}</a>` : connect(asPerson(b)) + follow(asPerson(b))}</div>
    ${on.length ? `<section><h3>Also on this</h3><div class="xv-on">${on.map((x) => by(x.by, (x.part || 'Designed') + ' this')).join('')}</div></section>` : ''}${theirs.length ? `<section><h3>More from ${esc(b.name.split(' ')[0]!)}</h3><ul class="xv-l" role="list">${theirs.map(small).join('')}</ul></section>` : ''}
  </div>${near.length ? `<section class="xv-near"><h3>Close to this</h3><ul class="xv-l" role="list">${near.map(small).join('')}</ul></section>` : ''}</div>`;
}

// ---------- the bar ----------

/** Kinds of making for the surface and the edition; for the network, the crafts of the people in it. */
export const barHtml = (x: Round2, cats: [Cat, string][], more: [string, string][], roles: string[] = []) => `<div class="xs-bar" data-xbar><div class="x-row" role="group" aria-label="Show">${x === 'e' ? roleBtns(roles) : cats.map(([k, l], i) => `<button type="button" class="xs-cat" data-cat="${k}" aria-pressed="${!i}">${esc(l)}</button>`).join('')}${more.length ? `<button type="button" class="xs-cat" data-more aria-expanded="false" aria-haspopup="true">More</button>` : ''}</div>${more.length ? `<div class="menu xs-menu" data-moremenu hidden>${more.map(([t, l]) => `<button type="button" class="menu__row" data-xtype="${t}">${esc(l)}</button>`).join('')}</div>` : ''}</div>`;
