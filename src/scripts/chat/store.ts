/**
 * The live side of Messages, one per open tab, in the shell (it outlives the page, so moving around Opus never drops
 * the connection). It holds the one socket to the chat room, the Global conversation, who I am in chat, and the
 * unread numbers. It draws nothing: the page (page.ts) and the navigation listen to it.
 *
 * The server decides everything that matters (the cooldown, the rules, who may write to whom).
 */
import { waitFor } from '@/lib/interact';
import type { Who } from '@/lib/chat';

export interface GMsg { id: number; body: string; at: number; author: Who }
export interface ChatMe { handle?: string | null; mod?: boolean; blocker?: null | 'verify' | 'profile'; restriction?: { kind: string; until: number | null } | null; blocked?: string[]; live?: boolean }
export interface Unread { dm: number; group: number; messageRequests: number; notifications: number }
interface Events { global: { kind: 'reset' | 'add' | 'cut' }; dm: { id: string }; grp: { id: string }; link: { up: boolean; tries?: number; at?: number }; me: ChatMe; counts: Unread; tick: null }
type Name = keyof Events;
export class ApiError extends Error { constructor(m: string, readonly status: number, readonly data: Record<string, unknown>) { super(m); } }

export async function api<T>(url: string, body?: unknown): Promise<T> {
  let r: Response;
  try { r = await fetch(url, { credentials: 'same-origin', headers: { 'content-type': 'application/json' }, ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }) }); }
  catch { throw new ApiError(navigator.onLine === false ? 'You’re offline.' : 'Couldn’t reach Opus.', 0, {}); }
  const j = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new ApiError(j.error || 'Something went wrong. Try again.', r.status, j as Record<string, unknown>);
  return j;
}
export const newCid = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

const local = { get: (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, set: (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } } };
/** Unsent words, per account: two people sharing a browser share conversation ids, never drafts. */
export const drafts = (uid: string) => { const at = (key: string) => `opus.msg.draft.${uid}.${key}`; return { get: (key: string) => (uid ? local.get(at(key)) : ''), set: (key: string, v: string) => { if (uid) local.set(at(key), v); } }; };
/** Global is one public room: what I've seen of it and whether it is muted stay on this device and never touch the badge. */
export const globalSeen = { at: () => Number(local.get('opus.global.read')) || 0, mark: (at: number) => { if (at > globalSeen.at()) local.set('opus.global.read', String(at)); }, muted: () => local.get('opus.global.muted') === '1', mute: (on: boolean) => local.set('opus.global.muted', on ? '1' : '') };

function create() {
  const signedIn = () => document.cookie.split('; ').includes('opus_in=1');
  const subs = new Map<Name, Set<(v: never) => void>>();
  const on = <K extends Name>(n: K, f: (v: Events[K]) => void) => { const s = subs.get(n) ?? subs.set(n, new Set()).get(n)!; s.add(f as never); return () => { s.delete(f as never); }; };
  const emit = <K extends Name>(n: K, v: Events[K]) => { for (const f of [...(subs.get(n) ?? [])]) (f as (x: Events[K]) => void)(v); };

  const st = {
    me: {} as ChatMe, blocked: new Set<string>(), global: [] as GMsg[], globalReady: false, globalMore: true,
    unread: { dm: 0, group: 0, messageRequests: 0, notifications: 0 } as Unread, up: false, cooldownUntil: 0,
  };

  // ---------- Global ----------
  const put = (m: GMsg) => {
    if (st.blocked.has(m.author.handle) || st.global.some((x) => x.id === m.id)) return false;
    let i = st.global.length;
    while (i && st.global[i - 1].id > m.id) i--;
    st.global.splice(i, 0, m);
    return true;
  };
  let loading: Promise<void> | null = null;
  /** The latest page, once; after that only what is new. */
  const loadGlobal = (): Promise<void> => (loading ??= api<{ messages: GMsg[]; more: boolean }>('/api/chat/history').then((r) => {
    const first = !st.globalReady;
    // Away long enough to miss more than a page: start again rather than leave a hole in the middle.
    if (!first && r.messages.length && st.global.length && r.messages[0].id > st.global[st.global.length - 1].id) { st.global = []; st.globalMore = true; }
    const any = r.messages.map(put).some(Boolean);
    if (first) st.globalMore = r.more !== false && r.messages.length > 0;
    st.globalReady = true;
    if (first || any) emit('global', { kind: first ? 'reset' : 'add' });
  }).finally(() => { loading = null; }));
  const olderGlobal = async () => {
    if (!st.global.length || !st.globalMore) return;
    const r = await api<{ messages: GMsg[]; more: boolean }>('/api/chat/history?before=' + st.global[0].id);
    r.messages.forEach(put);
    st.globalMore = r.more && r.messages.length > 0;
    emit('global', { kind: 'add' });
  };

  const acks = new Map<string, { ok: () => void; no: (e: ApiError) => void; timer: number }>();
  const cool = (s: number) => { st.cooldownUntil = Date.now() + s * 1000; emit('tick', null); };
  const settle = (cid: string, err?: string, retry?: number) => {
    const a = acks.get(cid);
    if (!a) return;
    clearTimeout(a.timer); acks.delete(cid);
    if (retry) cool(retry); else if (!err) cool(5);
    if (err) a.no(new ApiError(err, retry ? 429 : 400, {})); else a.ok();
  };
  const sendGlobal = (body: string): Promise<void> => new Promise((ok, no) => {
    const cid = newCid();
    acks.set(cid, { ok, no, timer: window.setTimeout(() => settle(cid, 'Couldn’t send. Check your connection and try again.'), 10_000) });
    if (ws && st.up) ws.send(JSON.stringify({ t: 'send', body, cid }));
    else api('/api/chat/messages', { body, cid }).then(() => { settle(cid); void loadGlobal(); }, (e: ApiError) => settle(cid, e.message, Number(e.data.retryAfter) || undefined));
  });

  // ---------- me and the numbers ----------
  const loadMe = async () => {
    if (!signedIn()) return;
    try {
      const r = await api<ChatMe>('/api/chat/me');
      st.me = r;
      const was = st.blocked.size;
      st.blocked = new Set(r.blocked ?? []);
      if (st.blocked.size !== was) { st.global = st.global.filter((m) => !st.blocked.has(m.author.handle)); emit('global', { kind: 'cut' }); }
      emit('me', st.me);
    } catch { /* the next answer will do */ }
  };
  let asking = 0;
  /** The numbers everywhere (side bar, tab bar, top bar) come from one answer: ask for it once, however many events arrive together. */
  const refreshCounts = () => { clearTimeout(asking); asking = window.setTimeout(() => window.dispatchEvent(new Event('opus:me-refresh')), 250); };
  document.addEventListener('opus:counts', (e) => { st.unread = { ...st.unread, ...(e as CustomEvent<Partial<Unread>>).detail }; emit('counts', st.unread); });

  // ---------- the socket ----------
  let ws: WebSocket | null = null, tries = 0, again = 0, poll = 0, ever = false;
  const link = (up: boolean) => { if (st.up !== up) { st.up = up; emit('link', { up }); } };
  function connect() {
    if (ws || !signedIn() || st.me.live === false) return;
    let sock: WebSocket;
    try { sock = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/chat/socket'); } catch { return retry(); }
    ws = sock;
    let ping = 0;
    sock.addEventListener('open', () => {
      tries = 0; link(true); clearInterval(poll); poll = 0;
      ping = window.setInterval(() => { try { sock.send('ping'); } catch { /* closing */ } }, 30_000);
      // Back after a drop: catch up on whatever was missed.
      if (ever) { if (st.globalReady) void loadGlobal().catch(() => undefined); refreshCounts(); emit('dm', { id: '' }); emit('grp', { id: '' }); }
      ever = true;
    });
    sock.addEventListener('message', (e) => {
      if (e.data === 'pong') return;
      let m: Record<string, unknown> & { t?: string };
      try { m = JSON.parse(String(e.data)); } catch { return; }
      if (m.t === 'hello') { st.me = { ...st.me, ...(m.me as ChatMe) }; if (Number(m.cooldown) > 0) cool(Number(m.cooldown)); emit('me', st.me); }
      else if (m.t === 'msg') { if (st.globalReady && put(m.m as GMsg)) emit('global', { kind: 'add' }); }
      else if (m.t === 'remove') { const ids = new Set(m.ids as number[]); st.global = st.global.filter((x) => !ids.has(x.id)); emit('global', { kind: 'cut' }); }
      else if (m.t === 'ack') settle(String(m.cid));
      else if (m.t === 'error') { settle(String(m.cid), String(m.error || 'Couldn’t send.'), Number(m.retryAfter) || undefined); if (m.code === 'timeout' || m.code === 'banned') void loadMe(); }
      else if (m.t === 'nudge') { if (m.kind === 'alert') { window.dispatchEvent(new CustomEvent('opus:alert', { detail: m.alert })); return; } if (m.kind === 'dm') emit('dm', { id: String(m.conversation ?? '') }); else if (m.kind === 'group') emit('grp', { id: String(m.clan ?? '') }); refreshCounts(); }
    });
    sock.addEventListener('close', (e) => {
      clearInterval(ping);
      ws = null; if (e.code !== 4000) link(false);
      for (const k of [...acks.keys()]) settle(k, 'Couldn’t send. Check your connection and try again.');
      startPolling();
      // 4000: this member has too many tabs open; this one keeps asking instead.
      if (e.code !== 4000) retry();
    });
  }
  function retry() {
    clearTimeout(again);
    const ms = waitFor(tries++) * (0.7 + Math.random() * 0.6);
    emit('link', { up: false, tries, at: Date.now() + ms }); // Messages counts down to it
    again = window.setTimeout(() => { if (document.visibilityState === 'visible') connect(); }, ms);
  }
  function startPolling() {
    if (poll) return;
    poll = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (st.globalReady && subs.get('global')?.size) void loadGlobal().catch(() => undefined);
      emit('dm', { id: '' }); emit('grp', { id: '' });
    }, 20_000);
  }
  const wake = () => { if (document.visibilityState !== 'visible' || !signedIn() || ws) return; tries = 0; clearTimeout(again); connect(); };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('opus:reconnect', wake);
  window.addEventListener('online', wake);

  if (signedIn()) {
    void loadMe();
    const idle = (window as unknown as { requestIdleCallback?: (f: () => void) => void }).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 600));
    idle(connect);
  }
  return { st, on, emit, loadGlobal, olderGlobal, sendGlobal, loadMe, refreshCounts, connect, /** Set by the Messages page while it is showing: goes to a conversation without leaving the page. */ route: null as null | ((href: string) => boolean) };
}

export type ChatStore = ReturnType<typeof create>;
declare global { interface Window { opusChat?: ChatStore; opusGo?: (href: string, o?: { replace?: boolean }) => boolean } }
/** One per tab, whichever file asks first. */
export const chat = (): ChatStore => (window.opusChat ??= create());

const go = (href: string) => { if (!window.opusChat?.route?.(href) && !window.opusGo?.(href)) location.href = href; };
/** Opens the conversation with a member: the page itself when it is showing, else the page's address. */
export async function messageMember(handle: string, btn?: HTMLElement | null) {
  btn?.setAttribute('data-busy', '');
  try {
    const { id } = await api<{ id: string }>('/api/messages', { to: handle });
    go('/messages/' + encodeURIComponent(id));
  } catch (e) { (window as unknown as { opusToast?: (t: string, o?: object) => void }).opusToast?.((e as Error).message, { error: true }); }
  finally { btn?.removeAttribute('data-busy'); }
}

/** The doors to Messages anywhere on Opus: `data-message-handle` on a person, and old `?messages=` addresses. */
export function wireDoors() {
  if ((window as { __chatDoors?: boolean }).__chatDoors) return;
  (window as { __chatDoors?: boolean }).__chatDoors = true;
  document.addEventListener('click', (e) => {
    const b = (e.target as Element | null)?.closest<HTMLElement>('[data-message-handle]');
    if (!b || e.defaultPrevented) return;
    e.preventDefault();
    void messageMember(b.dataset.messageHandle!, b);
  });
  const old = () => {
    const ask = new URLSearchParams(location.search).get('messages');
    if (ask) go(ask === 'global' ? '/messages/global' : '/messages');
  };
  old();
}
