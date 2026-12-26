/**
 * The Sessions page once it is open: the three tabs change in place, rooms are asked for again every 20 seconds while
 * someone is looking, and an answer is only drawn when something in it changed. What is drawn is sessions-home-html.ts.
 */
import { confirmSheet } from '@/scripts/confirm-sheet';
import { flip } from '@/scripts/interact/leave';
import { esc } from '@/lib/html';
import { dur, motion } from '@/lib/motion';
import { myZone } from '@/scripts/when';
import { sheet } from '@/scripts/session-room';
import { liveFor } from '@/lib/session-room';
import { pastListHtml, tabCounts, tabHtml, type Form, type HomeView } from '@/lib/sessions-home-html';
import { TABS, tabOf, type Filter, type HomeData, type HomeRoom, type Tab } from '@/lib/sessions-home';

const POLL = 20_000;
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error: boolean }) => void }).opusToast?.(t, error ? { error: true } : undefined);
const go = (href: string) => { if (!(window as unknown as { opusGo?: (h: string) => boolean }).opusGo?.(href)) location.href = href; };

export interface SessionsApi { load(): Promise<HomeData>; past(before: number): Promise<{ rooms: HomeRoom[]; more: number | null }>; act(id: string, action: string): Promise<void>; live: boolean }
class ActError extends Error { field?: string }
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
  act: async (id, action) => { await ask('/api/sessions/' + encodeURIComponent(id), { action }); },
};

export function mountSessions(root: HTMLElement, api: SessionsApi = realApi): { set(d: HomeData): void; form(f: Form): void } {
  const body = root.querySelector<HTMLElement>('[data-body]')!;
  let data: HomeData | null = null, tab: Tab = tabOf(root.dataset.tab), busy = false, last = '';
  try { data = root.dataset.home ? (JSON.parse(root.dataset.home) as HomeData) : null; } catch { /* asked for again below */ }
  root.removeAttribute('data-home');
  const v: HomeView = { now: Date.now(), tz: myZone(), filter: 'all', day: null, form: (root.dataset.form as Form) || 'rooms', focus: null };
  const rooms = () => body.querySelectorAll<HTMLElement>('[data-room]');
  const counts = () => { if (!data) return; const n = tabCounts(data); root.querySelectorAll<HTMLElement>('[data-n-of]').forEach((e) => { const c = n[e.dataset.nOf as Tab]; e.hidden = !c; e.textContent = String(c); }); };

  /** `glide`: the same tab again, so what stayed moves to its new place. Otherwise the tab arrives from its own side. */
  const draw = (how: 'glide' | 'left' | 'right' | 'still' = 'glide') => {
    if (!data) return;
    v.now = Date.now(); last = JSON.stringify(data); root.dataset.tab = tab; counts();
    const put = () => {
      const at = document.activeElement, id = body.contains(at) ? at?.closest<HTMLElement>('[data-room]')?.dataset.room : null, sel = at?.matches('[data-act]') ? `[data-act="${(at as HTMLElement).dataset.act}"]` : 'a, button';
      const lit = body.querySelector<HTMLElement>('.sh-r__light');
      const strip = body.querySelector('.sh-w')?.scrollLeft ?? 0;
      body.innerHTML = tabHtml(tab, data!, v);
      // The same light stays lit: a new element would go dark and come up again.
      const now = body.querySelector<HTMLElement>('.sh-r__light'); if (now && lit?.dataset.of === now.dataset.of) now.replaceWith(lit!);
      const s = body.querySelector('.sh-w'); if (s) s.scrollLeft = strip;
      if (id) body.querySelector<HTMLElement>(`[data-room="${CSS.escape(id)}"]`)?.querySelector<HTMLElement>(sel)?.focus({ preventScroll: true });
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
    tab = t; v.day = null;
    root.querySelectorAll<HTMLElement>('[data-go-tab]').forEach((a) => { if (a.dataset.goTab === t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    // The tab is part of the address, not a step of its own: Back leaves Sessions.
    if (push && api.live) history.replaceState(history.state, '', t === 'live' ? '/sessions' : '/sessions?tab=' + t);
    draw(way);
  };

  root.addEventListener('click', async (e) => {
    const el = e.target as HTMLElement, t = el.closest<HTMLAnchorElement>('[data-go-tab]');
    if (t) { if ((e as MouseEvent).metaKey || (e as MouseEvent).ctrlKey || (e as MouseEvent).shiftKey || !data) return; e.preventDefault(); show(t.dataset.goTab as Tab); return; }
    const f = el.closest<HTMLElement>('[data-filter]'); if (f) { v.filter = f.dataset.filter as Filter; draw(); return; }
    const p = el.closest<HTMLElement>('[data-focus]'); if (p) { v.focus = p.dataset.focus!; draw('still'); root.querySelector('.sh-p__r')?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: dur(200) }); return; }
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

  async function act(b: HTMLButtonElement) {
    const id = b.closest<HTMLElement>('[data-room]')!.dataset.room!, r = data?.rooms.find((x) => x.id === id), what = b.dataset.act!;
    if (!r) return;
    if (what === 'end' && !(await confirmSheet({ title: 'End this Session?', text: 'The call ends for everyone.', yes: 'End Session', no: 'Not now', danger: true }))) return;
    if (what === 'leave' && !(await confirmSheet({ title: 'Leave this Session?', text: 'You step out and your spot goes back.', yes: 'Leave Session', no: 'Not now' }))) return;
    busy = true; b.setAttribute('data-busy', '');
    try {
      await api.act(id, { ask: 'join', join: 'accept-invite', accept: 'accept-invite', decline: 'decline-invite', end: 'cancel', leave: 'leave' }[what]!);
      window.dispatchEvent(new Event('opus:session-changed')); window.dispatchEvent(new Event('opus:me-refresh'));
      if (what === 'join' && api.live) { location.href = r.href + '?call=1'; return; }
      toast({ ask: 'Asked. The host will answer.', join: 'You’re in', accept: 'You’re in', decline: 'Invitation declined', end: 'Session ended', leave: 'You left the Session' }[what]!);
      await load();
    } catch (x) {
      if ((x as ActError).field === 'discord' && api.live) { go('/sessions/connect?next=' + encodeURIComponent('/sessions' + (tab === 'live' ? '' : '?tab=' + tab))); return; }
      toast((x as Error).message, true); await load();
    } finally { busy = false; b.removeAttribute('data-busy'); }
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
  if (api.live) {
    const beat = setInterval(() => { if (!root.isConnected) { clearInterval(beat); return; } if (!document.hidden && !busy) void load(); }, POLL);
    const changed = () => { if (!root.isConnected) { removeEventListener('opus:active-session', changed); return; } const s = (window as unknown as { opusSession?: { id: string } | null }).opusSession, mine = data?.rooms.find((r) => r.state === 'live' && (r.seat === 'host' || r.seat === 'in')); if (!busy && (s?.id ?? '') !== (mine?.id ?? '')) void load(); };
    addEventListener('opus:active-session', changed);
  }
  const tick = setInterval(() => { if (!root.isConnected) { clearInterval(tick); return; } body.querySelectorAll<HTMLElement>('[data-since]').forEach((e) => { e.textContent = liveFor(Number(e.dataset.since), Date.now()); }); }, 20_000);
  return { set(d) { data = d; v.day = null; v.focus = null; v.filter = 'all'; draw('still'); }, form(f) { v.form = f; root.dataset.form = f; draw(); } };
}
