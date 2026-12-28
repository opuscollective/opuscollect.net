/**
 * Profile Highlights (2026-12-16): the member's permanent, curated media. Rules only, no browser and no network
 * (tests/highlights.test.ts). Drawing: `highlightsHtml` below. Behaviour: src/scripts/highlights.ts. Look: src/styles/highlights.css.
 *
 * A highlight is a link the member pasted, kept as it was pasted (`profiles.portfolio`, the same rows as before:
 * `title` and `url`, now with an optional `caption` and `pinned`). What it is (a YouTube video, a podcast, an
 * article) is read from the address every time it is drawn, never stored, so a provider that gains a player later
 * upgrades every old highlight without touching anyone's data.
 *
 * Opus never renders markup a member or a provider supplied. A player is an `<iframe>` whose address Opus builds
 * itself from an id it has checked; everything else is a card that opens the original.
 */
import { esc } from './html.ts';

/** A short, stable name for a highlight, from its link: how the profile remembers which one is featured (`hl:<id>`). */
export function highlightId(url: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < url.length; i++) h = Math.imul(h ^ url.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}
export interface HighlightItem { title: string; url: string; caption?: string; pinned?: boolean }

export const HIGHLIGHT_MAX = 12;
export const HIGHLIGHT_TITLE_MAX = 120;
export const HIGHLIGHT_CAPTION_MAX = 200;

export type ProviderKey = 'youtube' | 'vimeo' | 'tiktok' | 'instagram' | 'spotify' | 'apple-podcasts' | 'soundcloud' | 'link';
export type HighlightKind = 'video' | 'short' | 'live' | 'reel' | 'podcast' | 'audio' | 'article';

/**
 * What each provider officially offers, checked 2026-12-16 (sources in docs/highlights.md).
 * `player`: 'on' = Opus plays it in place; 'ready' = an official keyless iframe exists and is designed for, not switched
 * on; 'link' = no player Opus may build itself, so it stays a card that opens the original.
 */
export interface Provider { key: ProviderKey; name: string; hosts: string[]; player: 'on' | 'ready' | 'link'; note: string }
export const PROVIDERS: readonly Provider[] = [
  { key: 'youtube', name: 'YouTube', hosts: ['youtube.com', 'youtu.be', 'youtube-nocookie.com'], player: 'on',
    note: 'Official iframe player in privacy-enhanced mode (youtube-nocookie.com), loaded on a press.' },
  { key: 'vimeo', name: 'Vimeo', hosts: ['vimeo.com'], player: 'on',
    note: 'Official iframe player (player.vimeo.com/video/<id>?dnt=1), loaded on a press. On since 2026-12-26.' },
  { key: 'tiktok', name: 'TikTok', hosts: ['tiktok.com'], player: 'ready',
    note: 'Official Embed Player iframe (tiktok.com/player/v1/<id>), no key; TikTok may limit a busy domain.' },
  { key: 'instagram', name: 'Instagram', hosts: ['instagram.com'], player: 'link',
    note: 'Official embeds are provider markup plus their script, which Opus does not render. A card that opens Instagram.' },
  { key: 'spotify', name: 'Spotify', hosts: ['open.spotify.com'], player: 'ready',
    note: 'Official iframe for episodes and shows (open.spotify.com/embed/...).' },
  { key: 'apple-podcasts', name: 'Apple Podcasts', hosts: ['podcasts.apple.com'], player: 'ready',
    note: 'Official iframe (embed.podcasts.apple.com).' },
  { key: 'soundcloud', name: 'SoundCloud', hosts: ['soundcloud.com'], player: 'link',
    note: 'Music on SoundCloud belongs in Sounds, through Opus’s own player. Here it is a card.' },
  { key: 'link', name: '', hosts: [], player: 'link', note: 'Press and everything else: a card with the site’s name. Opus never fetches the page.' },
];
export const provider = (key: ProviderKey): Provider => PROVIDERS.find((p) => p.key === key)!;

export interface Recognised {
  provider: ProviderKey;
  /** The provider's name as it must be shown ("YouTube"), or the site's host for a plain link ("pitchfork.com"). */
  source: string;
  kind: HighlightKind;
  /** The provider's own id, checked against its shape. Only set when Opus can build a player or a thumbnail from it. */
  id: string | null;
  /** Seconds into the video the link asked for. */
  start: number;
  /** True when Opus plays it in place. */
  playable: boolean;
  /** The address the card opens when it is not played here: always the member's own link. */
  href: string;
}

const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const bare = (host: string) => host.toLowerCase().replace(/^(www|m|music|mobile)\./, '');

/** "90", "90s", "1m30s", "1h2m3s" → seconds. Anything else is 0. */
export function parseStart(raw: string | null | undefined): number {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return 0;
  if (/^\d+s?$/.test(s)) return Math.min(parseInt(s, 10), 86400 * 2);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(s);
  if (!m || (!m[1] && !m[2] && !m[3])) return 0;
  return Math.min((+(m[1] ?? 0)) * 3600 + (+(m[2] ?? 0)) * 60 + +(m[3] ?? 0), 86400 * 2);
}

function safeUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim();
  if (!s || s.length > 500) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = 'https://' + s;
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:' ? u : null; } catch { return null; }
}

/**
 * A YouTube address in any form people paste: watch, youtu.be, Shorts, live, embed, the mobile and Music sites,
 * with or without a time. Null when it is not a single video (a channel, a playlist page, a search).
 */
export function parseYouTube(raw: unknown): { id: string; start: number; kind: 'video' | 'short' | 'live' } | null {
  const u = safeUrl(raw);
  if (!u) return null;
  const host = bare(u.hostname), seg = u.pathname.split('/').filter(Boolean);
  let id = '', kind: 'video' | 'short' | 'live' = 'video';
  if (host === 'youtu.be') id = seg[0] ?? '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (seg[0] === 'watch') id = u.searchParams.get('v') ?? '';
    else if (seg[0] === 'shorts') { id = seg[1] ?? ''; kind = 'short'; }
    else if (seg[0] === 'live') { id = seg[1] ?? ''; kind = 'live'; }
    else if (seg[0] === 'embed' || seg[0] === 'v') id = seg[1] ?? '';
  } else return null;
  if (!YT_ID.test(id)) return null;
  const hashT = /(?:^|[#&])t=([^&]+)/.exec(u.hash)?.[1];
  return { id, kind, start: parseStart(u.searchParams.get('t') ?? u.searchParams.get('start') ?? hashT) };
}

/**
 * A Vimeo address for one video: vimeo.com/<id>, an unlisted vimeo.com/<id>/<hash>, a channel, group or showcase page of
 * one video, or the player's own address. The id kept is `<id>` or `<id>:<hash>`, checked digit by digit.
 */
const VM_ID = /^\d{5,12}(:[0-9a-f]{6,20})?$/;
export function parseVimeo(raw: unknown): { id: string; start: number } | null {
  const u = safeUrl(raw);
  if (!u) return null;
  const host = bare(u.hostname);
  if (host !== 'vimeo.com' && host !== 'player.vimeo.com') return null;
  const seg = u.pathname.split('/').filter(Boolean), at = seg.findIndex((x) => /^\d{5,12}$/.test(x));
  if (at < 0 || (at > 0 && !/^(video|videos|channels|groups|showcase|album|ondemand)$/.test(seg[0]!)) || (seg[0] === 'showcase' && seg[at + 1] === 'video')) return null;
  const hash = u.searchParams.get('h') ?? (at === 0 ? seg[1] : '') ?? '';
  const id = seg[at]! + (/^[0-9a-f]{6,20}$/.test(hash) ? ':' + hash : '');
  return { id, start: parseStart(/(?:^|[#&])t=([^&]+)/.exec(u.hash)?.[1]) };
}

/** What a pasted link is. Null only when it is not a web address at all. */
export function recognise(raw: unknown): Recognised | null {
  const u = safeUrl(raw);
  if (!u) return null;
  const href = u.toString(), host = bare(u.hostname);
  const yt = parseYouTube(href);
  if (yt) return { provider: 'youtube', source: 'YouTube', kind: yt.kind, id: yt.id, start: yt.start, playable: true, href };
  const vm = parseVimeo(href);
  if (vm) return { provider: 'vimeo', source: 'Vimeo', kind: 'video', id: vm.id, start: vm.start, playable: true, href };
  const p = PROVIDERS.find((x) => x.hosts.some((h) => host === h || host.endsWith('.' + h)));
  const card = (key: ProviderKey, kind: HighlightKind): Recognised => ({ provider: key, source: provider(key).name, kind, id: null, start: 0, playable: false, href });
  switch (p?.key) {
    case 'youtube': return card('youtube', 'video'); // a channel or playlist: YouTube's, but not one video
    case 'vimeo': return card('vimeo', 'video');
    case 'tiktok': return card('tiktok', 'short');
    case 'instagram': return card('instagram', /\/(reel|reels|tv)\//.test(u.pathname) ? 'reel' : 'article');
    case 'spotify': return card('spotify', /\/(episode|show)\//.test(u.pathname) ? 'podcast' : 'audio');
    case 'apple-podcasts': return card('apple-podcasts', 'podcast');
    case 'soundcloud': return card('soundcloud', 'audio');
  }
  return { provider: 'link', source: host, kind: 'article', id: null, start: 0, playable: false, href };
}

export const KIND_LABEL: Record<HighlightKind, string> = { video: 'Video', short: 'Short', live: 'Live', reel: 'Reel', podcast: 'Podcast', audio: 'Audio', article: 'Article' };

/**
 * The player's address, built by Opus from a checked id: privacy-enhanced mode, so YouTube sets nothing on the
 * visitor until they press play. `origin` lets the player report its state back to this page and nowhere else.
 */
export function youtubeEmbed(id: string, o: { start?: number; origin?: string; autoplay?: boolean } = {}): string {
  if (!YT_ID.test(id)) throw new Error('not a YouTube id');
  const q = new URLSearchParams({ autoplay: o.autoplay === false ? '0' : '1', playsinline: '1', rel: '0', enablejsapi: '1' });
  if (o.start && o.start > 0) q.set('start', String(Math.floor(o.start)));
  if (o.origin) q.set('origin', o.origin);
  return 'https://www.youtube-nocookie.com/embed/' + id + '?' + q.toString();
}
/** YouTube's own stills, best first. `hqdefault` exists for every video; the wider ones only for some. */
export const youtubeStills = (id: string): string[] => YT_ID.test(id) ? ['maxresdefault', 'sddefault', 'hqdefault'].map((n) => 'https://i.ytimg.com/vi/' + id + '/' + n + '.jpg') : [];
export function vimeoEmbed(id: string, o: { start?: number } = {}): string {
  if (!VM_ID.test(id)) throw new Error('not a Vimeo id');
  const [n, h] = id.split(':'), q = new URLSearchParams({ autoplay: '1', dnt: '1', playsinline: '1' });
  if (h) q.set('h', h);
  return 'https://player.vimeo.com/video/' + n + '?' + q.toString() + (o.start && o.start > 0 ? '#t=' + Math.floor(o.start) + 's' : '');
}
export const isVimeoId = (id: string): boolean => VM_ID.test(id);
export const vimeoWatch = (id: string): string => 'https://vimeo.com/' + id.replace(':', '/');
/** The still as Opus serves it: fetched by the Worker, so drawing a profile tells the provider nothing about who looked. */
export const stillPath = (id: string): string => '/api/highlights/thumb?id=' + encodeURIComponent(id);
export const youtubeWatch = (id: string, start = 0): string => 'https://www.youtube.com/watch?v=' + encodeURIComponent(id) + (start > 0 ? '&t=' + Math.floor(start) + 's' : '');

/** Why a player refused, in the member's words. Codes are YouTube's (IFrame API `onError`). */
export function youtubeError(code: number): { reason: 'restricted' | 'unavailable' | 'failed'; line: string } {
  if (code === 101 || code === 150 || code === 153) return { reason: 'restricted', line: 'This video’s owner doesn’t allow it to play on other sites.' };
  if (code === 100) return { reason: 'unavailable', line: 'This video is private or has been removed.' };
  return { reason: 'failed', line: 'This video couldn’t be played here.' };
}

const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/**
 * What is saved. Additive to the rows members already have: a row with only `title` and `url` comes back exactly as
 * it was. The address is kept as the member pasted it (only trimmed); at most one highlight is pinned.
 */
export function cleanHighlights(raw: unknown, max = HIGHLIGHT_MAX): HighlightItem[] {
  const out: HighlightItem[] = [];
  let pinned = false;
  for (const r of Array.isArray(raw) ? raw : []) {
    if (out.length >= max) break;
    const o = (r ?? {}) as Record<string, unknown>;
    const u = safeUrl(o.url);
    if (!u) continue;
    const item: HighlightItem = { title: text(o.title, HIGHLIGHT_TITLE_MAX), url: u.toString() };
    const caption = text(o.caption, HIGHLIGHT_CAPTION_MAX);
    if (caption) item.caption = caption;
    if (o.pinned === true && !pinned) { item.pinned = true; pinned = true; }
    out.push(item);
  }
  return out;
}

/** The order a profile shows: the pinned one first, the rest as the member arranged them. */
export function ordered<T extends { pinned?: boolean }>(items: readonly T[]): T[] {
  const pin = items.find((x) => x.pinned);
  return pin ? [pin, ...items.filter((x) => x !== pin)] : [...items];
}

export function move<T>(items: readonly T[], from: number, to: number): T[] {
  const a = [...items];
  if (from < 0 || from >= a.length || to < 0 || to >= a.length || from === to) return a;
  const [x] = a.splice(from, 1);
  a.splice(to, 0, x!);
  return a;
}

// ---- Drawing. One string builder for the server and the browser, so a list re-drawn after an edit is the same markup.

const PLAY = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 6.2v11.6L18.6 12z" fill="currentColor"/></svg>';
const OUT = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 16 16 8M9.5 8H16v6.5"/></svg>';
/** A quiet mark per kind for cards with no picture: drawn by Opus, never a provider's logo. */
const GLYPH: Record<HighlightKind, string> = {
  video: '<path d="M9.5 8.2v7.6l6.4-3.8z"/>', short: '<path d="M9.5 8.2v7.6l6.4-3.8z"/>', live: '<path d="M9.5 8.2v7.6l6.4-3.8z"/>', reel: '<path d="M9.5 8.2v7.6l6.4-3.8z"/>',
  podcast: '<path d="M12 5.5a2.5 2.5 0 0 1 2.5 2.5v4a2.5 2.5 0 0 1-5 0V8A2.5 2.5 0 0 1 12 5.5zM7.5 11.5a4.5 4.5 0 0 0 9 0M12 16v2.5"/>',
  audio: '<path d="M6 12h1.5M9.5 9v6M12 6.5v11M14.5 9.5v5M17 11v2"/>',
  article: '<path d="M7 7.5h10M7 11h10M7 14.5h6.5"/>',
};

export interface DrawOptions {
  /** 'lead' = the pinned highlight large beside the rest; 'row' = one swipe row of equal cards. */
  layout?: 'lead' | 'row';
  /** Where a YouTube still is asked for. Defaults to Opus's own address (`stillPath`). */
  still?: (id: string) => string;
  /** A picture for a highlight that has none of its own (a press piece, a photograph). Not stored yet: design previews only. */
  cover?: (item: HighlightItem) => string | undefined;
  /** A small tag on the picture ("Example" in design previews). */
  tag?: (item: HighlightItem) => string | undefined;
}

export function highlightCard(item: HighlightItem, index: number, o: DrawOptions & { size?: 'lead' | 'card' } = {}): string {
  const r = recognise(item.url);
  if (!r) return '';
  const still = o.still ?? stillPath;
  const title = item.title || (r.provider === 'link' ? r.source : r.source + ' ' + KIND_LABEL[r.kind].toLowerCase());
  const meta = [r.source, r.playable || r.provider !== 'link' ? KIND_LABEL[r.kind] : ''].filter(Boolean).join(' · ');
  const tall = r.kind === 'short' || r.kind === 'reel';
  const cls = 'hl' + (o.size === 'lead' ? ' hl--lead' : '') + (item.pinned ? ' is-pinned' : '') + (r.playable ? ' hl--play' : ' hl--link');
  const tag = o.tag?.(item), chip = tag ? `<span class="hl__tag">${esc(tag)}</span>` : '', cover = o.cover?.(item);
  const words = `<span class="hl__t">${esc(title)}</span>${item.caption ? `<span class="hl__c">${esc(item.caption)}</span>` : ''}<span class="hl__m">${esc(meta)}</span>`;
  if (r.playable && r.id) {
    return `<li class="${cls}" data-hl="${index}" data-hl-provider="${r.provider}" data-hl-id="${esc(r.id)}" data-hl-start="${r.start}" data-hl-kind="${r.kind}"${tall ? ' data-hl-tall' : ''}>`
      + `<button type="button" class="hl__frame" data-hl-play aria-label="Play ${esc(title)}">`
      + `<img class="hl__img" src="${esc(still(r.id))}" alt="" loading="lazy" decoding="async" />`
      + `${chip}<span class="hl__play" aria-hidden="true">${PLAY}</span></button>`
      + `<div class="hl__w">${words}</div></li>`;
  }
  return `<li class="${cls}" data-hl="${index}" data-hl-provider="${r.provider}" data-hl-kind="${r.kind}">`
    + `<a class="hl__frame${cover ? '' : ' hl__frame--plate'}" href="${esc(r.href)}" target="_blank" rel="noopener nofollow ugc" aria-label="${esc(title)}, opens ${esc(r.source)}">`
    + (cover ? `<img class="hl__img" src="${esc(cover)}" alt="" loading="lazy" decoding="async" />` : `<svg class="hl__glyph" viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${GLYPH[r.kind]}</svg>`)
    + `${chip}<span class="hl__out" aria-hidden="true">${OUT}</span></a>`
    + `<div class="hl__w">${words}</div></li>`;
}

/** The whole section's list. Empty string when there is nothing to show, so the caller draws no section. */
export function highlightsHtml(items: readonly HighlightItem[], o: DrawOptions = {}): string {
  const list = ordered(items).filter((x) => recognise(x.url));
  if (!list.length) return '';
  const lead = (o.layout ?? 'lead') === 'lead' && list.length > 0 && (list[0]!.pinned || list.length === 1);
  const cards = list.map((x, i) => highlightCard(x, i, { ...o, size: lead && i === 0 ? 'lead' : 'card' })).join('');
  return `<ul class="hls${lead ? ' hls--lead' : ' hls--row'}" role="list" data-hls data-count="${list.length}">${cards}</ul>`;
}
