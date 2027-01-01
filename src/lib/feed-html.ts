/**
 * How a post is drawn, everywhere: Home's feed, a profile's Posts, the post's own page, and every page loaded after
 * the first (the API returns this same markup). One function, so a post never looks different in two places.
 * Behaviour is src/scripts/feed.ts; styles are src/styles/feed.css. Everything a member wrote is escaped here.
 */
import { sizeInName } from './interact.ts';
import { esc } from './html.ts';
import { clock } from './demos.ts';
import { countLabel, shortAgo } from './feed.ts';
import { facePic } from './person.ts';
import { soundArtUrl } from './sound-art.ts';
import { recognise, stillPath } from './highlights.ts';

interface Who { handle: string; name: string; photo: string | null; verified: boolean }
interface Audio { src: string; ms: number; peaks: number[] | null; title: string }
interface Ref { kind: string; href: string; title: string; sub: string; cover: string | null; audio: Audio | null; tag?: string }
export interface PostLike {
  id: string; href: string; body: string; at: number; by: Who & { pid?: string; specialty?: string }; pics: string[];
  audio: Audio | null; ref: Ref | null; activity?: string; likes: number; comments: number; reposts: number;
  liked: boolean; saved: boolean; reposted: boolean; mine: boolean; following: boolean;
}
export interface EntryLike { key: string; post: PostLike; via: Who | null; viaMine: boolean; why: string }
export interface CommentLike { id: string; parent: string | null; body: string; at: number; /** Where in the post's sound it points, in milliseconds. */ moment?: number | null; by: Who; mine: boolean; canRemove: boolean }

const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));
const SEAL = '<svg class="fp__seal" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true"><path fill="var(--verified, #2f7bf6)" d="M12 1.800l2.500 1.900 3.100-.300 1.200 2.900 2.900 1.200-.300 3.100 1.900 2.500-1.900 2.500.300 3.100-2.900 1.200-1.200 2.900-3.100-.300-2.500 1.900-2.500-1.900-3.100.300-1.200-2.900-2.900-1.200.300-3.100L.700 13.100l1.900-2.500-.300-3.100 2.900-1.200 1.200-2.900 3.100.300z"/><path fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round" d="M7.800 12.400l2.900 2.900 5.600-6"/></svg><span class="sr-only">Opus Verified</span>';
const svg = (d: string, extra = '') => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.600" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
export const FEED_ICON = {
  comment: svg('<path d="M20.500 11.700a8.300 8.300 0 0 1-12.300 7.300L3.500 20.500l1.500-4.500a8.300 8.300 0 1 1 15.500-4.300z"/>'),
  repost: svg('<path d="M4 12V9.500A3.500 3.500 0 0 1 7.500 6H19M16 3l3 3-3 3M20 12v2.500a3.500 3.500 0 0 1-3.500 3.500H5M8 21l-3-3 3-3"/>'),
  like: svg('<path class="fp__heart" d="M12 20.300S4 15.400 4 9.600A4.300 4.300 0 0 1 12 7.500a4.300 4.300 0 0 1 8 2.100c0 5.800-8 10.700-8 10.700z"/>'),
  save: svg('<path class="fp__mark" d="M6.500 4h11v16.500L12 16.300l-5.500 4.200z"/>'),
  share: svg('<path d="M12 15V3.500M7.800 7.500L12 3.300l4.200 4.200M5 12.500v6A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500v-6"/>'),
  more: '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5.500" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18.500" cy="12" r="1.600"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path class="fa__i-play" fill="currentColor" d="M8 5.500v13l11-6.500z"/><path class="fa__i-pause" fill="currentColor" d="M7 5h3.500v14H7zM13.500 5H17v14h-3.500z"/></svg>',
};

const profileHref = (w: Who) => (w.handle ? '/' + w.handle : '');
const nameHtml = (w: Who, cls: string) => {
  const inner = `<span class="${cls}__n">${esc(w.name)}</span>${w.verified ? SEAL : ''}`;
  return w.handle ? `<a class="${cls}" href="${esc(profileHref(w))}">${inner}</a>` : `<span class="${cls}">${inner}</span>`;
};

/** Words as a member wrote them: escaped, with plain https links made tappable. Line breaks are kept by CSS. */
export function bodyHtml(text: string): string {
  return esc(text).replace(/https:\/\/[^\s<>"']{3,200}/g, (u) => {
    const tail = /[.,!?)\]]+$/.exec(u)?.[0] ?? '';
    const href = tail ? u.slice(0, -tail.length) : u;
    return `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${href.replace(/^https:\/\/(www\.)?/, '')}</a>${tail}`;
  });
}

/** How many strokes a feed draws, by the width of its panel; `WAVE_ALL` is every measurement there is, for a sound that was opened. */
const WAVE_WIDE = 120, WAVE_NARROW = 48;
export const WAVE_ALL = 160;
/** `n` vertical strokes from measured peaks (0 to 100): each stroke is the loudest measurement in its slice, never an invented one. */
export function strokes(peaks: number[], n: number): string {
  let d = '';
  for (let i = 0; i < n; i++) {
    const from = Math.floor((i * peaks.length) / n), to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / n));
    let top = 0;
    for (let j = from; j < to && j < peaks.length; j++) top = Math.max(top, peaks[j] ?? 0);
    const h = Math.max(3, Math.min(100, top)) * 0.46;
    d += `M${i * 4 + 2} ${(50 - h).toFixed(1)}V${(50 + h).toFixed(1)}`;
  }
  return d;
}

export const waveHtml = (peaks: number[], n: number, size: 'w' | 'n' | 'x', cls = ''): string =>
  `<svg class="fa__bars fa__bars--${size} ${cls}" viewBox="0 0 ${n * 4} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${strokes(peaks, n)}"/></svg>`;

/**
 * One sound that plays in place, the feed's signature object: its artwork, its name, one play control and the measured
 * waveform as the seek bar, on a quiet panel lit by the artwork's own colours. `link` makes the name a door (a shared
 * Sound); a post's own audio needs none.
 */
export function audioHtml(a: Audio, o: { id: string; by: string; cover: string | null; href: string; sub?: string; link?: boolean; /** Opened: every measurement is drawn. */ full?: boolean }): string {
  const cover = o.cover || soundArtUrl('demo', o.id);
  const title = a.title || 'Audio';
  const art = `url(&quot;${esc(cssUrl(cover))}&quot;)`;
  // Fine strokes, evenly spaced, never so many that they close up: one set for a wide panel, a sparser one for a phone.
  const bars = (cls: string) => a.peaks ? waveHtml(a.peaks, WAVE_WIDE, 'w', cls) + waveHtml(a.peaks, WAVE_NARROW, 'n', cls) + (o.full ? waveHtml(a.peaks, WAVE_ALL, 'x', cls) : '') : `<span class="fa__line ${cls}" aria-hidden="true"></span>`;
  const name = o.link ? `<a href="${esc(o.href)}"><b>${esc(title)}</b></a>` : `<b>${esc(title)}</b>`;
  return `<div class="fa" data-audio data-state="idle" data-src="${esc(a.src)}" data-title="${esc(title)}" data-by="${esc(o.by)}" data-cover="${esc(cover)}" data-ms="${a.ms}"${a.peaks ? ` data-peaks="${a.peaks.join(',')}"` : ''} data-href="${esc(o.href)}" style="--fa-art:${art}">
  <button class="fa__cover" type="button" data-fa-play tabindex="-1" aria-hidden="true" style="background-image:${art}"></button>
  <div class="fa__t">
    <div class="fa__title">${name}${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div>
    <div class="fa__row">
      <button class="fa__ctl" type="button" data-fa-play aria-label="Play ${esc(title)}">${FEED_ICON.play}</button>
      <div class="fa__wave" data-fa-seek role="slider" tabindex="0" aria-label="Position in ${esc(title)}" aria-valuemin="0" aria-valuemax="${Math.round(a.ms / 1000)}" aria-valuenow="0">${bars('')}<span class="fa__on" data-fa-on>${bars('fa__bars--on')}</span></div>
      <span class="fa__time"><span class="fa__cur" data-fa-cur>0:00</span><span class="fa__tot">${clock(a.ms)}</span></span>
    </div>
  </div>
</div>`;
}

/** The thing a post points at: playable when it carries audio, otherwise its cover and two lines. Any kind draws the same way. */
function refHtml(p: PostLike, full = false): string {
  const r = p.ref!;
  if (r.audio) return audioHtml(r.audio, { id: p.id, by: r.sub, cover: r.cover, href: r.href, sub: r.sub, link: true, full });
  const art = r.cover ? `url(&quot;${esc(cssUrl(r.cover))}&quot;)` : '';
  return `<a class="fr" href="${esc(r.href)}"${art ? ` style="--fa-art:${art}"` : ''}>
  <span class="fr__cover${r.cover ? '' : ' st-blank'}"${art ? ` style="background-image:${art}"` : ''} aria-hidden="true"></span>
  <span class="fr__t"><b>${esc(r.title)}</b><span>${esc(r.sub)}</span></span>${r.tag ? `<span class="paid">${esc(r.tag)}</span>` : ''}
</a>`;
}

/** The shape several pictures share, from the first one: never taller than 4:5 or wider than 1.91:1. */
export const carouselRatio = (first: string): number => { const z = sizeInName(first); return z ? Math.round(Math.min(1.91, Math.max(0.8, z.w / z.h)) * 1000) / 1000 : 1; };
const ARROW = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
function picsHtml(p: PostLike): string {
  const n = Math.min(4, p.pics.length);
  // One picture alone keeps its own shape: its size is in its name, so nothing under it moves when it arrives.
  const room = (u: string) => { const z = n === 1 ? sizeInName(u) : null; return z ? ` width="${z.w}" height="${z.h}"` : ''; };
  const pics = p.pics.slice(0, 4).map((u, i) =>
    `<button class="fp__pic" type="button" data-pic="${esc(u)}" aria-label="Open picture ${i + 1} of ${n}"><img src="${esc(u)}" alt=""${room(u)} loading="lazy" decoding="async" /></button>`).join('');
  if (n === 1) return `<div class="fp__pics fp__pics--1">${pics}</div>`;
  // Several are one row to swipe through (src/scripts/feed.ts); the arrows are for a pointer.
  return `<div class="fp__car" style="--ar:${carouselRatio(p.pics[0]!)}"><div class="fp__cars" data-car-row role="group" aria-label="${n} pictures">${pics}</div>`
    + `<span class="fp__carn" data-car-n aria-hidden="true">1/${n}</span>`
    + `<button class="fp__cargo" type="button" data-car-go="-1" aria-label="Previous picture" hidden>${ARROW('M14.500 6l-6 6 6 6')}</button><button class="fp__cargo" type="button" data-car-go="1" aria-label="Next picture">${ARROW('M9.500 6l6 6-6 6')}</button></div>`;
}

/** The first link in a post that Opus can play in place (YouTube, Vimeo). */
export function postVideo(body: string): { id: string; provider: string; start: number; href: string; tall: boolean } | null {
  for (const m of body.matchAll(/https?:\/\/[^\s<>"']+/g)) {
    const r = recognise(m[0].replace(/[).,!?;:]+$/, ''));
    if (r?.playable && r.id) return { id: r.id, provider: r.provider, start: r.start, href: r.href, tall: r.kind === 'short' };
  }
  return null;
}
/** Its still, and the provider's own player once it is pressed (src/scripts/highlights.ts): nothing of theirs loads before that. */
const videoHtml = (v: NonNullable<ReturnType<typeof postVideo>>) => `<div class="hl hl--lead fp__vid${v.tall ? ' fp__vid--tall' : ''}" data-hl-id="${esc(v.id)}" data-hl-provider="${esc(v.provider)}" data-hl-start="${v.start}"><button type="button" class="hl__frame" data-hl-play aria-label="Play the video"><img class="hl__img" src="${esc(stillPath(v.id))}" alt="" loading="lazy" decoding="async" /><span class="fp__vplay" aria-hidden="true"><svg viewBox="0 0 24 24" width="28" height="28"><path d="M8.500 5.500v13l10.500-6.500z" fill="currentColor"/></svg></span></button></div>`;

const act = (name: string, label: string, icon: string, n: number, on = false) =>
  `<button class="fp__act fp__act--${name}" type="button" data-act="${name}" aria-label="${label}"${name === 'comment' || name === 'share' ? '' : ` aria-pressed="${on}"`}>${icon}<span class="fp__n" data-n>${countLabel(n)}</span></button>`;

/**
 * Who made it and when: the one identity row of a post, wherever a post stands (Home, a profile, its own page, the opened
 * post). Anything that is true of the person right now belongs on `.fp__meta`, here and nowhere else.
 */
export function identityHtml(p: PostLike, t: number, menu = ''): string {
  const by = p.by;
  const face = by.handle
    ? `<a class="fp__face" href="${esc(profileHref(by))}" tabindex="-1" aria-hidden="true"${by.pid ? ` data-pid="${esc(by.pid)}"` : ''}>${facePic(by.photo, '', !!by.pid)}</a>`
    : `<span class="fp__face" aria-hidden="true">${facePic(by.photo)}</span>`;
  return `${face}
  <header class="fp__head">
    ${nameHtml(by, 'fp__name')}
    <span class="fp__meta">${by.handle ? '@' + esc(by.handle) + ' · ' : ''}<a href="${esc(p.href)}" data-open title="${esc(new Date(p.at).toISOString())}">${shortAgo(p.at, t)}</a></span>
    ${menu ? `<details class="fp__more"><summary class="icon-btn" aria-label="More">${FEED_ICON.more}</summary><div class="menu">${menu}</div></details>` : ''}
  </header>`;
}

/** One post in a feed. */
export function postHtml(e: EntryLike, t: number, o: { single?: boolean } = {}): string {
  const p = e.post, by = p.by;
  const menu = [
    `<button class="menu__row" type="button" data-act="copy">Copy link</button>`,
    !p.mine && by.handle ? `<button class="menu__row" type="button" data-act="follow" data-handle="${esc(by.handle)}" aria-pressed="${p.following}">${p.following ? 'Unfollow' : 'Follow'} ${esc(by.name)}</button>` : '',
    !p.mine ? `<button class="menu__row" type="button" data-report-kind="post" data-report-id="${esc(p.id)}" data-report-name="${esc(by.name)}’s post">Report</button>` : '',
    p.mine ? `<button class="menu__row menu__row--danger" type="button" data-act="delete">Delete post</button>` : '',
  ].join('');
  const via = e.via ? `<p class="fp__via">${FEED_ICON.repost}<span>${e.viaMine ? 'You reposted' : esc(e.via.name) + ' reposted'}</span></p>`
    : p.activity ? `<p class="fp__via"><span>${esc(p.activity)}</span></p>` : '';
  const vid = p.pics.length || p.audio || p.ref ? null : postVideo(p.body);
  const media = (p.pics.length ? picsHtml(p) : '') + (vid ? videoHtml(vid) : '') + (p.audio ? audioHtml(p.audio, { id: p.id, by: by.name, cover: null, href: p.href, sub: by.name, full: o.single }) : '') + (p.ref ? refHtml(p, o.single) : '');
  return `<article class="fp${o.single ? ' fp--single' : ''}" data-post="${esc(p.id)}" data-key="${esc(e.key)}" data-href="${esc(p.href)}"${p.mine ? ' data-mine' : ''}>
  ${via}
  ${identityHtml(p, t, menu)}
  ${p.body ? `<div class="fp__body">${bodyHtml(p.body)}</div>` : ''}
  ${media ? `<div class="fp__media">${media}</div>` : ''}
  <div class="fp__acts">
    ${act('like', p.liked ? 'Unlike' : 'Like', FEED_ICON.like, p.likes, p.liked)}
    ${act('comment', 'Comment', FEED_ICON.comment, p.comments)}
    ${p.mine ? `<span class="fp__act fp__act--repost" aria-hidden="true">${FEED_ICON.repost}<span class="fp__n">${countLabel(p.reposts)}</span></span>` : act('repost', p.reposted ? 'Undo repost' : 'Repost', FEED_ICON.repost, p.reposts, p.reposted)}
    ${act('share', 'Share', FEED_ICON.share, 0)}
    ${act('save', p.saved ? 'Remove from saved' : 'Save', FEED_ICON.save, 0, p.saved)}
  </div>
</article>`;
}

/** One comment. A reply carries its parent's id and is drawn indented under it. */
export function commentHtml(c: CommentLike, t: number): string {
  // What is offered here is only an offer: the server decides again who may take a comment down (removeComment).
  const menu = (c.mine ? '' : `<button class="menu__row" type="button" data-report-kind="comment" data-report-id="${esc(c.id)}" data-report-name="${esc(c.by.name)}’s comment">Report</button>`)
    + (c.canRemove ? '<button class="menu__row menu__row--danger" type="button" data-c-remove>Delete</button>' : '');
  return `<div class="fc${c.parent ? ' fc--reply' : ''}" data-c="${esc(c.id)}"${c.parent ? ` data-parent="${esc(c.parent)}"` : ''}>
  ${c.by.handle ? `<a class="fc__face" href="${esc(profileHref(c.by))}" tabindex="-1" aria-hidden="true">${facePic(c.by.photo)}</a>` : `<span class="fc__face" aria-hidden="true">${facePic(c.by.photo)}</span>`}
  <div class="fc__t">
    <div class="fc__head">${nameHtml(c.by, 'fc__name')}<span class="fc__meta">${shortAgo(c.at, t)}</span></div>
    <div class="fc__body">${typeof c.moment === 'number' ? `<button class="fc__at" type="button" data-c-at="${c.moment}" aria-label="Play from ${clock(c.moment)}">${clock(c.moment)}</button> ` : ''}${bodyHtml(c.body)}</div>
    <div class="fc__acts"><button type="button" data-c-reply data-name="${esc(c.by.name)}">Reply</button></div>
  </div>
  ${menu ? `<details class="fp__more fc__more"><summary class="icon-btn" aria-label="More for ${esc(c.by.name)}’s comment">${FEED_ICON.more}</summary><div class="menu">${menu}</div></details>` : ''}
</div>`;
}

/** Loading: the shape of two posts. */
export const feedSkeleton = (n = 3) => Array.from({ length: n }, () => '<div class="fp fp--skel" aria-hidden="true"><span class="fp__face"><span class="person__pic skel"></span></span><div class="fp__head"><span class="skel fp__sk fp__sk--name"></span><span class="skel fp__sk fp__sk--meta"></span></div><div class="fp__body"><span class="skel fp__sk"></span><span class="skel fp__sk fp__sk--short"></span></div></div>').join('');
