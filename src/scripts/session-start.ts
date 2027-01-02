/**
 * The start screen (StartSession.astro) and its one moment: Start Session becomes the room in place. The press answers
 * at once (the lights come up, the button says what is happening), and the same picture and name travel into the room
 * the moment the server has made it. No page load in between, and nothing waits for the animation.
 */
import { dur } from '@/lib/motion';
import { keepForm } from '@/scripts/interact/drafts';
import { flip } from '@/scripts/interact/leave';
import { localDay } from '@/lib/booking-time';
import { esc } from '@/lib/html';
import { clockText, dayName } from '@/lib/when';
import { roomIcon as ic } from '@/lib/room-icons';
import { inviteeHtml, nameSize } from '@/lib/room-html';
import { ROOM_MAX, ROOM_MIN } from '@/lib/session-room';
import type { RoomView } from '@/lib/room-view';
import { fillClocks } from '@/scripts/clock';
import { studioCard, studioPreview, studioRow, type Studio, type StudioInfo } from '@/scripts/studio-pick';
import { mountWhen } from '@/scripts/when';
import { fluid, mountRoom, picker, roomApi, sheet, wireStepper, type Pick, type Room, type RoomApi } from './session-room';

type Seed = { id: string; closed: boolean; requestId: string | null; invite: Pick | null };
type Created = { ok: boolean; id?: string; href?: string; error?: string; field?: string; moved?: boolean; room?: RoomView | null };
export interface StartApi extends RoomApi { create(body: Record<string, unknown>): Promise<Created>; studios(q: string, placeId: string): Promise<Studio[]>; studio(id: string): Promise<StudioInfo | null> }
export const startApi: StartApi = {
  ...roomApi,
  async create(body) { const r = await fetch('/api/sessions', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, ...((await r.json().catch(() => ({}))) as object) } as Created; },
  async studios(q, placeId) { return ((await (await fetch('/api/sessions?' + new URLSearchParams({ studios: q, place: placeId }), { credentials: 'same-origin' })).json()) as { studios?: Studio[] }).studios ?? []; },
  async studio(id) { const r = await fetch('/api/world/' + encodeURIComponent(id), { credentials: 'same-origin' }); return r.ok ? ((await r.json()) as StudioInfo) : null; },
};

/** The same thing in two places: `to` travels from where `from` was. */
function travel(to: HTMLElement | null, a: DOMRect | null): void {
  if (!to || !a || !a.width || !fluid()) return;
  const b = to.getBoundingClientRect(), s = a.height / b.height;
  to.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${s})` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
}

/**
 * The lobby changing shape (Online or In person, the keyboard rising): every part glides from where it is to where it
 * belongs, the portrait with its size. It starts from what is on screen at that moment, so a change can be changed again
 * halfway. Only transform and opacity move, and the screen is already correct underneath.
 */
const PARTS = '.rs__sw, .rs__me .rp__p, .rs__name, .rs__with, .rs__tiles, .rs__people, .rs__sum, .rs__start, .rs__note';
type Spots = Map<HTMLElement, DOMRect>;
const spots = (form: HTMLElement): Spots => new Map([...form.querySelectorAll<HTMLElement>(PARTS)].filter((e) => e.getClientRects().length).map((e) => [e, e.getBoundingClientRect()]));
const moving = new WeakMap<HTMLElement, Animation>();
function settle(form: HTMLElement, was: Spots): void {
  if (!fluid()) return;
  for (const e of was.keys()) moving.get(e)?.cancel();
  const now = spots(form), ms = dur(320), easing = 'cubic-bezier(0.32, 0.72, 0, 1)';
  for (const [e, b] of now) {
    const a = was.get(e);
    if (!a) { moving.set(e, e.animate([{ opacity: 0, transform: 'translateY(10px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: ms, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })); continue; }
    const s = e.matches('.rp__p') ? a.width / b.width : 1, x = a.left + a.width / 2 - b.left - b.width / 2, y = a.top + a.height / 2 - b.top - b.height / 2;
    if (Math.abs(x) + Math.abs(y) > .5 || Math.abs(s - 1) > .005) moving.set(e, e.animate([{ transform: `translate(${x}px, ${y}px) scale(${s})` }, { transform: 'none' }], { duration: ms, easing }));
  }
}

export function mountStart(form: HTMLFormElement, api: StartApi = startApi): void {
  const page = form.closest<HTMLElement>('.rm')!, $ = <T extends HTMLElement = HTMLElement>(s: string) => form.querySelector<T>(s);
  const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement | null, val = (n: string) => f(n)?.value.trim() ?? '';
  const radio = (n: string) => form.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value ?? '';
  const parse = <T>(x?: string) => { try { return x ? (JSON.parse(x) as T) : null; } catch { return null; } };
  const invited = new Map<string, Pick>(), go = $<HTMLButtonElement>('[data-go]')!, opts = $<HTMLDialogElement>('[data-opts]')!, title = $<HTMLTextAreaElement>('[name="title"]')!;
  const seed = parse<Seed>(form.dataset.seed), talk = parse<{ chat: string | null; invite: Pick }>(form.dataset.chat);
  const where = $<HTMLDialogElement>('[data-where]')!, errs = form.querySelectorAll<HTMLElement>('[data-err]');
  const remote = () => form.dataset.kind === 'remote', now = () => remote() && radio('start') !== 'later';
  const say = (t: string) => errs.forEach((e) => { e.textContent = t; });
  let studio: Studio | null = null;
  // A place chosen after the draft came back: what is said about the place takes the line from then on.
  const placed = () => $('[data-note] > .fnew__kept')?.remove();

  // ---- The name: as tall as it needs to be, never two lines by accident of a return key.
  const copy = $('[data-copy]')!, grow = () => { copy.textContent = title.value || ' '; copy.parentElement!.dataset.len = String(nameSize(title.value)); };
  title.addEventListener('input', () => { if (/[\r\n]/.test(title.value)) title.value = title.value.replace(/[\r\n]+/g, ' '); grow(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('blur', () => { title.value = title.value.replace(/\bsession(s?)\b/g, 'Session$1'); grow(); });
  grow();

  // ---- When: one line, already answered. An online Session keeps the clock of the host's own city, a studio keeps its own.
  const home = { tz: form.dataset.tz || undefined, place: form.dataset.tzPlace || null };
  const when = mountWhen($('[data-when-picker]')!, { tz: home.tz, place: home.place, changed: () => { say(''); tick(); } });
  let there: { tz: string; place: string } | null = null;
  const clocks = () => { const z = remote() ? null : there; when.zone(z?.tz ?? home.tz ?? when.tz(), z ? z.place : home.place); when.others([...invited.values()].filter((p) => p.tz).map((p) => ({ tz: p.tz!, place: p.city, name: p.name.split(' ')[0] }))); };

  // ---- Online or in person: the same screen, two places.
  const tick = () => {
    const r = remote(), later = !now();
    form.querySelectorAll<HTMLElement>('[data-only]').forEach((e) => { e.hidden = e.dataset.only !== (r ? 'remote' : 'place'); });
    const box = $('[data-when]')!; box.hidden = !later;
    // The date stands on the screen for a place, and inside the options for a call that starts later.
    const at = r ? $('[data-when-later]')! : $('[data-when-place]')!; if (box.parentElement !== at) at.append(box);
    const people = Number(val('people')) || 5, w = when.value(), day = `${dayName(w.day, localDay(Date.now(), when.tz()), true)}, ${clockText(w.start)}`;
    $('[data-sum]')!.textContent = [radio('visibility') === 'invite' ? 'Invite only' : 'Anyone can ask', `${people} people`, ...(r ? [later ? day : 'Now'] : [])].join(' · ');
    if (!form.hasAttribute('data-starting')) go.querySelector('span')!.textContent = now() ? 'Start Session' : 'Open Session';
  };
  form.addEventListener('input', tick); form.addEventListener('change', tick);
  form.querySelectorAll<HTMLButtonElement>('[data-kind-to]').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.kindTo === form.dataset.kind) return;
    const was = spots(form);
    form.dataset.kind = b.dataset.kindTo; say('');
    form.querySelectorAll('[data-kind-to]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    const u = new URL(location.href); if (b.dataset.kindTo === 'place') u.searchParams.set('kind', 'place'); else u.searchParams.delete('kind');
    if (api.live) history.replaceState(history.state, '', u.pathname + u.search);
    clocks(); tick(); if (!remote()) studios?.();
    settle(form, was);
  }));

  // ---- The keyboard rises: what can be used is smaller, and the lobby glides into it. Any other resize is simply followed.
  let last = spots(form), typing = false;
  const seen = new ResizeObserver(() => {
    const up = document.documentElement.classList.contains('kb-open');
    if (up !== typing) { typing = up; settle(form, last); }
    last = spots(form);
  });
  seen.observe(page);

  // ---- Who: the people most likely wanted are one tap away; anyone else is a search away.
  const row = $('[data-people]'), likely = parse<Pick[]>(form.dataset.likely) ?? [];
  const drawPeople = () => {
    if (!row) return;
    const list = [...invited.values(), ...likely.filter((p) => !invited.has(p.handle))].slice(0, Math.max(12, invited.size));
    const had = new Set([...row.querySelectorAll<HTMLElement>('[data-h]')].map((e) => e.dataset.h));
    const draw = () => { row.querySelectorAll('[data-h]').forEach((e) => e.remove()); row.append(...list.map((p) => {
      const li = document.createElement('li'), on = invited.has(p.handle); li.dataset.h = p.handle;
      li.innerHTML = inviteeHtml(p, on);
      li.firstElementChild!.addEventListener('click', () => {
        // Changed where it stands, so the face under the finger never moves away from it.
        const b = li.firstElementChild as HTMLElement, was = invited.has(p.handle);
        if (was) invited.delete(p.handle); else invited.set(p.handle, p);
        b.setAttribute('aria-pressed', String(!was)); b.setAttribute('aria-label', (was ? 'Invite ' : 'Invited: ') + p.name); clocks(); tick();
      });
      return li;
    })); };
    // Somebody found by name takes the first place and the others make room, instead of the row being swapped.
    if (list.some((p) => !had.has(p.handle))) { flip(() => row.querySelectorAll<HTMLElement>(':scope > li'), draw, { key: (e) => e.dataset.h ?? 'find' }); row.scrollTo({ left: 0 }); } else draw();
  };
  if (seed?.invite) invited.set(seed.invite.handle, seed.invite);
  if (talk) invited.set(talk.invite.handle, talk.invite);
  drawPeople(); clocks();
  $('[data-find]')?.addEventListener('click', () => {
    const d = sheet('Invite', '<div data-pick></div>');
    picker(d.querySelector('[data-pick]')!, api, null, (p, b) => { invited.set(p.handle, p); b.textContent = 'Added'; b.disabled = true; drawPeople(); clocks(); tick(); }, (h) => invited.has(h));
  });

  // ---- Where, in person: the studios of the chosen city are already there; typing searches every studio on Opus; anything
  // else typed is a private place. Choosing a studio brings its city and its clock with it. It never books the studio.
  const placeBox = $('[data-place]'), q = $<HTMLInputElement>('[data-studio-find]');
  let studios: (() => void) | null = null;
  if (placeBox && q) {
    const res = $('[data-res]')!, card = $('[data-studio]')!, address = $<HTMLInputElement>('[data-address]')!, found = $('[data-found]')!, city = $<HTMLInputElement>('[name="placeId"]')!;
    let n = 0, t = 0, asked = false, own = false;
    // What was chosen, on the lobby itself. Choosing a studio never books it, and that is said beside the button.
    const tile = () => {
      const cityName = city.value ? $<HTMLInputElement>('[data-cf-text]')!.value.trim() : '', typed = q.value.trim();
      $('[data-where-b]')!.textContent = studio?.name ?? (typed || cityName || 'Where');
      $('[data-where-s]')!.textContent = studio ? studio.place || studio.city : typed ? cityName || 'Choose a city' : cityName ? 'Add a studio' : 'Choose a city';
      // The hours beside it are that city's. When its clock is not this person's, that is said here too, not only in the picker.
      const far = there && there.tz !== Intl.DateTimeFormat().resolvedOptions().timeZone ? `${(there.place ?? cityName).split(',')[0]} time. ` : '';
      $('[data-place-note]')!.textContent = (far + (studio ? 'Not booked by choosing it.' : '')).trim();
    };
    const zone = async () => {
      const id = city.value, z = studio ? (studio.tz ? { tz: studio.tz, place: studio.city } : null) : await import('@/scripts/clock').then((m) => m.zoneOfPlace(id)).catch(() => null);
      if (!studio && id !== city.value) return;
      there = z; clocks(); tile();
    };
    const look = async (s: Studio) => { const yes = await studioPreview(s, api.studio, studio?.id === s.id); if (yes) { set(s); where.close(); } };
    const set = (s: Studio | null) => {
      studio = s; placeBox.hidden = !!s; card.hidden = !s; say(''); if (s) placed();
      if (s) {
        card.innerHTML = studioCard(s); void fillClocks(card);
        card.querySelector('[data-look]')!.addEventListener('click', () => void look(s));
        card.querySelector('[data-change]')!.addEventListener('click', () => { set(null); void run(); q.focus(); });
        if (fluid()) card.animate([{ opacity: 0, transform: 'translateY(4px)' }, { opacity: 1, transform: 'none' }], { duration: 210, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
      }
      tile(); void zone();
    };
    const run = async () => {
      const mine = ++n, term = q.value.trim(), list = own && term ? [] : await api.studios(term, city.value).catch(() => []); if (mine !== n) return;
      const rows = list.slice(0, term ? 6 : 4).map((s) => {
        const li = document.createElement('li'); li.className = 'rs-r'; li.innerHTML = studioRow(s);
        li.querySelector('[data-pick]')!.addEventListener('click', () => { set(s); where.close(); }); li.querySelector('[data-look]')!.addEventListener('click', () => void look(s)); return li;
      });
      // Not on Opus: it can still be the place, seen only by the people in the Session. The owner can list it.
      if (term) {
        const li = document.createElement('li'); li.className = 'rs-r rs-r--own';
        li.innerHTML = (rows.length ? `<button class="rs-st" type="button" data-own><span class="rs-st__i rs-st__i--ic">${ic('place')}</span><span class="rs-st__t"><b>Use “${esc(term)}”</b><small>A place that isn’t on Opus</small></span></button>` : '')
          + (rows.length ? '' : '<a class="rs__list" href="/business" target="_blank" rel="noopener">Your studio? List it on Opus</a>');
        li.querySelector('[data-own]')?.addEventListener('click', () => { own = true; void run(); address.focus(); }); rows.push(li);
      }
      res.replaceChildren(...rows); res.hidden = !rows.length; address.hidden = !(term && !list.length);
      found.textContent = list.length ? `${list.length} ${list.length === 1 ? 'studio' : 'studios'} on Opus` : term ? 'Not on Opus. It will be used as typed.' : '';
    };
    studios = () => { if (!asked) { asked = true; if (!studio) { void run(); void zone(); } } };
    q.addEventListener('input', () => { own = false; clearTimeout(t); t = window.setTimeout(run, 160); });
    const rows = () => [...res.querySelectorAll<HTMLElement>('button.rs-st')];
    q.addEventListener('keydown', (e) => { if (e.key === 'ArrowDown') { const r = rows()[0]; if (r) { e.preventDefault(); r.focus(); } } else if (e.key === 'Enter') { e.preventDefault(); if (q.value.trim()) rows()[0]?.click(); } });
    res.addEventListener('keydown', (e) => { const l = rows(), i = l.indexOf(document.activeElement as HTMLElement); if (i < 0) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); (e.key === 'ArrowDown' ? l[Math.min(l.length - 1, i + 1)] : i ? l[i - 1] : q)!.focus(); } });
    city.addEventListener('change', () => { if (!city.value) return; say(''); placed(); void run(); void zone(); });
    const pre = parse<Studio>(q.dataset.pre); if (pre) { asked = true; set(pre); }
    if (!remote()) studios();
    $('[data-where-open]')!.addEventListener('click', () => { where.showModal(); if (matchMedia('(hover: hover)').matches && !studio) q.focus(); });
    where.querySelectorAll('[data-where-x]').forEach((b) => b.addEventListener('click', () => where.close()));
    where.addEventListener('close', tile);
    // Return in a field is never "open the Session" from in here; after the address it means done.
    where.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); if (e.target === address) where.close(); } });
    if (remote() || !pre) tile();
  }

  // ---- The rest, out of the way until wanted.
  $('[data-opts-open]')!.addEventListener('click', () => opts.showModal());
  opts.querySelectorAll('[data-opts-x]').forEach((b) => b.addEventListener('click', () => opts.close()));
  opts.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') { e.preventDefault(); opts.close(); } });
  wireStepper(opts.querySelector('.rm-step')!, Number(val('people')) || 5, ROOM_MIN, ROOM_MAX, (n) => { f('people')!.value = String(n); tick(); });
  if ((seed && (seed.closed || seed.invite)) || talk || form.hasAttribute('data-private')) { const i = form.querySelector<HTMLInputElement>('input[name="visibility"][value="invite"]'); if (i) i.checked = true; }
  tick();

  const sent = !api.live || seed || talk ? () => undefined : keepForm(form, form.dataset.uid, 'session.start', ['title', 'note', 'lookingFor']);
  grow();
  // Words kept from last time are announced on the line that is always there, so nothing moves.
  const kept = $('.fnew__kept'); if (kept) $('[data-note]')!.append(kept);
  // One press is one Session, even if the answer is lost and the press is repeated.
  const once = crypto.randomUUID?.() ?? String(Date.now()) + Math.random();
  const quiet = (on: boolean) => { form.toggleAttribute('data-starting', on); page.toggleAttribute('data-lit', on); form.querySelectorAll<HTMLElement>('[data-calm]').forEach((e) => { e.inert = on; }); };

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (form.hasAttribute('data-starting')) return; say('');
    if (val('title').length < 3) { say('Give it a name.'); title.focus(); return; }
    const typed = !remote() && !studio;
    if (typed && !val('placeId')) { say('Choose the city first.'); where.showModal(); $('[data-cf-text]')?.focus(); return; }
    if (!now() && when.past()) { say('Choose a time that hasn’t passed yet.'); if (remote()) opts.showModal(); when.open(); return; }
    const isNow = now(), rem = remote();
    const body = { title: val('title'), note: val('note'), lookingFor: val('lookingFor'), now: isNow, date: val('date'), time: val('time'), endTime: val('endTime'), spots: String((Number(val('people')) || 5) - 1),
      where: rem ? 'remote' : 'place', studioId: rem ? '' : studio?.id ?? '', placeId: typed ? val('placeId') : '', studio: typed ? val('studio') : '', address: typed && val('studio') ? val('address') : '',
      visibility: radio('visibility') || 'public', invite: [...invited.keys()], demoId: seed?.id ?? '', demoRequest: seed?.requestId ?? '', key: once, tz: when.tz() };
    quiet(true); go.querySelector('span')!.textContent = isNow ? 'Opening your room' : 'Saving';
    let d: Created;
    try { d = await api.create(body); } catch { d = { ok: false, error: 'You’re offline. Nothing was started.' }; }
    if (!d.ok || !d.href) {
      if (d.field === 'discord') { location.href = '/sessions/connect?next=' + encodeURIComponent(location.pathname + location.search); return; }
      quiet(false); tick(); say(d.error || 'Something went wrong. Try again.');
      if (d.field === 'date' || d.field === 'time' || d.field === 'endTime') { if (remote()) opts.showModal(); when.say(d.error ?? ''); return; }
      const el = d.field ? f(d.field === 'spots' ? 'people' : d.field) : null; if (el && opts.contains(el)) opts.showModal(); else if (el && where.contains(el)) where.showModal(); el?.focus(); return;
    }
    sent();
    // Opened from a conversation: the Session is shown there too. If that fails the invitation itself still stands.
    if (talk?.chat) void fetch('/api/messages/' + encodeURIComponent(talk.chat), { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', sessionId: d.href.split('/')[2], cid: 'ses-' + d.href.split('/')[2] }) }).catch(() => null);
    if (!d.room) { location.href = d.href + (rem && isNow && !d.moved ? '?call=1' : ''); return; }
    enter(page, form, d.room, api, rem && isNow && !d.moved);
  });
}

/** The start screen gives way to the room it opened. */
function enter(page: HTMLElement, form: HTMLFormElement, v: RoomView, api: StartApi, call: boolean): Room {
  const rect = (s: string) => form.querySelector(s)?.getBoundingClientRect() ?? null, pic = rect('[data-hero]'), name = rect('[data-copy]');
  const box = document.createElement('article'); box.className = 'rm__room is-entering';
  if (api.live) history.replaceState(history.state, '', v.href);
  form.replaceWith(box); page.dataset.rm = 'room'; page.toggleAttribute('data-lit', false); scrollTo(0, 0);
  const room = mountRoom(box, v, api, true);
  travel(box.querySelector('[data-hero]'), pic); travel(box.querySelector('.rm__title'), name);
  setTimeout(() => box.classList.remove('is-entering'), 700);
  const h = box.querySelector<HTMLElement>('.rm__title')!; h.tabIndex = -1; h.focus({ preventScroll: true });
  window.dispatchEvent(new Event('opus:session-changed'));
  if (call && api.live) room.join(false);
  return room;
}
