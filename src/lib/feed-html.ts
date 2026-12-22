/**
 * How a post is drawn, everywhere: Home's feed, a profile's Posts, the post's own page, and every page loaded after
 * the first (the API returns this same markup). One function, so a post never looks different in two places.
 * Behaviour is src/scripts/feed.ts; styles are src/styles/feed.css. Everything a member wrote is escaped here.
 */
import { esc } from './html.ts';
import { clock, wavePath } from './demos.ts';
import { countLabel, shortAgo } from './feed.ts';
import { facePic } from './person.ts';
import { soundArtUrl } from './sound-art.ts';

interface Who { handle: string; name: string; photo: string | null; verified: boolean }
interface Audio { src: string; ms: number; peaks: number[] | null; title: string }
interface Ref { kind: 'sound' | 'release'; href: string; title: string; sub: string; cover: string | null; audio: Audio | null }
export interface PostLike {
  id: string; href: string; body: string; at: number; by: Who & { pid?: string; specialty?: string }; pics: string[];
  audio: Audio | null; ref: Ref | null; likes: number; comments: number; reposts: number;
  liked: boolean; saved: boolean; reposted: boolean; mine: boolean; following: boolean;
}
export interface EntryLike { key: string; post: PostLike; via: Who | null; viaMine: boolean; why: string }
export interface CommentLike { id: string; parent: string | null; body: string; at: number; by: Who; mine: boolean; canRemove: boolean }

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

/** One sound that plays in place: cover with the play control, title, the measured waveform as the seek bar. */
export function audioHtml(a: Audio, o: { id: string; by: string; cover: string | null; href: string; sub?: string }): string {
  const cover = o.cover || soundArtUrl('demo', o.id);
  const title = a.title || 'Audio';
  const w = a.peaks ? a.peaks.length * 3 : 0;
  const bars = (cls: string) => a.peaks
    ? `<svg class="fa__bars ${cls}" viewBox="0 0 ${w} 100" preserveAspectRatio="none" aria-hidden="true"><path d="${wavePath(a.peaks)}"/></svg>`
    : `<span class="fa__line ${cls}" aria-hidden="true"></span>`;
  return `<div class="fa" data-audio data-state="idle" data-src="${esc(a.src)}" data-title="${esc(title)}" data-by="${esc(o.by)}" data-cover="${esc(cover)}" data-ms="${a.ms}" data-href="${esc(o.href)}">
  <button class="fa__cover" type="button" data-fa-play aria-label="Play ${esc(title)}" style="background-image:url(&quot;${esc(cssUrl(cover))}&quot;)"><span class="fa__ctl">${FEED_ICON.play}</span></button>
  <div class="fa__t">
    <div class="fa__title"><b>${esc(title)}</b>${o.sub ? `<span>${esc(o.sub)}</span>` : ''}</div>
    <div class="fa__wave" data-fa-seek role="slider" tabindex="0" aria-label="Position in ${esc(title)}" aria-valuemin="0" aria-valuemax="${Math.round(a.ms / 1000)}" aria-valuenow="0">${bars('')}<span class="fa__on" data-fa-on>${bars('fa__bars--on')}</span></div>
  </div>
  <span class="fa__time" data-fa-time>${clock(a.ms)}</span>
</div>`;
}

function refHtml(p: PostLike): string {
  const r = p.ref!;
  if (r.audio) return audioHtml(r.audio, { id: p.id, by: r.sub, cover: r.cover, href: r.href, sub: r.sub }) + `<a class="fp__open" href="${esc(r.href)}">Open sound</a>`;
  return `<a class="fr" href="${esc(r.href)}">
  <span class="fr__cover${r.cover ? '' : ' st-blank'}"${r.cover ? ` style="background-image:url(&quot;${esc(cssUrl(r.cover))}&quot;)"` : ''} aria-hidden="true"></span>
  <span class="fr__t"><b>${esc(r.title)}</b><span>${esc(r.sub)}</span></span>
</a>`;
}

function picsHtml(p: PostLike): string {
  const n = Math.min(4, p.pics.length);
  return `<div class="fp__pics fp__pics--${n}">${p.pics.slice(0, 4).map((u, i) =>
    `<button class="fp__pic" type="button" data-pic="${esc(u)}" aria-label="Open picture ${i + 1} of ${n}"><img src="${esc(u)}" alt="" loading="lazy" decoding="async" /></button>`).join('')}</div>`;
}

const act = (name: string, label: string, icon: string, n: number, on = false) =>
  `<button class="fp__act fp__act--${name}" type="button" data-act="${name}" aria-label="${label}"${name === 'comment' || name === 'share' ? '' : ` aria-pressed="${on}"`}>${icon}<span class="fp__n" data-n>${countLabel(n)}</span></button>`;

/** One post in a feed. */
export function postHtml(e: EntryLike, t: number, o: { single?: boolean } = {}): string {
  const p = e.post, by = p.by;
  const menu = [
    `<button class="menu__row" type="button" data-act="copy">Copy link</button>`,
    !p.mine && by.handle ? `<button class="menu__row" type="button" data-act="follow" data-handle="${esc(by.handle)}" aria-pressed="${p.following}">${p.following ? 'Unfollow' : 'Follow'} ${esc(by.name)}</button>` : '',
    !p.mine ? `<button class="menu__row" type="button" data-report-kind="post" data-report-id="${esc(p.id)}" data-report-name="${esc(by.name)}’s post">Report</button>` : '',
    p.mine ? `<button class="menu__row menu__row--danger" type="button" data-act="delete">Delete post</button>` : '',
  ].join('');
  const face = by.handle
    ? `<a class="fp__face" href="${esc(profileHref(by))}" tabindex="-1" aria-hidden="true"${by.pid ? ` data-pid="${esc(by.pid)}"` : ''}>${facePic(by.photo, '', !!by.pid)}</a>`
    : `<span class="fp__face" aria-hidden="true">${facePic(by.photo)}</span>`;
  const via = e.via ? `<p class="fp__via">${FEED_ICON.repost}<span>${e.viaMine ? 'You reposted' : esc(e.via.name) + ' reposted'}</span></p>` : '';
  const media = (p.pics.length ? picsHtml(p) : '') + (p.audio ? audioHtml(p.audio, { id: p.id, by: by.name, cover: null, href: p.href, sub: by.name }) : '') + (p.ref ? refHtml(p) : '');
  return `<article class="fp${o.single ? ' fp--single' : ''}" data-post="${esc(p.id)}" data-key="${esc(e.key)}" data-href="${esc(p.href)}"${p.mine ? ' data-mine' : ''}>
  ${via}
  ${face}
  <header class="fp__head">
    ${nameHtml(by, 'fp__name')}
    <span class="fp__meta">${by.handle ? '@' + esc(by.handle) + ' · ' : ''}<a href="${esc(p.href)}" title="${esc(new Date(p.at).toISOString())}">${shortAgo(p.at, t)}</a></span>
    <details class="fp__more"><summary class="icon-btn" aria-label="More">${FEED_ICON.more}</summary><div class="menu">${menu}</div></details>
  </header>
  ${p.body ? `<div class="fp__body">${bodyHtml(p.body)}</div>` : ''}
  ${media ? `<div class="fp__media">${media}</div>` : ''}
  ${e.why && e.why !== 'You follow them' ? `<p class="fp__why">${esc(e.why)}</p>` : ''}
  <div class="fp__acts">
    ${act('comment', 'Comment', FEED_ICON.comment, p.comments)}
    ${p.mine ? `<span class="fp__act fp__act--repost" aria-hidden="true">${FEED_ICON.repost}<span class="fp__n">${countLabel(p.reposts)}</span></span>` : act('repost', p.reposted ? 'Undo repost' : 'Repost', FEED_ICON.repost, p.reposts, p.reposted)}
    ${act('like', p.liked ? 'Unlike' : 'Like', FEED_ICON.like, p.likes, p.liked)}
    ${act('save', p.saved ? 'Remove from saved' : 'Save', FEED_ICON.save, 0, p.saved)}
    ${act('share', 'Share', FEED_ICON.share, 0)}
  </div>
</article>`;
}

/** One comment. A reply carries its parent's id and is drawn indented under it. */
export function commentHtml(c: CommentLike, t: number): string {
  return `<div class="fc${c.parent ? ' fc--reply' : ''}" data-c="${esc(c.id)}"${c.parent ? ` data-parent="${esc(c.parent)}"` : ''}>
  ${c.by.handle ? `<a class="fc__face" href="${esc(profileHref(c.by))}" tabindex="-1" aria-hidden="true">${facePic(c.by.photo)}</a>` : `<span class="fc__face" aria-hidden="true">${facePic(c.by.photo)}</span>`}
  <div class="fc__t">
    <div class="fc__head">${nameHtml(c.by, 'fc__name')}<span class="fc__meta">${shortAgo(c.at, t)}</span></div>
    <div class="fc__body">${bodyHtml(c.body)}</div>
    <div class="fc__acts"><button type="button" data-c-reply data-name="${esc(c.by.name)}">Reply</button>${c.canRemove ? '<button type="button" data-c-remove>Delete</button>' : ''}</div>
  </div>
</div>`;
}

/** Loading: the shape of two posts. */
export const feedSkeleton = (n = 3) => Array.from({ length: n }, () => '<div class="fp fp--skel" aria-hidden="true"><span class="fp__face"><span class="person__pic skel"></span></span><div class="fp__head"><span class="skel fp__sk fp__sk--name"></span></div><div class="fp__body"><span class="skel fp__sk"></span><span class="skel fp__sk fp__sk--short"></span></div></div>').join('');
