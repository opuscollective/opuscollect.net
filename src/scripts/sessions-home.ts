/**
 * The Sessions page once it is open: the three tabs change in place, rooms are asked for again every 20 seconds while
 * someone is looking (and a moment after Opus hears of a change), and an answer is only drawn when something in it changed. What is drawn is sessions-home-html.ts.
 */
import { confirmSheet } from '@/scripts/confirm-sheet';
import { flip } from '@/scripts/interact/leave';
import { esc } from '@/lib/html';
import { dur, motion } from '@/lib/motion';
import { myZone } from '@/scripts/when';
import { hear } from '@/scripts/session-socket';
import { mountRoom, roomApi, sheet, type Room, type RoomApi } from '@/scripts/session-room';
import type { RoomView } from '@/lib/room-view';
import { liveFor } from '@/lib/session-room';
import { pastListHtml, tabCounts, tabHtml, type HomeView } from '@/lib/sessions-home-html';
import { activeOf, firstPool, poolOf, TABS, tabOf, type Filter, type HomeData, type HomeRoom, type Pool, type Tab } from '@/lib/sessions-home';

const POLL = 20_000;
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error: boolean }) => void }).opusToast?.(t, error ? { error: true } : undefined);
const go = (href: string) => { if (!(window as unknown as { opusGo?: (h: string) => boolean }).opusGo?.(href)) location.href = href; };

/** What the server says after a press: the room as it is now, or (a call Discord alone holds) the way into it. */
export interface Answer { room?: RoomView | null; go?: { url: string; app: string } }
export interface SessionsApi {
  live: boolean; load(): Promise<HomeData>; past(before: number): Promise<{ rooms: HomeRoom[]; more: number | null }>;
  act(id: string, action: string): Promise<Answer>;
  /** The viewer's own room, whole. */
  room(id: string): Promise<RoomView | null>;
  start(body: Record<string, unknown>): Promise<{ href: string; room: RoomView | null; moved?: boolean }>;
  controls: RoomApi;
}
class ActError extends Error { field?: string }
/** Beside the list there is a stage for the viewer's own room; narrower than this the room is a screen of its own. */
const WIDE = '(min-width: 961px)';
/** Start was pressed before Discord was connected: finished once on the way back, never by a link somebody sent. */
const WANTED = 'opus.sessions.start', WANTED_MS = 10 * 60_000;
const ask = async (url: string, body?: object) => {
  const r = await fetch(url, { credentials: 'same-origin', ...(body ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) }).catch(() => { throw new Error('You’re offline. Nothing changed.'); });
  const d = (await r.json().catch(() => ({}))) as { error?: string; field?: string };
  if (!r.ok) { const e = new ActError(d.error || 'Something went wrong. Try again.'); e.field = d.field; throw e; }
  return d;
};
const realApi: SessionsApi = {
  live: true,
  load: () => ask('/api/sessions/home') as unknown as Promise<HomeData>,
  past: (before) => ask('/api/sessions/home?before=' + before) as unknown as Promise<{ rooms: HomeRoom[]; more: number | null }>,
  act: (id, action) => ask('/api/sessions/' + encodeURIComponent(id), { action }) as Promise<Answer>,
  async room(id) { const r = await roomApi.look(id); return r === 'gone' ? null : r; },
  start: (body) => ask('/api/sessions', body) as unknown as ReturnType<SessionsApi['start']>,
  controls: roomApi,
};

export function mountSessions(root: HTMLElement, api: SessionsApi = realApi): { set(d: HomeData): void } {
  const body = root.querySelector<HTMLElement>('[data-body]')!;
  let data: HomeData | null = null, tab: Tab = tabOf(root.dataset.tab), busy = false, last = '';
  try { data = root.dataset.home ? (JSON.parse(root.dataset.home) as HomeData) : null; } catch { /* asked for again below */ }
  let given: RoomView | null = null;
  try { given = root.dataset.view ? (JSON.parse(root.dataset.view) as RoomView) : null; } catch { /* asked for when the stage is put up */ }
  root.removeAttribute('data-home'); root.removeAttribute('data-view');
  const v: HomeView = { now: Date.now(), tz: myZone(), filter: 'all', day: null, focus: null, pool: null, q: '', stage: given };
  const rooms = () => body.querySelectorAll<HTMLElement>('.sh-r, .sh-u, .sh-o');
  const wide = matchMedia(WIDE), mine = () => (data ? activeOf(data.rooms) : null);

  // ---- The stage: the viewer's own room, running. The same element is kept through every redraw, and while another room
  // is being looked at, so nothing in it starts over. It is not put up where it would not be seen.
  let stage: { id: string; el: HTMLElement; room: Room } | null = null;
  const strike = () => { stage?.room.stop(); stage = null; };
  const setStage = () => {
    const here = mine(), slot = body.querySelector<HTMLElement>('[data-stage]');
    if (stage && (stage.id !== here?.id || !wide.matches)) strike();
    if (!here || !slot || !wide.matches) return;
    if (stage) { if (slot !== stage.el) slot.replaceWith(stage.el); return; }
    const box = slot.querySelector<HTMLElement>('.rm__room')!, id = here.id;
    const up = (view: RoomView) => { v.stage = view; stage = { id, el: slot, room: mountRoom(box, view, api.controls, true, () => { strike(); v.stage = null; void load(); }) }; };
    if (v.stage?.id === id) { up(v.stage); return; }
    void api.room(id).then((r) => { if (r && slot.isConnected && !stage) up(r); }).catch(() => undefined);
  };
  const counts = () => { if (!data) return; const n = tabCounts(data); root.querySelectorAll<HTMLElement>('[data-n-of]').forEach((e) => { const c = n[e.dataset.nOf as Tab]; e.hidden = !c; e.textContent = String(c); }); };

  /** `glide`: the same tab again, so what stayed moves to its new place. Otherwise the tab arrives from its own side. */
  const draw = (how: 'glide' | 'left' | 'right' | 'still' = 'glide') => {
    if (!data) return;
    v.now = Date.now(); last = JSON.stringify(data); root.dataset.tab = tab; counts();
    const put = () => {
      const at = document.activeElement, id = body.contains(at) ? at?.closest<HTMLElement>('.sh-r, .sh-u, .sh-o')?.dataset.room : null, sel = at?.matches('[data-act]') ? `[data-act="${(at as HTMLElement).dataset.act}"]` : 'a, button';
      const pick = at?.matches('[data-pool], [data-filter]') ? `[data-pool="${(at as HTMLElement).dataset.pool}"], [data-filter="${(at as HTMLElement).dataset.filter}"]` : '';
      // What is being typed, and what has the focus inside the room, stay exactly as they are.
      const find = body.querySelector<HTMLInputElement>('[data-q]'), typing = !!find && at === find, from = find?.selectionStart ?? null, to = find?.selectionEnd ?? null;
      const inStage = stage && at instanceof HTMLElement && stage.el.contains(at) ? at : null, strip = body.querySelector('.sh-w')?.scrollLeft ?? 0;
      const others = data!.rooms.filter((r) => r.id !== mine()?.id);
      if (!v.pool && poolOf(others, firstPool(others)).length) v.pool = firstPool(others);
      body.innerHTML = tabHtml(tab, data!, v);
      root.toggleAttribute('data-in', tab === 'live' && !!mine());
      const now = body.querySelector<HTMLInputElement>('[data-q]'); if (find && now) { now.replaceWith(find); if (typing) { find.focus({ preventScroll: true }); if (from !== null) find.setSelectionRange(from, to); } }
      setStage();
      inStage?.focus({ preventScroll: true });
      const s = body.querySelector('.sh-w'); if (s) s.scrollLeft = strip;
      if (pick) body.querySelector<HTMLElement>(pick)?.focus({ preventScroll: true });
      if (id) body.querySelector<HTMLElement>(`:is(.sh-r, .sh-u, .sh-o)[data-room="${CSS.escape(id)}"]`)?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
    };
    if (how === 'glide') flip(rooms, put, { key: (e) => e.dataset.room });
    else {
      put();
      if (how !== 'still' && motion() === 'fluid') body.animate([{ opacity: 0, transform: `translateX(${how === 'left' ? -14 : 14}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(240), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
    }
  };
  const load = async (loud = false) => {
    try { const d = await api.load(); if (!root.isConnected) return; const same = JSON.stringify(d) === last; data = d; if (!same || loud) draw(loud ? 'still' : 'glide'); }
    catch (e) { if (loud) toast((e as Error).message, true); }
  };

  const show = (t: Tab, push = true) => {
    if (t === tab) { scrollTo({ top: 0, behavior: motion() === 'fluid' ? 'smooth' : 'auto' }); return; }
    const way = TABS.findIndex((x) => x.key === t) > TABS.findIndex((x) => x.key === tab) ? 'right' : 'left';
    tab = t; v.day = null; v.focus = null;
    root.querySelectorAll<HTMLElement>('[data-go-tab]').forEach((a) => { if (a.dataset.goTab === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    // The tab is part of the address, not a step of its own: Back leaves Sessions.
    if (push && api.live) history.replaceState(history.state, '', t === 'live' ? '/sessions' : '/sessions?tab=' + t);
    draw(way);
  };

  root.addEventListener('click', async (e) => {
    const el = e.target as HTMLElement, t = el.closest<HTMLAnchorElement>('[data-go-tab]');
    if (t) { if ((e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey || (e as MouseEvent).shiftKey || !data) return; e.preventDefault(); show(t.dataset.goTab as Tab); return; }
    const plain = !(e as MouseEvent).metaKey && !(e as MouseEvent).ctrlKey && !(e as MouseEvent).shiftKey;
    const st = el.closest<HTMLAnchorElement>('a[data-start]'); if (st && plain && data) { e.preventDefault(); void start(st); return; }
    const f = el.closest<HTMLElement>('[data-filter]'); if (f) { v.filter = f.dataset.filter as Filter; v.show = undefined; draw(); return; }
    const pool = el.closest<HTMLElement>('[data-pool]'); if (pool) { v.pool = pool.dataset.pool as Pool; v.filter = 'all'; v.show = undefined; draw(); body.querySelector<HTMLElement>(`.sh-pool [data-pool="${v.pool}"]`)?.focus({ preventScroll: true }); return; }
    const show_ = el.closest<HTMLElement>('[data-show]'); if (show_) { v.show = Number(show_.dataset.show); draw('still'); return; }
    // In a Session, another room is looked at beside the list; the viewer stays in their own.
    const row = el.closest<HTMLElement>('.sh-r__a')?.closest<HTMLElement>('[data-room]'), back = el.closest<HTMLElement>('[data-peek]');
    if (back || (row && plain && wide.matches && row.closest('.sh-p__l'))) { e.preventDefault(); const id = back ? '' : row!.dataset.room!; v.focus = id && id !== mine()?.id ? id : null; draw('still'); if (motion() !== 'off') body.querySelector('.sh-p__r')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: dur(200) }); return; }
    const day = el.closest<HTMLElement>('[data-day]'); if (day) { v.day = v.day === day.dataset.day ? null : day.dataset.day!; draw(); body.querySelector<HTMLElement>(`[data-day="${day.dataset.day}"]`)?.focus({ preventScroll: true }); return; }
    if (el.closest('[data-retry]')) { void load(true); return; }
    if (el.closest('[data-cal]')) { void calendar(); return; }
    const more = el.closest<HTMLButtonElement>('[data-more]');
    if (more && data) {
      more.setAttribute('data-busy', '');
      try { const d = await api.past(Number(more.dataset.more)); data.past = [...data.past, ...d.rooms.filter((r) => !data!.past.some((x) => x.id === r.id))]; data.more = d.more; const y = scrollY; body.querySelector('[data-past]')!.innerHTML = pastListHtml(data.past, v); if (d.more) more.dataset.more = String(d.more); else more.parentElement!.remove(); scrollTo(0, y); }
      catch (x) { toast((x as Error).message, true); }
      more.removeAttribute('data-busy'); return;
    }
    const b = el.closest<HTMLButtonElement>('[data-act]'); if (b && !busy) await act(b);
  });

  // The two radio rows answer to the arrow keys, like any set of choices.
  root.addEventListener('keydown', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[role="radio"]'), by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!b || !by) return;
    const all = [...b.parentElement!.querySelectorAll<HTMLElement>('[role="radio"]')]; e.preventDefault(); all[(all.indexOf(b) + by + all.length) % all.length]!.click();
  });
  root.addEventListener('input', (e) => { const q = (e.target as HTMLElement).closest<HTMLInputElement>('[data-q]'); if (!q || (e as InputEvent).isComposing) return; v.q = q.value; v.show = undefined; draw('still'); });

  /** The room the viewer now has a place in: beside the list on a wide screen, a screen of its own on a phone. */
  async function enter(href: string, view: RoomView | null | undefined, call = true) {
    if (api.live && (!wide.matches || !view)) { location.href = href + (call ? '?call=1' : ''); return; }
    if (view) { strike(); v.stage = view; }
    v.focus = null; if (tab !== 'live') { tab = 'live'; root.querySelectorAll<HTMLElement>('[data-go-tab]').forEach((a) => (a.dataset.goTab === 'live' ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'))); }
    await load(true);
    const at = stage as { id: string; room: Room } | null;
    if (view && at?.id === view.id) { if (call) at.room.join(false); } else if (api.live) location.href = href + (call ? '?call=1' : '');
  }
  const connect = (starting: boolean) => { if (starting) try { sessionStorage.setItem(WANTED, String(Date.now())); } catch { /* they press again */ } go('/sessions/connect?next=' + encodeURIComponent(starting ? '/sessions?start=1' : '/sessions' + (tab === 'live' ? '' : '?tab=' + tab))); };

  /** One press: a room with a name, five places and a door people knock on. Everything about it can be changed inside. */
  async function start(b: HTMLElement) {
    if (busy || !data) return;
    const can = root.dataset.start ?? 'go';
    if (can === 'connect' || can === 'server') { connect(true); return; }
    if (can === 'off') { go('/sessions/new'); return; }
    busy = true; b.setAttribute('data-busy', ''); b.setAttribute('aria-disabled', 'true');
    try {
      const d = await api.start({ title: `${data.me.name}’s Session`.slice(0, 80), now: true, where: 'remote', access: 'ask', spots: '4', key: startKey });
      startKey = crypto.randomUUID();
      window.dispatchEvent(new Event('opus:session-changed')); window.dispatchEvent(new Event('opus:me-refresh'));
      await enter(d.href, d.room, !d.moved);
    } catch (x) {
      if ((x as ActError).field === 'discord') { connect(true); return; }
      toast((x as Error).message, true);
    } finally { busy = false; b.removeAttribute('data-busy'); b.removeAttribute('aria-disabled'); }
  }
  // The same press asked twice (a slow line) is one Session.
  let startKey = crypto.randomUUID();

  async function act(b: HTMLButtonElement) {
    const id = b.closest<HTMLElement>('[data-room]')!.dataset.room!, r = data?.rooms.find((x) => x.id === id), what = b.dataset.act!, here = mine();
    if (!r) return;
    const goes = what === 'join' || what === 'enter';
    if (goes && here && here.id !== id && !(await confirmSheet({ title: 'Switch Sessions?', text: `Discord moves you out of ${here.title}.${here.seat === 'host' ? ' Your room closes once it’s empty.' : ''}`, yes: 'Switch', no: 'Stay', danger: false }))) return;
    busy = true; b.setAttribute('data-busy', '');
    try {
      const a = await api.act(id, { ask: 'join', enter: 'join', join: 'accept-invite', accept: 'accept-invite', decline: 'decline-invite' }[what]!);
      window.dispatchEvent(new Event('opus:session-changed')); window.dispatchEvent(new Event('opus:me-refresh'));
      if (a.go) { discord(a.go, r.title); return; }
      if (goes && r.remote && a.room?.role !== 'asked') { await enter(r.href, a.room); return; }
      toast(what === 'decline' ? 'Invitation declined' : what === 'ask' || a.room?.role === 'asked' ? 'Asked. The host will answer.' : 'You’re in');
      await load();
    } catch (x) {
      if ((x as ActError).field === 'discord' && api.live) { connect(false); return; }
      toast((x as Error).message, true); await load();
    } finally { busy = false; b.removeAttribute('data-busy'); }
  }

  /** Into a call only Discord holds. A page can't do the last step, so if no app answered, the browser is offered. */
  function discord(to: { url: string; app: string }, title: string) {
    if (!api.live) { toast('Example only: the Discord app would open here'); return; }
    let left = false; const gone = () => { left = true; };
    addEventListener('blur', gone, { once: true }); document.addEventListener('visibilitychange', gone, { once: true });
    location.href = to.app;
    setTimeout(() => { removeEventListener('blur', gone); document.removeEventListener('visibilitychange', gone); if (!left && root.isConnected) sheet(title, `<div class="sh-cal"><p>Discord didn’t open?</p><a class="btn-app btn-app--block" href="${esc(to.url)}" target="_blank" rel="noopener noreferrer nofollow">Join in your browser</a></div>`); void load(); }, 1500);
  }

  /** Their Sessions in the calendar they already use, by a private address only they are given. */
  async function calendar() {
    type L = { url: string; webcal: string } | null;
    const call = async (m: string) => { const r = await fetch('/api/calendar', { method: m, credentials: 'same-origin' }), d = (await r.json().catch(() => ({}))) as { link?: L; error?: string }; if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.'); return d.link ?? null; };
    let l: L;
    try { l = api.live ? (await call('GET')) ?? (await call('POST')) : { url: 'https://opuscollect.net/calendar/example.ics', webcal: '#' }; } catch (e) { toast((e as Error).message, true); return; }
    if (!l) return;
    const d = sheet('Your calendar', `<div class="sh-cal"><p>Sessions you host or join show up on their own, in your own time.</p><a class="btn-app btn-app--block" href="${esc(l.webcal)}">Add to calendar</a><button class="btn-app btn-app--block btn-app--soft" type="button" data-copy>Copy private link</button><p class="sh-cal__n">Anyone with this link can see your plans.</p><button class="btn-app btn-app--block btn-app--quiet" type="button" data-off>Turn off</button></div>`);
    d.querySelector('[data-copy]')!.addEventListener('click', async () => { try { await navigator.clipboard.writeText(l!.url); toast('Link copied'); } catch { toast('Copying isn’t allowed here', true); } });
    d.querySelector('[data-off]')!.addEventListener('click', async () => { try { if (api.live) await call('DELETE'); d.close(); toast('Calendar link turned off'); } catch (e) { toast((e as Error).message, true); } });
  }

  // The server drew this with the clock of the member's city; the device may be somewhere else.
  if (data) draw('still');
  wide.addEventListener('change', () => { if (root.isConnected && data) draw('still'); });
  if (api.live) {
    const u = new URL(location.href), back = u.searchParams.has('start');
    if (back) { u.searchParams.delete('start'); history.replaceState(history.state, '', u.pathname + u.search); }
    let at = 0; try { at = Number(sessionStorage.getItem(WANTED)) || 0; sessionStorage.removeItem(WANTED); } catch { /* nothing kept */ }
    const b = root.querySelector<HTMLElement>('a[data-start]');
    if (back && b && at > Date.now() - WANTED_MS && root.dataset.start === 'go' && !mine()) void start(b);
  }
  if (api.live) {
    const beat = setInterval(() => { if (!root.isConnected) { clearInterval(beat); return; } if (!document.hidden && !busy) void load(); }, POLL);
    const changed = () => { if (!root.isConnected) { removeEventListener('opus:active-session', changed); return; } const s = (window as unknown as { opusSession?: { id: string } | null }).opusSession, own = mine(); if (!busy && (s?.id ?? '') !== (own?.id ?? '')) void load(); };
    addEventListener('opus:active-session', changed);
    // Heard of a change: asked about once it settles, at slightly different moments for everyone looking, and never more than once in four seconds.
    let due = 0, asked = 0;
    const heard = () => { if (due || document.hidden) return; due = window.setTimeout(() => { due = 0; if (!root.isConnected) return; if (busy) { heard(); return; } asked = Date.now(); void load(); }, Math.max(300 + Math.random() * 900, asked + 4_000 - Date.now())); };
    const ear = hear('home', heard, () => root.isConnected);
    const seen = () => { if (!root.isConnected) { document.removeEventListener('visibilitychange', seen); removeEventListener('online', seen); return; } if (!document.hidden) { ear.back(); heard(); } };
    document.addEventListener('visibilitychange', seen); addEventListener('online', seen);
    addEventListener('opus:going', () => { ear.stop(); clearTimeout(due); }, { once: true });
    addEventListener('opus:going', strike, { once: true });
    // A control in the room was used: the list says the same thing at once.
    const told = () => { if (!root.isConnected) { removeEventListener('opus:session-changed', told); return; } if (!busy) void load(); };
    addEventListener('opus:session-changed', told);
  }
  const tick = setInterval(() => { if (!root.isConnected) { clearInterval(tick); strike(); return; } body.querySelectorAll<HTMLElement>('[data-since]').forEach((e) => { e.textContent = liveFor(Number(e.dataset.since), Date.now()); }); }, 20_000);
  return { set(d) { strike(); v.stage = null; data = d; v.day = null; v.focus = null; v.filter = 'all'; v.pool = null; v.q = ''; draw('still'); } };
}
