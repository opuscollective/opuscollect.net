/**
 * The tiles of a profile (docs/profile-blueprint.md): one three-column grid for Posts, Works, Library and Credits, so
 * every profile reads the same whoever it belongs to. Pure markup, used by the page and by /api/feed?view=grid.
 * Nothing here decides who may see what: it draws what the server already chose for this viewer.
 */
import { esc } from './html.ts';
import { stillPath } from './highlights.ts';
import { WAVE, waveSvg } from './wave.ts';
import { postVideo, type EntryLike } from './feed-html.ts';
import { sayTile } from './say-tile.ts';
import { soundArtUrl } from './sound-art.ts';

const ic = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
/** Small marks on a tile's corner: what it is, never a decoration. */
export const TILE_MARK = {
  pin: ic('<path d="M9.200 4h5.600l-.800 5.300 3 2.900v1.800H7v-1.800l3-2.900zM12 14v6"/>'),
  images: ic('<rect x="4" y="7.500" width="12.500" height="12.500" rx="2"/><path d="M8 4h9.500A2.500 2.500 0 0 1 20 6.500V16"/>'),
  video: ic('<path d="M8 5.800v12.400l10-6.200z"/>'),
  music: ic('<path d="M9.500 17.500V6l9-1.800v11.300"/><circle cx="7" cy="17.500" r="2.500"/><circle cx="16" cy="15.500" r="2.500"/>'),
  project: ic('<path d="M9 7h8v8M17 7 7 17"/>'),
  repost: ic('<path d="M5 11.500V10a3 3 0 0 1 3-3h11M16 4l3 3-3 3M19 12.500V14a3 3 0 0 1-3 3H5M8 20l-3-3 3-3"/>'),
  none: '',
} as const;
export type TileMark = keyof typeof TILE_MARK;
const marks = (list: TileMark[]) => { const m = list.filter((k) => TILE_MARK[k]); return m.length ? `<span class="pt__m">${m.map((k) => TILE_MARK[k]).join('')}</span>` : ''; };
const HEART = ic('<path d="M12 20S4.500 15.300 4.500 9.700A4 4 0 0 1 12 7.800a4 4 0 0 1 7.500 1.900C19.500 15.300 12 20 12 20z"/>'), TALK = ic('<path d="M20.500 11.700a8.300 8.300 0 0 1-12.300 7.300L3.500 20.500l1.500-4.500a8.300 8.300 0 1 1 15.500-4.300z"/>');

const words = (s: string, n: number) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

/** One post in the grid. `from` is whose grid it is, so the post can come back to it. */
export function postTile(e: EntryLike, o: { from: string; pinned?: boolean; eager?: boolean; own?: boolean }): string {
  const p = e.post, load = o.eager ? 'eager' : 'lazy', top: TileMark[] = [];
  if (e.via) top.push('repost');
  let inner: string, what: string, tone = '';
  const video = p.pics.length ? null : postVideo(p.body);
  const wave = (peaks: number[] | null) => peaks ? waveSvg(peaks, WAVE.tile, 'pt__w pt__w--s') + waveSvg(peaks, WAVE.small, 'pt__w pt__w--m') + waveSvg(peaks, WAVE.row, 'pt__w pt__w--l') : '<i class="pt__w pt__w--flat" aria-hidden="true"></i>';
  const pic = (u: string) => `<img class="pt__i" src="${esc(u)}" alt="" loading="${load}" decoding="async" />`;
  const audio = p.audio ?? p.ref?.audio ?? null;
  if (p.pics.length) { inner = pic(p.pics[0]!); what = p.pics.length > 1 ? `${p.pics.length} pictures` : 'Picture'; if (p.pics.length > 1) top.push('images'); }
  else if (video) { inner = pic(stillPath(video.id)); what = 'Video'; top.push('video'); }
  else if (audio) {
    const title = audio.title || p.ref?.title || 'Audio';
    // The artwork stands clear on its own; the name and the recording's shape have their own ground under it.
    inner = `<span class="pt__art">${pic(p.ref?.cover || soundArtUrl('demo', p.id))}</span><span class="pt__f"><b>${esc(title)}</b>${wave(audio.peaks)}</span>`; what = 'Sound, ' + title; tone = ' pt--snd';
  } else if (p.ref) {
    inner = (p.ref.cover ? pic(p.ref.cover) : '') + `<span class="pt__f"><b>${esc(p.ref.title)}</b><small>${esc(p.ref.sub)}</small></span>`; what = p.ref.title; tone = p.ref.cover ? ' pt--shade' : ' pt--say';
  } else {
    const s = sayTile(p.body, p.id);
    inner = `<span class="pt__say" data-n="${s.step}" dir="auto"><span>${s.lead ? `<b>${esc(s.lead)}</b>` : ''}${esc(s.rest)}</span></span>`; what = 'Post'; tone = ` pt--say pt--l${s.light}`;
  }
  if (o.pinned) top.push('pin');
  const said = p.body.trim() && what !== 'Post' ? ': ' + words(p.body, 80) : what === 'Post' ? ': ' + words(p.body, 110) : '';
  const n = (v: number, one: string) => `${v} ${one}${v === 1 ? '' : 's'}`;
  const label = `${o.pinned ? 'Pinned. ' : ''}${e.via ? 'Repost from ' + p.by.name + '. ' : ''}${what}${said}. ${n(p.likes, 'like')}, ${n(p.comments, 'comment')}`;
  return `<li class="pt pt--post${tone}" data-key="${esc(p.id)}"${o.pinned ? ' data-pinned' : ''}><a class="pt__a" href="${esc(p.href)}?from=${encodeURIComponent(o.from)}" aria-label="${esc(label)}">`
    + `<span class="pt__p">${inner}${marks(top)}<span class="pt__o" aria-hidden="true"><span>${HEART}${p.likes}</span><span>${TALK}${p.comments}</span></span></span></a>`
    + (o.own ? controls([{ act: 'pin-post', id: p.id, label: o.pinned ? 'Unpin' : 'Pin', on: o.pinned }]) : '') + '</li>';
}

export interface Control { act: string; id: string; label: string; on?: boolean; href?: string; danger?: boolean }
/** What the owner can do to a tile, drawn only for them and shown only while they are arranging the tab. */
export const controls = (list: Control[]): string => `<span class="pt__ctl">${list.map((c) => c.href
  ? `<a href="${esc(c.href)}">${esc(c.label)}</a>`
  : `<button type="button" data-tile-act="${esc(c.act)}" data-id="${esc(c.id)}" aria-pressed="${c.on ? 'true' : 'false'}"${c.danger ? ' data-danger' : ''}>${esc(c.label)}</button>`).join('')}</span>`;

export interface WorkTile {
  key: string; /** Empty for a picture that stands on its own (then `label` says what it is). */ title: string; label?: string; cover: string | null; mark: TileMark;
  /** "Album · 2025". In Credits the person's own part leads instead (`part`) and this says whose work it is. */
  line: string; part?: string;
  href?: string; /** Leaves Opus. */ out?: boolean;
  /** A video that plays in the viewer. */
  play?: { id: string; provider: string; start: number; tall?: boolean };
  /** A picture in the page's own viewer, by its place in the list. */
  shot?: number;
  pinned?: boolean; /** What a filter over the grid can ask for. */ tags?: string[];
  controls?: Control[]; eager?: boolean;
}
export function workTile(t: WorkTile): string {
  const img = t.cover ? `<img class="pt__i${t.play ? ' hl__img' : ''}" src="${esc(t.cover)}" alt="" loading="${t.eager ? 'eager' : 'lazy'}" decoding="async" />` : `<span class="pt__say pt__say--t" aria-hidden="true"><span>${esc(t.title)}</span></span>`;
  const pic = `<span class="pt__p">${img}${marks([t.mark, t.pinned ? 'pin' : 'none'])}</span>`;
  const text = !t.title ? '' : `<span class="pt__t"><b class="hl__t">${esc(t.title)}</b>${t.part ? `<span class="pt__r">${esc(t.part)}</span>` : ''}${t.line ? `<small>${esc(t.line)}</small>` : ''}</span>`;
  const label = [t.pinned ? 'Pinned' : '', t.title || t.label, t.part, t.line].filter(Boolean).join(', ');
  const body = t.play ? `<button type="button" class="pt__a" data-hl-play aria-label="Play ${esc(label)}">${pic}${text}</button>`
    : t.shot !== undefined ? `<a class="pt__a" href="${esc(t.href ?? t.cover ?? '#')}" data-lbx="${t.shot}" aria-label="Open ${esc(label)}">${pic}${text}</a>`
    : t.href ? `<a class="pt__a" href="${esc(t.href)}"${t.out ? ' target="_blank" rel="noopener nofollow ugc"' : ''} aria-label="${esc(label)}${t.out ? ', opens another site' : ''}">${pic}${text}</a>`
    : `<div class="pt__a">${pic}${text}</div>`;
  const play = t.play ? ` data-hl-id="${esc(t.play.id)}" data-hl-provider="${esc(t.play.provider)}" data-hl-start="${t.play.start}"${t.play.tall ? ' data-hl-tall' : ''}` : '';
  return `<li class="pt pt--work${t.cover ? '' : ' pt--say'}${t.play ? ' hl' : ''}" data-key="${esc(t.key)}"${t.pinned ? ' data-pinned' : ''}${t.tags?.length ? ` data-tags="${esc(t.tags.join('|'))}"` : ''}${play}>${body}${t.controls?.length ? controls(t.controls) : ''}</li>`;
}
