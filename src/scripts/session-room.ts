/**
 * The active Session on screen (markup: src/lib/room-html.ts). It asks the server what is true, draws that, and sends
 * what the person pressed. Nothing here is optimistic: a door shows as locked only once the answer says Discord locked
 * it. The voice is wherever Discord is open (a computer, a phone); this page only runs the room, so any signed-in
 * device is a remote for it.
 *
 * Kept current three ways, each covering for the others: the answer to every press, the room's socket (it says only
 * "look again"), and a check every ten seconds.
 */
import { motion } from '@/lib/motion';
import { clockFor } from '@/lib/clock';
import { yourTime } from '@/lib/when';
import { esc } from '@/lib/html';
import { facePic } from '@/lib/person';
import { roomIcon as ic, type RoomIcon } from '@/lib/room-icons';
import { factsHtml, inCall, keepCall, meInCall, personLine, roomAttrs, roomHtml, stepperHtml } from '@/lib/room-html';
import { ROOM_MAX, ROOM_MIN, liveFor } from '@/lib/session-room';
import type { RoomView } from '@/lib/room-view';
import { SPECIALTIES } from '@/data/specialties';
import { askSheet, confirmSheet } from '@/scripts/confirm-sheet';

export interface Pick { handle: string; name: string; photo: string | null; on?: boolean; line?: string; /** Their public city and its clock, when they show one. */ city?: string | null; tz?: string | null }
type Answer = { room?: RoomView | null; error?: string; field?: string; state?: string; /** The way into a call Opus has no seat in. */ go?: { url: string; app: string }; away?: boolean };
export interface Card { role: string; verified: boolean; tie: 'self' | 'none' | 'sent' | 'received' | 'connected' | 'unavailable' }
/** Where the room gets its answers. The playground passes its own; everything else is the real one. */
export interface RoomApi {
  look(id: string): Promise<RoomView | 'gone' | null>;
  act(id: string, body: Record<string, unknown>): Promise<{ ok: boolean; status: number } & Answer>;
  likely(id: string | null): Promise<Pick[]>;
  find(q: string): Promise<Pick[]>;
  card(id: string, handle: string): Promise<Card | null>;
  connect(handle: string): Promise<{ ok: boolean; error?: string; connected?: boolean }>;
  live: boolean;
}
const json = async (r: Response) => (await r.json().catch(() => ({}))) as Record<string, unknown>;
export const roomApi: RoomApi = {
  live: true,
  async look(id) { const r = await fetch('/api/sessions/' + id, { credentials: 'same-origin' }); if (r.status === 404) return 'gone'; if (!r.ok) return null; const d = await json(r); return d.state === 'gone' ? 'gone' : (d as unknown as RoomView); },
  async act(id, body) { const r = await fetch('/api/sessions/' + id, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, status: r.status, ...((await json(r)) as Answer) }; },
  async likely(id) { const r = await fetch('/api/sessions?people=1' + (id ? '&in=' + encodeURIComponent(id) : ''), { credentials: 'same-origin' }); return r.ok ? (((await json(r)).people as Pick[]) ?? []) : []; },
  async card(id, handle) { const r = await fetch('/api/sessions/' + id + '?person=' + encodeURIComponent(handle), { credentials: 'same-origin' }); return r.ok ? ((await json(r)) as unknown as Card) : null; },
  async connect(handle) { const r = await fetch('/api/connections', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: handle }) }); return { ok: r.ok, ...(await json(r)) }; },
  async find(q) {
    const r = await fetch('/api/people?q=' + encodeURIComponent(q), { credentials: 'same-origin' });
    const all = ((await json(r)).people ?? []) as { handle: string; name: string; specialty: string | null; photo: string | null; self: boolean; city?: string | null; tz?: string | null }[];
    return all.filter((p) => !p.self).map((p) => ({ handle: p.handle, name: p.name, photo: p.photo, line: (p.specialty && (SPECIALTIES as Record<string, { label: string }>)[p.specialty]?.label) || '@' + p.handle, city: p.city, tz: p.tz }));
  },
};
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error: boolean }) => void }).opusToast?.(t, error ? { error: true } : undefined);
export const fluid = () => motion() === 'fluid';

/** A sheet of this page's own, removed when it closes. */
export function sheet(title: string, body: string): HTMLDialogElement {
  const d = document.createElement('dialog');
  d.className = 'sheet rm-sheet'; d.setAttribute('aria-label', title);
  d.innerHTML = `<div class="sheet__head"><h2>${esc(title)}</h2><button class="icon-btn" type="button" data-x aria-label="Close">${ic('x')}</button></div><div class="sheet__body">${body}</div>`;
  d.querySelector('[data-x]')!.addEventListener('click', () => d.close());
  d.addEventListener('close', () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
const row = (act: string, icon: RoomIcon, label: string, o: { danger?: boolean; href?: string; attrs?: string } = {}) =>
  o.href ? `<a class="rm-row" href="${esc(o.href)}">${ic(icon)}${esc(label)}</a>` : `<button class="rm-row${o.danger ? ' is-danger' : ''}" type="button" data-row="${act}" ${o.attrs ?? ''}>${ic(icon)}${esc(label)}</button>`;

/** "London, 3:12 AM", for someone who shows their city and is on another clock: worth knowing before asking them. */
const there = (p: Pick) => { if (!p.tz) return ''; const c = clockFor(Date.now(), p.tz, Intl.DateTimeFormat().resolvedOptions().timeZone); return c.apart ? ` · ${esc(p.city ?? '')} ${esc(c.time)}` : ''; };
/** A row of people to bring in, and a search. `state(handle)` says what the button reads. */
export function picker(box: HTMLElement, api: RoomApi, sid: string | null, tap: (p: Pick, b: HTMLButtonElement) => void, has: (h: string) => boolean): void {
  box.innerHTML = `<label class="rm-find">${ic('find')}<input class="input" type="search" autocomplete="off" placeholder="Search people on Opus" aria-label="Search people on Opus" /></label><ul class="rm-pick" role="list" aria-live="polite"></ul>`;
  const q = box.querySelector('input')!, ul = box.querySelector('ul')!;
  let near: Pick[] | null = null, n = 0, t = 0;
  const draw = (list: Pick[], none: string) => {
    ul.replaceChildren(...list.map((p) => {
      const li = document.createElement('li'); const on = has(p.handle);
      li.innerHTML = `<span class="rm-pick__f${p.on ? ' is-on' : ''}">${facePic(p.photo)}</span><span class="rm-pick__t"><b>${esc(p.name)}</b><small>${esc(p.line ?? (p.on ? 'Online' : '@' + p.handle))}${there(p)}</small></span><button class="btn-app btn-app--sm btn-app--soft" type="button" aria-label="Invite ${esc(p.name)}"${on ? ' disabled' : ''}>${on ? 'Invited' : 'Invite'}</button>`;
      const b = li.querySelector('button')!; b.addEventListener('click', () => tap(p, b)); return li;
    }));
    if (!list.length) ul.innerHTML = `<li class="rm-pick__none">${none}</li>`;
  };
  const run = async () => {
    const mine = ++n, term = q.value.trim();
    if (term.length < 2) { near ??= await api.likely(sid).catch(() => []); if (mine === n) draw(near, 'Type a name to find someone on Opus.'); return; }
    const found = await api.find(term).catch(() => []); if (mine === n) draw(found, 'Nobody by that name on Opus.');
  };
  q.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(run, 160); });
  q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); ul.querySelector<HTMLButtonElement>('button:not([disabled])')?.click(); } });
  void run();
}

/** − 5 + for a number of people. `set` may refuse: then the number goes back to what is true. */
export function wireStepper(box: HTMLElement, from: number, min: number, max: number, changed: (n: number) => void): { put(n: number): void } {
  let n = from; const out = box.querySelector('output')!;
  const put = (x: number) => { n = x; out.textContent = String(n); box.querySelector<HTMLButtonElement>('[data-by="-1"]')!.disabled = n <= min; box.querySelector<HTMLButtonElement>('[data-by="1"]')!.disabled = n >= max; };
  box.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-by]'); if (b) { const x = Math.min(max, Math.max(min, n + Number(b.dataset.by))); if (x !== n) { put(x); changed(x); } } });
  return { put };
}

export interface Room { view(): RoomView; join(trusted: boolean): void; stop(): void; put(v: RoomView): void }

/**
 * Runs `box` (`.rm__room`) as the room. With `draw`, it draws it first; without, the server already did. `gone`: the room
 * stands inside another page (Sessions), which decides what happens when it is no longer this member's to see.
 */
export function mountRoom(box: HTMLElement, start: RoomView, api: RoomApi = roomApi, draw = false, gone?: () => void): Room {
  const away = gone ?? (() => { location.href = '/sessions'; });
  let v = start, sig = '', stopped = false, open: { d: HTMLDialogElement; again: () => void } | null = null;
  const timers: number[] = [];
  const page = box.closest<HTMLElement>('.rm') ?? box;
  const key = (x: RoomView) => JSON.stringify({ ...x, callKnown: undefined, join: x.join && { ...x.join } });

  // The Session's time on this person's own clock, said only when it reads differently.
  const yours = () => box.querySelectorAll<HTMLElement>('[data-yours]').forEach((e) => { const t = yourTime(Number(e.dataset.start), Number(e.dataset.end) || null, e.dataset.tz!, Intl.DateTimeFormat().resolvedOptions().timeZone); e.textContent = t ? `Your time ${t}` : ''; e.hidden = !t; });
  const paint = () => {
    const had = new Set([...box.querySelectorAll<HTMLElement>('[data-key]')].map((e) => e.dataset.key));
    const at = document.activeElement instanceof HTMLElement && box.contains(document.activeElement) ? document.activeElement.dataset.focus : undefined;
    const web = !box.querySelector<HTMLElement>('[data-web]')?.hidden && !!box.querySelector('[data-web]');
    box.innerHTML = roomHtml(v, Date.now()); yours();
    for (const a of ['data-inside', 'data-session', 'data-state', 'data-seat', 'data-door']) page.removeAttribute(a);
    for (const [k, x] of Object.entries(roomAttrs(v))) page.setAttribute(k, x);
    if (web) box.querySelector('[data-web]')?.removeAttribute('hidden');
    // Only what just arrived comes in; everyone already here stays exactly where they were.
    if (had.size) box.querySelectorAll<HTMLElement>('[data-key]').forEach((e) => { if (!had.has(e.dataset.key)) e.classList.add('is-new'); });
    if (at) box.querySelector<HTMLElement>(`[data-focus="${CSS.escape(at)}"]`)?.focus({ preventScroll: true });
    if (gone) return;
    document.title = v.title + ' · Opus Collective';
    // The phone bar still names the start screen when the room opened in its place; the room says its own name.
    const bar = document.querySelector<HTMLElement>('[data-mtop-title]'); if (bar && bar.textContent !== v.title) { bar.textContent = v.title; bar.classList.add('is-quiet'); }
  };
  const put = (next: RoomView) => {
    const was = v; v = keepCall(next, v);
    const s = key(v); if (s === sig) return; sig = s;
    paint();
    if (was.state !== v.state && (v.state === 'ended' || v.state === 'canceled')) { open?.d.close(); if (was.state === 'live') toast('Session ended'); window.dispatchEvent(new Event('opus:session-changed')); }
    if (open?.d.isConnected) open.again();
  };
  sig = key(v);
  if (draw) paint(); else yours();

  let looking = false;
  const look = async () => {
    if (stopped || document.hidden || looking) return;
    looking = true;
    try { const r = await api.look(v.id); if (r === 'gone') { away(); return; } if (r && !stopped && !acting) put(r); } catch { /* offline: what is shown stays, and it asks again */ } finally { looking = false; }
  };
  let acting = 0;
  /** What Discord confirmed of the last control, when the answer says. */
  let last: { away?: boolean; shut?: boolean; closed?: boolean; go?: { url: string; app: string } } = {};
  const act = async (body: Record<string, unknown>, b?: HTMLElement | null): Promise<boolean> => {
    if (b?.hasAttribute('data-busy')) return false;
    b?.setAttribute('data-busy', ''); acting++;
    try {
      const r = await api.act(v.id, body); last = r as typeof last;
      if (!r.ok && r.field === 'discord') { location.href = '/sessions/connect?next=' + encodeURIComponent(v.href); return false; }
      if (r.room) put(r.room);
      if (!r.ok) { toast(r.error || 'Something went wrong. Try again.', true); return false; }
      window.dispatchEvent(new Event('opus:session-changed'));
      if (r.room === null) { away(); return true; }
      return true;
    } catch { toast('You’re offline. Nothing was changed.', true); return false; }
    finally { acting--; b?.removeAttribute('data-busy'); if (!acting && !stopped) timers.push(window.setTimeout(look, 1200)); }
  };

  // ---- Into the call: the Discord app opens on the room itself. A website cannot do the last step, so if no app
  // answered, the room stays and offers the browser instead of leaving by itself.
  let pulling = 0;
  const pull = () => {
    if (pulling || v.state !== 'live') return;
    let n = 0;
    pulling = window.setInterval(async () => {
      const r = await api.act(v.id, { action: 'pull' }).catch(() => null);
      if (++n >= 15 || stopped || (r?.state && r.state !== 'no')) { clearInterval(pulling); pulling = 0; }
    }, 4000);
  };
  const open_ = (to: { url: string; app: string | null }, trusted: boolean) => {
    if (!api.live) { toast('Example only: the Discord app would open here'); return; }
    if (!to.app) { if (trusted) window.open(to.url, '_blank', 'noopener'); return; }
    let left = false; const gone = () => { left = true; };
    addEventListener('blur', gone, { once: true }); document.addEventListener('visibilitychange', gone, { once: true });
    location.href = to.app;
    window.setTimeout(() => {
      removeEventListener('blur', gone); document.removeEventListener('visibilitychange', gone);
      if (left || meInCall(v)) return;
      const w = box.querySelector<HTMLElement>('[data-web]'), a = w?.querySelector<HTMLAnchorElement>('[data-web-to]'); if (a) a.href = to.url;
      w?.removeAttribute('hidden'); void look();
    }, 1500);
  };
  const join = (trusted: boolean) => { if (!v.join) return; if (api.live) pull(); open_(v.join, trusted); };

  // ---- Sheets
  /** Who they are and what this member can do with them. What needs asking the server fills in a moment later. */
  const about = (d: HTMLDialogElement, p: { handle: string; name: string; photo: string | null }, line: string) => {
    const box = d.querySelector<HTMLElement>('[data-card]')!;
    box.innerHTML = `<div class="rm-card">${facePic(p.photo)}<p data-role>${esc(line)}</p></div>${p.handle ? `<div class="rm-card__a"><a class="btn-app btn-app--soft" href="/${esc(p.handle)}">View profile</a><button class="btn-app btn-app--soft" type="button" data-message-handle="${esc(p.handle)}">Message</button><button class="btn-app" type="button" data-tie hidden>Connect</button></div>` : ''}`;
    if (!p.handle) return;
    const b = box.querySelector<HTMLButtonElement>('[data-tie]')!;
    b.addEventListener('click', async () => {
      if (b.hasAttribute('data-busy')) return; b.setAttribute('data-busy', '');
      const r = await api.connect(p.handle).catch(() => ({ ok: false, error: 'You’re offline. Nothing was sent.', connected: false }));
      b.removeAttribute('data-busy');
      if (!r.ok) { toast(r.error || 'Something went wrong. Try again.', true); return; }
      b.textContent = r.connected ? 'Connected' : 'Requested'; b.disabled = true;
    });
    void api.card(v.id, p.handle).then((c) => {
      if (!c || !d.isConnected) return;
      box.querySelector('[data-role]')!.textContent = [c.role, line].filter(Boolean).join(' · ');
      if (c.tie === 'none' || c.tie === 'received') { b.textContent = c.tie === 'received' ? 'Accept request' : 'Connect'; b.hidden = false; }
      else if (c.tie === 'sent') { b.textContent = 'Requested'; b.disabled = true; b.hidden = false; }
    }).catch(() => undefined);
  };
  const person = (id: string) => {
    const p = v.people.find((x) => x.id === id); if (!p) return;
    const f = p.name.split(' ')[0]!;
    const rows = () => {
      const x = v.people.find((y) => y.id === id); if (!x || v.role !== 'host') return '';
      return (x.call ? row(x.hushed ? 'unmute' : 'mute', x.hushed ? 'mic' : 'micOff', x.hushed ? 'Unmute' : 'Mute for everyone') : '') + row('host', 'crown', 'Make host') + row('remove', 'out', 'Remove from Session', { danger: true });
    };
    const d = sheet(p.name, `<div data-card></div><div class="rm-rows">${rows()}</div>`);
    about(d, p, personLine(v, p));
    open = { d, again: () => { if (!v.people.some((y) => y.id === id)) d.close(); else d.querySelector('.rm-rows')!.innerHTML = rows(); } };
    d.addEventListener('click', async (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-row]'); if (!b) return;
      const what = b.dataset.row;
      if (what === 'mute' || what === 'unmute') { if (await act({ action: what, userId: id }, b)) d.close(); return; }
      d.close();
      if (what === 'host' && (await confirmSheet({ title: `Make ${f} the host?`, text: `${f} gets the controls on every device. You stay in the Session.`, yes: 'Make host', no: 'Not now', danger: false })) && (await act({ action: 'host', userId: id }))) toast(`${f} is the host now`);
      if (what === 'remove' && (await confirmSheet({ title: `Remove ${f}?`, text: 'They leave the Session and the call, and can’t come back in unless you invite them.', yes: 'Remove', no: 'Not now' })) && (await act({ action: 'remove', userId: id }))) {
        if (last.away === false) toast(`${f} is out of the Session, but Discord didn’t take them out of the call. The Opus bot may need Move Members.`, true);
        else if (last.shut === false) toast(`${f} was removed, but could come back into the call. Lock the room to keep it closed.`, true);
        else toast(`${f} was removed`);
      }
    });
  };
  const guest = (key: string) => {
    const g = v.guests.find((x) => 'g-' + (x.id || x.handle || x.name) === key); if (!g) return;
    const id = g.id, d = sheet(g.name, `<div data-card></div><div class="rm-rows">${id && v.role === 'host' ? row(g.hushed ? 'unmute' : 'mute', g.hushed ? 'mic' : 'micOff', g.hushed ? 'Unmute' : 'Mute for everyone') + row('remove', 'out', 'Remove from call', { danger: true }) : ''}</div>`);
    about(d, g, g.handle ? '' : 'In the call from Discord. Not on Opus.');
    d.addEventListener('click', async (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-row]'); if (b && (await act({ action: b.dataset.row, guest: id }, b))) d.close(); });
  };
  const invitee = (id: string) => {
    const p = v.invited.find((x) => x.id === id); if (!p) return;
    const d = sheet(p.name, `<p>Invited. Not in yet.</p><div class="rm-rows">${row('message', 'chat', 'Message', { attrs: `data-message-handle="${esc(p.handle)}"` })}${row('uninvite', 'x', 'Take back the invite', { danger: true })}</div>`);
    d.addEventListener('click', async (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-row]'); if (!b) return; if (b.dataset.row !== 'uninvite' || (await act({ action: 'uninvite', userId: id }, b))) d.close(); });
  };
  const copy = async () => { const url = location.origin + v.href; try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { void askSheet({ title: 'Copy the link', label: 'Link', value: url, yes: 'Done', readonly: true }); } };
  const invite = () => {
    const d = sheet('Invite', `<div data-pick></div><div class="rm-rows rm-rows--foot">${row('copy', 'link', v.private ? 'Copy link (works for invited people)' : 'Copy link')}</div>`), sent = new Set(v.invited.map((p) => p.handle).concat(v.people.map((p) => p.handle)));
    picker(d.querySelector('[data-pick]')!, api, v.id, async (p, b) => { if (await act({ action: 'invite', userId: p.handle }, b)) { sent.add(p.handle); b.textContent = 'Invited'; b.disabled = true; } }, (h) => sent.has(h));
    d.querySelector('[data-row="copy"]')!.addEventListener('click', () => void copy());
  };
  const size = () => {
    const min = Math.max(ROOM_MIN, v.count);
    const d = sheet('Room size', `<p>You and everyone you let in.${v.own ? ' Discord holds the same number.' : ''}</p>${stepperHtml(v.capacity, min, ROOM_MAX)}`);
    // Sent once the number has settled, and put back if Discord didn't take it.
    let t = 0, want = v.capacity; const st = wireStepper(d.querySelector('.rm-step')!, v.capacity, min, ROOM_MAX, (n) => { want = n; clearTimeout(t); t = window.setTimeout(send, 600); });
    const send = async () => { clearTimeout(t); t = 0; if (want === v.capacity) return; const n = want; const ok = await act({ action: 'capacity', people: n }, d.querySelector<HTMLElement>('.rm-step')); if (!ok) { want = v.capacity; st.put(v.capacity); } else if (want !== n) void send(); };
    d.addEventListener('close', () => { if (t) void send(); });
  };
  const more = () => {
    const host = v.role === 'host';
    const d = sheet(v.title, `<div class="rm-rows">${host ? row('rename', 'pencil', 'Rename') : ''}${(host ? row('describe', 'chat', v.note ? 'Edit description' : 'Add a description') : '') + row('copy', 'link', 'Copy link')}${v.sound ? row('', 'sound', 'Open ' + v.sound.title, { href: v.sound.href }) : ''}${host ? '' : row('report', 'flag', 'Report', { attrs: `data-report-kind="session" data-report-id="${esc(v.id)}" data-report-name="this session"` })}</div>${factsHtml(v)}`);
    d.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-row]'); if (!b) return; d.close(); if (b.dataset.row === 'rename') void rename(); if (b.dataset.row === 'describe') void describe(); if (b.dataset.row === 'copy') void copy(); });
  };
  const rename = async () => {
    const to = await askSheet({ title: 'Rename', label: 'Session name', yes: 'Save', value: v.title, maxLength: 80, required: true });
    if (to && to !== v.title) await act({ action: 'rename', title: to }, box.querySelector<HTMLElement>('[data-do="rename"]'));
  };
  const describe = async () => {
    const to = await askSheet({ title: 'Description', label: 'What you’re working on', yes: 'Save', value: v.note, maxLength: 600 });
    if (to !== null && to !== v.note) await act({ action: 'describe', note: to });
  };
  const end = async () => {
    const live = v.state === 'live', n = inCall(v);
    if (await confirmSheet({ title: live ? 'End this Session?' : 'Cancel this Session?', text: live ? (n > 1 ? `The call ends for all ${n} people and the room is cleared away.` : 'The call ends and the room is cleared away.') : 'People who asked or were invited will see that it was canceled.', yes: live ? 'End Session' : 'Cancel Session', no: 'Not now' })) { if ((await act({ action: 'cancel' }, box.querySelector<HTMLElement>('[data-do="end"]'))) && last.closed === false) toast('The Session is over on Opus. Discord hasn’t closed the call yet, so Opus will keep trying.', true); }
  };
  const leave = async () => {
    if (!(await confirmSheet({ title: 'Leave this Session?', text: meInCall(v) ? 'You leave the call in Discord too, and your spot opens up.' : 'Your spot opens up.', yes: 'Leave', no: 'Stay' }))) return;
    if ((await act({ action: 'leave' }, box.querySelector<HTMLElement>('[data-do="leave"]'))) && last.away === false) toast('Your spot is open again, but Discord still has you in the call. Leave it there too.', true);
  };

  const press = async (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-do]'); if (!b || !box.contains(b)) return;
    const what = b.dataset.do!, user = b.dataset.user ?? '';
    if (what === 'join') { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); join(e.isTrusted); return; }
    if (what === 'person') { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); person(user); return; }
    if (what === 'guest') guest(b.dataset.guest ?? '');
    else if (what === 'invitee') invitee(user);
    else if (what === 'invite') invite();
    else if (what === 'size') size();
    else if (what === 'more') more();
    else if (what === 'copy') void copy();
    else if (what === 'rename') void rename();
    else if (what === 'end') void end();
    else if (what === 'leave') void leave();
    else if (what === 'lock' || what === 'unlock') void act({ action: what }, b);
    else if (what === 'accept' || what === 'decline') void act({ action: what, userId: user }, b);
    else if (what === 'ask') void act({ action: 'join' }, b);
    // Walking in: a seat when it is a Session on Opus, the way in when Discord alone holds it. A door that closed meanwhile asks the host instead.
    else if (what === 'enter') { if (await act({ action: 'join' }, b)) { if (last.go) open_(last.go, false); else if (v.role === 'in') { if (v.needs) location.href = '/sessions/connect?next=' + encodeURIComponent(v.href); else join(false); } } }
    else if (what === 'withdraw') void act({ action: 'leave' }, b);
    else if (what === 'decline-invite') void act({ action: what }, b);
    // Saying yes to a live Session goes straight in.
    else if (what === 'accept-invite') { if ((await act({ action: what }, b)) && v.state === 'live' && v.remote) { if (v.needs) location.href = '/sessions/connect?next=' + encodeURIComponent(v.href); else join(false); } }
  };
  box.addEventListener('click', press);

  const every = (f: () => void, ms: number) => timers.push(window.setInterval(f, ms));
  let slow = 0;
  if (v.state === 'live' || v.state === 'soon') every(() => { if (v.state === 'live' || (v.state === 'soon' && ++slow % 3 === 0)) void look(); }, 10_000);
  every(() => { const s = box.querySelector<HTMLElement>('[data-live-since]'); if (s) s.textContent = liveFor(Number(s.dataset.liveSince), Date.now()); }, 30_000);
  const seen = () => { if (!document.hidden && (v.state === 'live' || v.state === 'soon')) void look(); };
  document.addEventListener('visibilitychange', seen);
  let ws: WebSocket | null = null, tries = 0;
  const listen = () => {
    if (stopped || v.state !== 'live' || !v.remote || !v.signedIn || tries++ > 6) return;
    let up = 0, soon = 0;
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/api/sessions/socket?id=' + encodeURIComponent(v.id)); } catch { return; }
    const me = ws, ping = window.setInterval(() => { if (me.readyState === 1) me.send('ping'); }, 30_000);
    me.addEventListener('open', () => { up = Date.now(); });
    me.addEventListener('message', (e) => { if (e.data === 'v') { clearTimeout(soon); soon = window.setTimeout(look, 250); } });
    // Asked for again after a pause that grows; the count starts over once a connection has held for a minute.
    me.addEventListener('close', (e) => { clearInterval(ping); if (ws === me) ws = null; if (e.code === 4000 || stopped) return; if (up && Date.now() - up > 60_000) tries = 0; window.setTimeout(listen, 5_000 + Math.random() * 5_000 + 15_000 * tries); });
  };
  const back = () => { if (!ws) { tries = 0; listen(); } void look(); };
  addEventListener('online', back);
  if (api.live) listen();
  return { view: () => v, join, put, stop() { stopped = true; timers.forEach((t) => { clearInterval(t); clearTimeout(t); }); clearInterval(pulling); ws?.close(); box.removeEventListener('click', press); document.removeEventListener('visibilitychange', seen); removeEventListener('online', back); } };
}
