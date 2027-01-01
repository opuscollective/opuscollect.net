/** How each direction composes the shared parts: on Home, on a profile, and opened. */
import { ME, type Post } from '@/data/lab/posts';
import { aboutRelease, acts, answers, byline, carousel, composer, cover, esc, face, hear, IC, nameOf, playBtn, size, spread, strokes, timeOf, tracks, videoEl, wave, words, clock } from './posts-parts';

export type X = 'a' | 'b' | 'c';
export interface Draw { home(p: Post[]): string; profile(p: Post[], wide: boolean): string; open(p: Post, proposed: boolean): string }
const art = (p: Post, cls: string, inner: string) => `<article class="ps ${cls}" data-pid="${p.id}" data-k="${kind(p)}" aria-label="Post by ${esc(p.by.name)}">${inner}</article>`;
export const kind = (p: Post) => (p.video ? 'video' : p.shots ? (p.shots.length > 1 ? 'photos' : 'photo') : p.sound ? 'sound' : p.release ? 'release' : 'words');
const ask = (inner: string, cls: string) => `<button type="button" class="ask ${cls}" data-ask>${inner}</button>`;
const ratio = (p: Post) => (p.shots ? p.shots[0]!.w / p.shots[0]!.h : p.video ? p.video.w / p.video.h : 1);

/* ---------- A. Editorial: the page is a journal, type sets the pace, pictures are spreads ---------- */
const aSound = (p: Post, n = 150) => `<div class="a-sd">${p.sound!.cover ? `<img class="a-sd__c pic" src="${p.sound!.cover}" alt="" data-sh="pic0" data-open="${p.id}" />` : ''}<div class="a-sd__m"><div class="a-sd__h"><div><h3 data-open="${p.id}">${esc(p.sound!.title)}</h3><p>${esc([p.sound!.by, ...p.sound!.meta].join(' · '))}</p></div>${playBtn(p.sound!.id, p.sound!.title)}</div>${wave(p.sound!, n)}<div class="a-sd__t">${timeOf(p.sound!)}</div></div></div>`;
const aRelease = (p: Post, list = false) => `<div class="a-rl"><div>${cover(p.release!, p)}</div><div class="a-rl__t"><p>${aboutRelease(p.release!)}</p><h3 data-open="${p.id}">${esc(p.release!.title)}</h3><p class="a-rl__by">${esc(p.release!.by)}</p>${list ? '' : tracks({ ...p.release!, tracks: p.release!.tracks.slice(0, 4) })}${hear(p.release!)}</div></div>`;
const aWork = (p: Post, phone = false) => (p.shots ? (p.shots.length > 1 ? (phone ? carousel(p) : spread(p)) : `<div class="a-one${ratio(p) < 0.9 ? ' is-tall' : ''}" style="--r:${ratio(p).toFixed(4)}">${spread(p)}</div>`) : p.video ? videoEl(p) : p.sound ? aSound(p) : p.release ? aRelease(p) : '');
const phone = () => innerWidth <= 760;
const A: Draw = {
  home: (ps) => `<div class="a">${ask(`<span>What are you creating?</span>`, 'a-ask')}${ps.map((p) => {
    const w = words(p, '', { clip: true }), first = size(p.text) !== 'xs' && size(p.text) !== 's' && !p.sound;
    return art(p, 'a-ps', byline(p) + (first ? w + aWork(p, phone()) : aWork(p, phone()) + w) + acts(p) + (p.answers[0] && kind(p) !== 'release' ? `<button type="button" class="a-an" data-act="comment" data-id="${p.id}">${face(p.answers[0].by, 24)}<span><b>${esc(p.answers[0].by.name)}</b> ${esc(p.answers[0].text)}</span></button>` : ''));
  }).join('')}</div>`,
  // A lead, a pair, words across the page, a lead the other way round. Every row is whole, so one post is a page and so are two.
  profile(ps) {
    const out: string[] = []; let i = 0, month = '', flip = false;
    const piece = (p: Post, cls: string) => art(p, 'a-pc ' + cls, (p.shots || p.video || p.release ? `<div class="a-pc__m">${p.video ? videoEl(p) : p.release ? cover(p.release, p) : spread({ ...p, shots: cls.includes('pair') ? p.shots!.slice(0, 1) : p.shots! })}${p.shots && p.shots.length > 1 && cls.includes('pair') ? `<span class="cnt">${p.shots.length}</span>` : ''}</div>` : p.sound ? aSound(p, cls.includes('pair') ? 70 : 150) : '') + `<div class="a-pc__t">${p.release ? `<h3 data-open="${p.id}">${esc(p.release.title)}</h3><p class="a-pc__s">${aboutRelease(p.release)}</p>` : ''}${words(p, '', { clip: true })}<p class="a-pc__w">${p.via ? IC.repost + esc(p.by.name) + ' · ' : ''}${esc(p.when)}</p></div>`);
    while (i < ps.length) {
      const p = ps[i]!, k = kind(p);
      if (p.month !== month) { month = p.month; if (i) out.push(`<h2 class="a-mo">${esc(month)}</h2>`); }
      const q = ps[i + 1], can = (x?: Post) => !!x && x.month === month && ['photo', 'photos', 'release', 'sound'].includes(kind(x));
      if (k === 'words') { out.push(piece(p, 'a-pc--words')); i++; }
      else if (i && can(p) && can(q)) { out.push(`<div class="a-two" style="--l:${(kind(p) === 'sound' ? 1.15 : Math.max(0.8, ratio(p))).toFixed(3)};--rr:${(kind(q!) === 'sound' ? 1.15 : Math.max(0.8, ratio(q!))).toFixed(3)}">${piece(p, 'a-pc--pair')}${piece(q!, 'a-pc--pair')}</div>`); i += 2; }
      else if (k === 'sound') { out.push(piece(p, 'a-pc--sound')); i++; }
      else { out.push(piece(p, 'a-pc--lead' + (flip ? ' is-flip' : '') + (k === 'photos' ? ' is-wide' : ''))); flip = !flip; i++; }
    }
    return `<div class="a-pf">${out.join('')}</div>`;
  },
  open: (p, pr) => `<div class="ov__page"><div class="ov__read" data-scroll><div class="ov__in">${byline(p, 44, { role: true })}${(() => { const w = words(p, '', { open: false }), m = p.shots ? carousel(p, { one: true }) : p.video ? videoEl(p) : p.sound ? aSound(p, 190) : p.release ? aRelease(p, true) + tracks(p.release) : ''; return p.text.length > 110 && !p.sound ? w + m : m + w; })()}<p class="ov__d">${esc(p.date)}</p>${acts(p)}<div class="ov__below">${answers(p, pr)}</div></div></div><aside class="ov__side"><h2>Comments</h2>${answers(p, pr)}${composer(p)}</aside><div class="ov__foot">${composer(p)}</div></div>`,
};

/* ---------- B. Gallery: everything is a piece on a wall, and the wall finds its own shape ---------- */
const bFace = (p: Post) => `<footer class="b-by">${face(p.by, 26)}${p.via ? face(p.via, 26) : ''}<span class="b-by__n">${nameOf(p.by)}</span>${p.via ? `<span class="b-by__v">via ${esc(p.via.name.split(' ')[0]!)}</span>` : `<span class="b-by__v">${esc(p.when)}</span>`}<button type="button" class="ab ab--like" data-act="like" data-id="${p.id}" aria-label="Like" aria-pressed="false">${IC.like}<span data-n></span></button></footer>`;
const bBody = (p: Post) => {
  if (p.video) return videoEl(p);
  if (p.shots) return p.shots.length > 1 ? carousel(p, { one: true, count: false, cls: 'cr--tile' }) + `<span class="cnt"><b data-at-of="${p.id}">1</b>/${p.shots.length}</span>` : `<div class="b-m" style="--r:${ratio(p).toFixed(4)}">${spread(p)}</div>`;
  if (p.release) return `<div class="b-m b-m--rl">${cover(p.release, p)}${p.release.tracks[0]!.sound ? playBtn(p.release.tracks[0]!.sound.id, p.release.title, 'pb--on') : ''}</div>`;
  if (p.sound) return `<div class="b-sd${p.sound.cover ? ' has-art' : ''}" data-open="${p.id}">${p.sound.cover ? `<img class="pic" src="${p.sound.cover}" alt="" data-sh="pic0" />` : ''}<div class="b-sd__w" data-sh="wv">${wave(p.sound, p.sound.cover ? 48 : 56)}</div><div class="b-sd__f">${playBtn(p.sound.id, p.sound.title)}<span><b>${esc(p.sound.title)}</b><small>${esc(p.sound.meta.join(' · '))}</small></span>${timeOf(p.sound)}</div></div>`;
  return '';
};
const bSay = (p: Post) => (p.release ? `<p class="b-rl"><b>${esc(p.release.title)}</b> ${esc(p.release.by)}, ${p.release.kind}</p>` : p.text && kind(p) !== 'words' ? `<p class="b-cap" data-open="${p.id}">${esc(p.text.split('\n\n')[0]!)}</p>` : '');
const bWide = (p: Post) => ((p.shots && p.shots.length === 1 && ratio(p) > 1.35) || !!p.video || (kind(p) === 'words' && p.text.length > 240) ? ' is-wide' : '');
const B: Draw = {
  home: (ps) => `<div class="b" data-wall>${ask(`<span>${IC.next}</span>What are you creating?`, 'b-ask')}${ps.map((p) => art(p, 'b-ps' + bWide(p), `<div class="b-in">${bBody(p)}${kind(p) === 'words' ? words(p, '', { clip: true }) : bSay(p)}${bFace(p)}</div>`)).join('')}</div>`,
  // Rows of one height, every piece at its own proportion. The last row is always filled by what is in it.
  profile(ps, wide) {
    const want = wide ? 3.1 : 1.5, r = (p: Post) => (p.shots || p.video ? Math.max(0.62, Math.min(1.9, ratio(p))) : p.release ? 1 : p.sound ? (p.sound.cover ? 1 : 1.35) : p.text.length > 200 ? 1.5 : 1.1);
    const rows: Post[][] = []; let row: Post[] = [], sum = 0;
    for (const p of ps) { row.push(p); sum += r(p); if (sum >= want) { rows.push(row); row = []; sum = 0; } }
    if (row.length) { if (rows.length && sum < want * 0.55) rows[rows.length - 1]!.push(...row); else rows.push(row); }
    return `<div class="b-pf n${ps.length}">${rows.map((x) => `<div class="b-row" style="--sum:${x.reduce((a, p) => a + r(p), 0).toFixed(3)}">${x.map((p) => art(p, 'b-pc', `<div class="b-pc__b" style="--r:${r(p).toFixed(4)}">${p.shots ? `<img class="pic" src="${p.shots[0]!.src}" alt="${esc(p.shots[0]!.alt)}" data-pic="0" data-sh="pic0" data-open="${p.id}" />${p.shots.length > 1 ? `<span class="cnt">${p.shots.length}</span>` : ''}` : p.video ? videoEl(p) : p.release ? cover(p.release, p) : p.sound ? (p.sound.cover ? `<img class="pic" src="${p.sound.cover}" alt="" data-sh="pic0" data-open="${p.id}" />${playBtn(p.sound.id, p.sound.title, 'pb--on')}` : `<div class="b-pc__s" data-open="${p.id}" data-sh="wv">${wave(p.sound, 46)}<div>${playBtn(p.sound.id, p.sound.title)}<b>${esc(p.sound.title)}</b></div></div>`) : words(p)}${p.via ? `<span class="b-pc__v">${IC.repost}</span>` : ''}</div>${ps.length === 1 && kind(p) !== 'words' && p.text ? p.text.split('\n\n').map((x) => `<p class="b-pc__cap">${esc(x)}</p>`).join('') : ''}`).replace('<article', `<article style="--r:${r(p).toFixed(4)}"`)).join('')}</div>`).join('')}</div>`;
  },
  open: (p, pr) => `<div class="ov__stage">${p.shots ? carousel(p, { one: true }) : p.video ? videoEl(p) : p.sound ? `<div class="b-big">${p.sound.cover ? `<img class="pic" src="${p.sound.cover}" alt="" data-sh="pic0" />` : ''}<div data-sh="wv">${wave(p.sound, p.sound.cover ? 110 : 150)}</div><div class="b-big__c">${timeOf(p.sound)}${playBtn(p.sound.id, p.sound.title)}<span class="tm">${clock(p.sound.ms / 1000)}</span></div></div>` : p.release ? `<div class="b-rel"><div>${cover(p.release, p)}</div></div>` : words(p, '', { open: false })}</div><div class="ov__panel"><div class="ov__ps" data-scroll>${byline(p, 40, { role: true })}${p.release ? `<h3 class="ov__h">${esc(p.release.title)}</h3><p class="ov__m">${esc(p.release.by)} · ${aboutRelease(p.release)}</p>${hear(p.release)}${tracks(p.release)}` : p.sound ? `<h3 class="ov__h">${esc(p.sound.title)}</h3><p class="ov__m">${esc([p.sound.by, ...p.sound.meta].join(' · '))}</p>` : ''}${kind(p) === 'words' ? '' : words(p, 'tx--plain', { open: false })}<p class="ov__d">${esc(p.date)}</p>${acts(p)}${answers(p, pr)}</div>${composer(p)}</div>`,
};

/* ---------- C. Opus Original: a work, and the Line under it ----------
   Every post is its work standing in the page's own light, and one line beneath it. The line is the whole post's control:
   the recording's shape for a sound, one length for each picture, each track, each paragraph. Press it anywhere. */
export function line(p: Post, n = 190, pr = false): string {
  const marks = pr ? p.answers.filter((x) => x.at !== undefined).map((x) => `<button type="button" class="lne__k" style="left:${(p.shots ? ((x.at! + 0.5) / p.shots.length) * 100 : x.at! * 100).toFixed(1)}%" data-moment="${x.at}" data-id="${p.id}" aria-label="${esc(x.by.name)} at this moment"><img src="${x.by.photo}" alt="" /></button>`).join('') : '';
  const wrap = (k: string, inner: string) => `<div class="lne lne--${k}" data-line="${p.id}" data-sh="ln">${inner}${marks}</div>`;
  if (p.sound) return wrap('sound', wave(p.sound, n));
  if (p.video) return wrap('video', `<span class="vd__l" data-vline role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></span>`);
  const seg = (items: { g: number; label: string; attr: string }[]) => items.map((s, i) => `<button type="button" style="flex-grow:${s.g}" aria-label="${esc(s.label)}"${i ? '' : ' aria-current="true"'} ${s.attr}><i></i></button>`).join('');
  if (p.shots && p.shots.length > 1) return wrap('seg', seg(p.shots.map((s, i) => ({ g: 1, label: 'Picture ' + (i + 1), attr: `data-seg="${i}"` }))));
  if (p.release && p.release.tracks.length > 1) return wrap('seg', seg(p.release.tracks.map((t) => ({ g: Number(t.len.split(':')[0]) * 60 + Number(t.len.split(':')[1]), label: t.title, attr: t.sound ? `data-play="${t.sound.id}" data-trk="${t.sound.id}" title="${esc(t.title)}"` : `data-name title="${esc(t.title)}"` }))));
  return wrap('one', '<span></span>');
}
const sign = (p: Post) => `<footer class="c-sg">${byline(p, 36, { more: false })}${acts(p)}<button type="button" class="ib by__m" data-more="${p.id}" aria-label="More about this post">${IC.more}</button></footer>`;
const cWork = (p: Post, one = false) => (p.shots ? carousel(p, { one, count: false, cls: 'c-cr' }) : p.video ? videoEl(p) : p.release ? `<div class="c-rl">${cover(p.release, p)}</div>` : p.sound?.cover ? `<div class="c-rl"><img class="pic cv" src="${p.sound.cover}" alt="" data-sh="pic0" data-open="${p.id}" />${''}</div>` : '');
const cSide = (p: Post, open = false) => `<div class="c-tx">${p.release ? `<p class="c-k">${aboutRelease(p.release)}</p><h3 data-open="${p.id}">${esc(p.release.title)}</h3><p class="c-b">${esc(p.release.by)}</p>` : p.sound ? `<h3 data-open="${p.id}">${esc(p.sound.title)}</h3><p class="c-b">${esc([p.sound.by, ...p.sound.meta].join(' · '))}</p>` : ''}${words(p, '', { clip: !open, open: !open })}${p.release ? hear(p.release) : p.sound ? `<div class="c-pl">${playBtn(p.sound.id, p.sound.title)}${timeOf(p.sound)}</div>` : ''}</div>`;
const scene = (p: Post, pr = false, one = false) => { const w = cWork(p, one), only = !w ? (p.sound ? ' is-bare' : ' is-words') : p.text || p.release || p.sound ? '' : ' is-alone'; return `<div class="c-st${only}" style="--r:${ratio(p).toFixed(4)}">${w ? `<div class="c-wk">${w}</div>` : ''}${only === ' is-alone' ? '' : cSide(p)}</div>${line(p, innerWidth < 760 ? 86 : 190, pr)}${sign(p)}`; };
const C: Draw = {
  home: (ps) => `<div class="c">${ask(`${face(ME, 36)}<span>What are you creating?</span><i></i>`, 'c-ask')}${ps.map((p) => art(p, 'c-ps', scene(p))).join('')}</div>`,
  // A showreel: one piece has the room, the rest wait on the line beneath it, in the order their maker chose.
  profile: (ps) => `<div class="c-pf n${ps.length}"><div class="c-reel" data-reel><div class="c-reel__s" data-reel-stage></div>${ps.length > 1 ? `<div class="c-strip" data-strip role="listbox" aria-label="Posts" tabindex="0">${ps.map((p, i) => `<button type="button" role="option" aria-selected="${i === 0}" tabindex="-1" data-reel-to="${i}" data-pid="${p.id}" style="--r:${(p.shots || p.video ? ratio(p) : p.release || p.sound?.cover ? 1 : p.sound ? 1.5 : 1.35).toFixed(3)}" aria-label="${esc((p.release?.title ?? p.sound?.title ?? p.text) || 'Photographs')}">${p.shots ? `<img src="${p.shots[0]!.src}" alt="" />` : p.video ? `<img src="${p.video.poster}" alt="" />` : p.release ? `<img src="${p.release.cover}" alt="" />` : p.sound?.cover ? `<img src="${p.sound.cover}" alt="" />` : p.sound ? strokes(p.sound.peaks, 26) : `<span>${esc(p.text.replace(/\n+/g, ' ').slice(0, 80))}</span>`}</button>`).join('')}</div>` : ''}</div></div>`,
  open: (p, pr) => `<div class="c-room" data-scroll><div class="c-room__in"><div class="c-room__w">${(() => { const w = cWork(p, true); return w ? `<div class="c-wk">${w}</div>` : p.sound ? `<div class="c-tx c-tx--mid">${cSide(p, true)}</div>` : words(p, '', { open: false }); })()}</div><div class="c-room__l">${line(p, innerWidth < 760 ? 86 : 260, pr)}${sign(p)}</div><aside class="c-room__a">${cWork(p) ? cSide(p, true) : ''}${p.release ? tracks(p.release) : ''}${answers(p, pr)}${composer(p)}</aside></div></div>`,
};
export const reelScene = (p: Post) => art(p, 'c-ps', scene(p));
export const DRAW: Record<X, Draw> = { a: A, b: B, c: C };
