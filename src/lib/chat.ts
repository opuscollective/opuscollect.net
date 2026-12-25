/**
 * Messages: the pure rules every part of the experience shares (the server, the page, the live store, the tests).
 * No DOM and no database here. Design and decisions: docs/messaging-and-navigation.md.
 */

// ---------- threads and addresses ----------
/** What a conversation is. `global` is the one public room; `dm` is between two members; `grp` belongs to a group. */
export type ThreadKind = 'dm' | 'grp' | 'global';
export interface ThreadRef { kind: ThreadKind; id: string }
export type Place = { view: 'inbox' } | { view: 'requests' } | { view: 'thread'; ref: ThreadRef };

export const threadKey = (t: ThreadRef): string => (t.kind === 'global' ? 'global' : t.kind + ':' + t.id);
export const threadPath = (t: ThreadRef): string => (t.kind === 'global' ? '/messages/global' : t.kind === 'grp' ? '/messages/g/' + t.id : '/messages/' + t.id);

const ID = /^[\w-]{6,64}$/;
/** An address under /messages, read. Null = not one of ours. */
export function parsePlace(pathname: string): Place | null {
  const p = pathname.replace(/\/+$/, '');
  if (p === '/messages') return { view: 'inbox' };
  if (p === '/messages/requests') return { view: 'requests' };
  if (p === '/messages/global') return { view: 'thread', ref: { kind: 'global', id: 'global' } };
  const g = /^\/messages\/g\/([^/]+)$/.exec(p);
  if (g) return ID.test(g[1]) ? { view: 'thread', ref: { kind: 'grp', id: g[1] } } : null;
  const c = /^\/messages\/([^/]+)$/.exec(p);
  return c && ID.test(c[1]) ? { view: 'thread', ref: { kind: 'dm', id: c[1] } } : null;
}

// ---------- shapes sent to the page ----------
export interface Who { pid?: string; handle: string; name: string; photo: string | null; city: string | null; verified: boolean }
export type RequestState = null | 'pending' | 'declined';
export interface InboxRow {
  key: string; kind: ThreadKind; id: string; href: string;
  name: string; photo: string | null; pid?: string; handle: string; verified: boolean;
  /** One quiet word beside the name where it helps ("Band · 4"). Empty for people. */
  tag: string;
  preview: string; fromMe: boolean; at: number | null; unread: boolean;
  pinned: boolean; muted: boolean; archived: boolean;
}
export interface Counts { unread: number; requests: number }

export type CardKind = 'session' | 'sound' | 'release' | 'profile' | 'post';
export interface MsgCard {
  kind: CardKind; href: string; title: string; sub: string; cover: string | null;
  /** The link leads to something this viewer may not see, or that is gone. Nothing about it is said. */
  gone?: boolean;
  audio?: { src: string; ms: number; peaks: number[] | null };
  session?: { state: 'live' | 'upcoming' | 'ended'; host: string; faces: (string | null)[]; count: number; spots: number; seat: string | null; when: string; private: boolean; locked?: boolean };
}
export interface Msg {
  id: number; body: string; at: number; mine: boolean;
  /** Global and groups: who wrote it. */
  by?: Who;
  card?: MsgCard | null;
  reply?: { id: number; body: string; mine: boolean; by?: string } | null;
  reactions?: { emoji: string; n: number; mine: boolean }[];
  removed?: boolean;
}

// ---------- previews ----------
const OWN_HOSTS = /^(?:www\.)?opuscollect\.net$|^[\w-]*opuscollect-net\.[\w-]+\.workers\.dev$|^localhost(?::\d+)?$|^127\.0\.0\.1(?::\d+)?$/i;
const URL_RE = /\bhttps?:\/\/[^\s<>"']+/gi;
const trimUrl = (u: string) => u.replace(/[),.;:!?\]]+$/, '');

/** The first link to something on Opus in a message, as a pointer. The pointer grants nothing: it is re-read for each viewer. */
export interface Pointer { kind: CardKind; id: string; k?: string; url: string }
const RESERVED = /^(messages|account|world|search|discover|sounds|demos|sessions|network|works|studios|groups|events|services|opportunities|projects|legal|about|sign-in|sign-up|invite|start|r|p|c|api|media|business|start|works|party|lab)$/;
export function pointerOf(body: string): Pointer | null {
  for (const raw of body.match(URL_RE) ?? []) {
    const url = trimUrl(raw);
    let u: URL;
    try { u = new URL(url); } catch { continue; }
    if (!OWN_HOSTS.test(u.host)) continue;
    const s = u.pathname.split('/').filter(Boolean);
    const k = u.searchParams.get('k') ?? undefined;
    if (s[0] === 'sessions' && s.length === 2 && !/^(new|requests|connect)$/.test(s[1])) return { kind: 'session', id: s[1], url };
    if ((s[0] === 'sounds' || s[0] === 'demos') && s.length === 2 && s[1] !== 'new') return { kind: 'sound', id: s[1], k, url };
    if (s.length === 3 && (s[1] === 'sounds' || s[1] === 'demos')) return { kind: 'sound', id: s[2], k, url };
    if (s[0] === 'r' && s.length === 2) return { kind: 'release', id: s[1], url };
    if (s[0] === 'p' && s.length === 2) return { kind: 'post', id: s[1], url };
    if (s.length === 1 && !RESERVED.test(s[0]) && /^[a-z0-9][a-z0-9._-]{1,39}$/i.test(s[0])) return { kind: 'profile', id: s[0], url };
  }
  return null;
}

const SHARED: Record<CardKind, string> = { session: 'a Session', sound: 'a sound', release: 'a release', profile: 'a profile', post: 'a post' };
/** The body without the one link that is drawn as a card. */
export const wordsOf = (body: string): string => { const p = pointerOf(body); return (p ? body.replace(p.url, '') : body).trim(); };

/** The line under a name in the inbox. Never a raw address or an id. */
export function previewLine(body: string, fromMe: boolean, by = ''): string {
  const text = body.replace(/\s+/g, ' ').trim();
  if (!text) return '';
  const p = pointerOf(text);
  const words = (p ? text.replace(p.url, '') : text).replace(URL_RE, '').replace(/\s+/g, ' ').trim();
  if (p && !words) {
    if (p.kind === 'session') return fromMe ? 'You shared a Session' : 'Invited you to a Session';
    return (fromMe ? 'You sent ' : 'Sent ') + SHARED[p.kind];
  }
  if (!words) return fromMe ? 'You sent a link' : 'Sent a link';
  return (fromMe ? 'You: ' : by ? by.split(' ')[0] + ': ' : '') + words;
}

// ---------- time ----------
const same = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
const daysApart = (a: Date, b: Date) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime() - new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime()) / 86_400_000);
/** The short time on an inbox row: now, 4m, 2h, Mon, Dec 3, 2025. */
export function stamp(at: number, t = Date.now()): string {
  const s = Math.max(0, t - at);
  if (s < 60_000) return 'now';
  if (s < 3_600_000) return Math.floor(s / 60_000) + 'm';
  const a = new Date(at), n = new Date(t);
  if (same(a, n) || s < 6 * 3_600_000) return Math.floor(s / 3_600_000) + 'h';
  const d = daysApart(a, n);
  if (d === 1) return 'Yesterday';
  if (d < 7) return a.toLocaleDateString(undefined, { weekday: 'short' });
  return a.getFullYear() === n.getFullYear() ? a.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : a.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}
export const clockTime = (at: number): string => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export function dayLabel(at: number, t = Date.now()): string {
  const a = new Date(at), n = new Date(t), d = daysApart(a, n);
  if (d <= 0) return 'Today';
  if (d === 1) return 'Yesterday';
  if (d < 7) return a.toLocaleDateString(undefined, { weekday: 'long' });
  return a.toLocaleDateString(undefined, { month: 'long', day: 'numeric', ...(a.getFullYear() !== n.getFullYear() ? { year: 'numeric' as const } : {}) });
}

// ---------- the shape of a conversation ----------
const GROUP_MS = 5 * 60_000;
export interface Shape { day: boolean; first: boolean; last: boolean }
/** Which messages start a day, and which open and close a run by one person (runs break after five quiet minutes). */
export function shapes(list: { at: number; mine: boolean; by?: { handle: string; name: string } }[]): Shape[] {
  const who = (m: (typeof list)[number]) => (m.mine ? 'me' : (m.by?.handle || m.by?.name) ?? 'them');
  const day = (i: number) => i === 0 || !same(new Date(list[i - 1].at), new Date(list[i].at));
  const breaks = (i: number) => day(i) || who(list[i]) !== who(list[i - 1]) || list[i].at - list[i - 1].at > GROUP_MS;
  return list.map((_, i) => ({ day: day(i), first: breaks(i), last: i === list.length - 1 || breaks(i + 1) }));
}

/** One to three emoji and nothing else: drawn large, with no bubble. */
export function emojiOnly(s: string): boolean {
  const t = s.replace(/\s/g, '');
  if (!t || t.length > 40 || /[\p{L}\p{N}]/u.test(t.replace(/[0-9#*]\uFE0F?\u20E3/gu, ''))) return false;
  const seg = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(t)].map((g) => g.segment);
  return seg.length <= 3 && seg.every((g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u.test(g));
}

/** Words and links of a message, in order. The page writes text as text, never as markup. */
export function pieces(body: string): { text: string; href?: string }[] {
  const out: { text: string; href?: string }[] = [];
  let at = 0;
  for (const m of body.matchAll(URL_RE)) {
    const url = trimUrl(m[0]);
    if (m.index > at) out.push({ text: body.slice(at, m.index) });
    out.push({ text: url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''), href: url });
    at = m.index + url.length;
  }
  if (at < body.length) out.push({ text: body.slice(at) });
  return out;
}

// ---------- order and search ----------
/** Pinned first (as they were pinned), then newest. */
export const inboxOrder = (a: InboxRow, b: InboxRow): number => Number(b.pinned) - Number(a.pinned) || (b.at ?? 0) - (a.at ?? 0) || a.name.localeCompare(b.name);

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function matches(q: string, ...fields: string[]): boolean {
  const words = fold(q).replace(/^@/, '').split(/\s+/).filter(Boolean);
  const hay = fold(fields.join(' '));
  return words.length > 0 && words.every((w) => hay.includes(w));
}

export const REACTIONS = ['❤️', '🔥', '👏', '😂', '😮', '🙏'] as const;
export const isReaction = (v: unknown): v is string => typeof v === 'string' && (REACTIONS as readonly string[]).includes(v);
export const MAX_PINS = 5;
/** New people a member may write to first in one day. */
export const REQUESTS_A_DAY = 10;
export const FILTERS = ['all', 'unread', 'requests', 'archived'] as const;
export type Filter = (typeof FILTERS)[number];

/** Where the viewer stands with the other person, apart from the conversation. `following` null = following isn't available. */
export interface Relation { conn: 'none' | 'sent' | 'received' | 'connected'; connId: string; following: boolean | null; followsYou: boolean }
