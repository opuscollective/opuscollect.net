/**
 * The posts playground's shared parts. One post, one set of parts, three directions that only decide how the parts are
 * composed: this file is the component architecture the brief asks for, in miniature. Nothing here is used by a product page.
 */
import type { Answer, Post, Release, Shot, Sound, Who } from '@/data/lab/posts';
import { SEAL_SVG } from '@/lib/person';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const svg = (d: string, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
export const IC = {
  like: svg('<path d="M12 20.300S4 15.400 4 9.600A4.300 4.300 0 0 1 12 7.500a4.300 4.300 0 0 1 8 2.100c0 5.800-8 10.700-8 10.700z"/>'),
  comment: svg('<path d="M20.500 11.700a8.300 8.300 0 0 1-12.300 7.300L3.500 20.500l1.500-4.500a8.300 8.300 0 1 1 15.500-4.300z"/>'),
  repost: svg('<path d="M4 12V9.500A3.500 3.500 0 0 1 7.500 6H19M16 3l3 3-3 3M20 12v2.500a3.500 3.500 0 0 1-3.500 3.500H5M8 21l-3-3 3-3"/>'),
  share: svg('<path d="M12 15V3.500M7.800 7.500L12 3.300l4.200 4.200M5 12.500v6A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500v-6"/>'),
  save: svg('<path d="M6.500 4h11v16.500L12 16.300l-5.500 4.200z"/>'),
  more: svg('<path d="M5.500 12h.01M12 12h.01M18.500 12h.01" stroke-width="3"/>'),
  play: svg('<path class="i-play" d="M8 5.500v13l11-6.500z"/><path class="i-pause" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/>', 'ic--fill'),
  prev: svg('<path d="m14.500 6-6 6 6 6"/>'), next: svg('<path d="m9.500 6 6 6-6 6"/>'), close: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
};

export const size = (t: string) => (t.length <= 60 ? 'xs' : t.length <= 110 ? 's' : t.length <= 300 ? 'm' : 'l');
/** Words as they were written. A short first line over more words reads as a title, because that is how it was typed. */
export function words(p: Post, cls = '', o: { clip?: boolean; open?: boolean } = {}): string {
  const t = p.release && p.text === p.release.title ? '' : p.text; if (!t) return '';
  const ps = t.split('\n\n'), long = o.clip && t.length > 620, shown = long ? ps.slice(0, 3) : ps, lead = ps.length > 2 && ps[0]!.length <= 48;
  return `<div class="tx tx--${size(t)}${lead ? ' tx--lead' : ''} ${cls}" data-sh="tx"${o.open === false ? '' : ` data-open="${p.id}"`}>${shown.map((x) => `<p>${esc(x)}</p>`).join('')}${long ? '<p class="tx__on">Keep reading</p>' : ''}</div>`;
}
export const face = (w: Who, n = 40) => `<img class="fc" src="${w.photo}" alt="" width="${n}" height="${n}" style="--n:${n}px" />`;
const person = (w: Who, inner: string, cls: string) => (w.handle === 'bogo' ? `<button type="button" class="${cls}" data-go="profile">${inner}</button>` : `<a class="${cls}" href="/${w.handle}">${inner}</a>`);
export const nameOf = (w: Who) => `<b>${esc(w.name)}</b>${w.verified ? SEAL_SVG : ''}`;
/** Who made it, when, and the menu. A repost never takes the maker's place: it is said after, and smaller. */
export function byline(p: Post, n = 40, o: { role?: boolean; more?: boolean } = {}): string {
  return `<header class="by">${person(p.by, face(p.by, n), 'by__f')}<div class="by__t">${person(p.by, nameOf(p.by), 'by__n')}<span class="by__w">${o.role ? esc(p.by.role) + ' · ' : ''}<time title="${esc(p.date)}">${esc(p.when)}</time>${p.via ? ` · <span class="by__v">${IC.repost}${p.via.handle === 'bogo' ? 'You reposted' : 'Reposted by ' + esc(p.via.name)}</span>` : ''}</span></div>${o.more === false ? '' : `<button type="button" class="ib by__m" data-more="${p.id}" aria-label="More about this post">${IC.more}</button>`}</header>`;
}
export const KINDS = [['like', 'Like'], ['comment', 'Comment'], ['repost', 'Repost'], ['share', 'Share'], ['save', 'Save']] as const;
export type Act = (typeof KINDS)[number][0];
/** The five answers, always in this order, always with Save at the far end. Only Like and Comment carry a number, and only when there is one. */
export const acts = (p: Post, cls = '') => `<div class="ac ${cls}">${KINDS.map(([k, l]) => `<button type="button" class="ab ab--${k}" data-act="${k}" data-id="${p.id}" aria-label="${l}"${k === 'like' || k === 'repost' || k === 'save' ? ' aria-pressed="false"' : ''}>${IC[k]}${k === 'like' || k === 'comment' ? '<span data-n></span>' : ''}</button>`).join('')}</div>`;

/** The recording's own shape: `n` of its measured peaks, as strokes that stay one weight at any width. */
export function strokes(peaks: number[], n: number): string {
  let d = '';
  for (let i = 0; i < n; i++) { const s = peaks.slice(Math.floor((i * peaks.length) / n), Math.max(Math.floor((i * peaks.length) / n) + 1, Math.floor(((i + 1) * peaks.length) / n))), h = Math.max(1.2, Math.max(...s) * 0.49); d += `M${i * 4 + 2} ${(50 - h).toFixed(1)}V${(50 + h).toFixed(1)}`; }
  return `<svg viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" vector-effect="non-scaling-stroke"/></svg>`;
}
export const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
export const wave = (s: Sound, n: number, cls = '') => `<div class="wv ${cls}" data-wave="${s.id}" role="slider" tabindex="0" aria-label="Position in ${esc(s.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">${strokes(s.peaks, n)}<span class="wv__on">${strokes(s.peaks, n)}</span></div>`;
export const playBtn = (id: string, title: string, cls = '') => `<button type="button" class="pb ${cls}" data-play="${id}" aria-label="Play ${esc(title)}">${IC.play}</button>`;
export const timeOf = (s: Sound) => `<span class="tm" data-time="${s.id}">${clock(s.ms / 1000)}</span>`;

export const pic = (p: Post, s: Shot, i: number, o = '') => `<img class="pic" src="${s.src}" alt="${esc(s.alt)}" width="${s.w}" height="${s.h}" data-pic="${i}" data-sh="pic${i}" data-open="${p.id}" draggable="false" ${o}/>`;
/** Every picture side by side at one height, whole: a spread. Three portraits become a page, never a cropped row. */
export const spread = (p: Post) => `<div class="sp">${p.shots!.map((s, i) => `<div style="--r:${(s.w / s.h).toFixed(4)}">${pic(p, s, i)}</div>`).join('')}</div>`;
/** Pictures in a row you move with a finger, the trackpad, the arrows or the keys. `one`: one at a time, each whole. */
export function carousel(p: Post, o: { one?: boolean; count?: boolean; cls?: string } = {}): string {
  const s = p.shots!, many = s.length > 1;
  return `<div class="cr ${o.one ? 'cr--one' : ''} ${o.cls ?? ''}" data-cr="${p.id}" style="--lo:${Math.min(...s.map((x) => x.w / x.h)).toFixed(4)};--r0:${(s[0]!.w / s[0]!.h).toFixed(4)}"><div class="cr__t" data-track ${many ? `tabindex="0" role="group" aria-label="${s.length} pictures"` : ''}>${s.map((x, i) => `<div class="cr__s" style="--r:${(x.w / x.h).toFixed(4)}">${pic(p, x, i)}</div>`).join('')}</div>${many ? `<button type="button" class="ib cr__b cr__b--p" data-step="-1" aria-label="Previous picture">${IC.prev}</button><button type="button" class="ib cr__b cr__b--n" data-step="1" aria-label="Next picture">${IC.next}</button>${o.count === false ? '' : `<span class="cr__n"><b data-at>1</b> of ${s.length}</span>`}` : ''}</div>`;
}
export const videoEl = (p: Post) => `<div class="vd" data-vd="${p.id}" style="--r:${p.video!.w / p.video!.h}"><video class="pic" src="${p.video!.src}" poster="${p.video!.poster}" muted playsinline loop preload="metadata" data-sh="pic0" data-open="${p.id}"></video><button type="button" class="pb vd__p" data-vplay aria-label="Play ${esc(p.video!.title)}">${IC.play}</button><span class="vd__l" data-vline role="slider" tabindex="0" aria-label="Position in ${esc(p.video!.title)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><i></i></span></div>`;
export const cover = (r: Release, p: Post) => `<img class="pic cv" src="${r.cover}" alt="Cover of ${esc(r.title)}" width="600" height="600" data-sh="pic0" data-open="${p.id}" />`;
const first = (r: Release) => r.tracks.find((t) => t.sound)?.sound;
/** A release plays here when Opus has something to play; otherwise it says where it can be heard. */
export const hear = (r: Release) => { const s = first(r); return s ? `<button type="button" class="btn-app btn-app--sm hear" data-play="${s.id}" data-rel aria-label="Play ${esc(r.title)}">${IC.play}<span>Play</span></button>` : `<a class="btn-app btn-app--ghost btn-app--sm" href="/spotify">Listen on ${esc(r.on!)}</a>`; };
export const tracks = (r: Release) => `<ol class="tr">${r.tracks.map((t, i) => `<li${t.sound ? ` data-row="${t.sound.id}"` : ''}>${t.sound ? `<button type="button" data-play="${t.sound.id}" aria-label="Play ${esc(t.title)}"><i>${i + 1}</i>${IC.play}</button>` : `<i>${i + 1}</i>`}<b>${esc(t.title)}</b><span>${t.len}</span></li>`).join('')}</ol>`;
export const aboutRelease = (r: Release) => `${r.kind} · ${r.tracks.length === 1 ? '1 track' : r.tracks.length + ' tracks'} · ${r.year}`;

export const answerHtml = (x: Answer, p: Post, proposed: boolean) => `<li class="an"><span class="an__f">${face(x.by, 32)}</span><div><p class="an__h">${nameOf(x.by)}<span>${x.when}</span>${proposed && x.at !== undefined ? `<button type="button" class="an__at" data-moment="${x.at}" data-id="${p.id}">${p.sound ? clock((x.at * p.sound.ms) / 1000) : p.shots ? 'Picture ' + (x.at + 1) : p.release ? p.release.tracks[Math.min(p.release.tracks.length - 1, Math.floor(x.at * p.release.tracks.length))]!.title : p.video ? clock(x.at * p.video.secs) : ''}</button>` : ''}</p><p>${esc(x.text)}</p></div><button type="button" class="an__l" data-alike aria-pressed="false" aria-label="Like this answer">${IC.like}<span>${x.likes || ''}</span></button></li>`;
export const answers = (p: Post, proposed: boolean) => `<section class="as" aria-label="Comments"><ol data-answers="${p.id}">${p.answers.map((x) => answerHtml(x, p, proposed)).join('')}</ol>${p.answers.length ? '' : `<p class="as__no" data-none>Nobody has answered yet.</p>`}</section>`;
export const composer = (p: Post) => `<form class="co" data-answer="${p.id}">${'<input class="co__i" name="t" autocomplete="off" maxlength="500" aria-label="Write a comment" placeholder="Say something to ' + esc(p.by.handle === 'bogo' ? 'the room' : p.by.name.split(' ')[0]!) + '" />'}<button type="submit" class="ib co__s" aria-label="Send" disabled>${svg('<path d="M12 19.500V5M5.500 11 12 4.500l6.500 6.500"/>')}</button></form>`;
