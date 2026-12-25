/**
 * The start screen (StartSession.astro) and its one moment: Start Session becomes the room in place. The press answers
 * at once (the lights come up, the button says what is happening), and the same picture and name travel into the room
 * the moment the server has made it. No page load in between, and nothing waits for the animation.
 */
import { keepForm } from '@/scripts/interact/drafts';
import { esc } from '@/lib/html';
import { facePic } from '@/lib/person';
import { roomIcon as ic } from '@/lib/room-icons';
import { ROOM_MAX, ROOM_MIN } from '@/lib/session-room';
import type { RoomView } from '@/lib/room-view';
import { fluid, mountRoom, picker, roomApi, sheet, wireStepper, type Pick, type Room, type RoomApi } from './session-room';

type Studio = { id: string; name: string; city: string; photo: string | null };
type Seed = { id: string; closed: boolean; requestId: string | null; invite: Pick | null };
type Created = { ok: boolean; id?: string; href?: string; error?: string; field?: string; moved?: boolean; room?: RoomView | null };
export interface StartApi extends RoomApi { create(body: Record<string, unknown>): Promise<Created>; studios(q: string): Promise<Studio[]> }
export const startApi: StartApi = {
  ...roomApi,
  async create(body) { const r = await fetch('/api/sessions', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { ok: r.ok, ...((await r.json().catch(() => ({}))) as object) } as Created; },
  async studios(q) { return ((await (await fetch('/api/sessions?studios=' + encodeURIComponent(q), { credentials: 'same-origin' })).json()) as { studios?: Studio[] }).studios ?? []; },
};

/** The same thing in two places: `to` travels from where `from` was. */
function travel(to: HTMLElement | null, a: DOMRect | null): void {
  if (!to || !a || !a.width || !fluid()) return;
  const b = to.getBoundingClientRect(), s = a.height / b.height;
  to.animate([{ transform: `translate(${a.left + a.width / 2 - b.left - b.width / 2}px, ${a.top + a.height / 2 - b.top - b.height / 2}px) scale(${s})` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
}

export function mountStart(form: HTMLFormElement, api: StartApi = startApi): void {
  const page = form.closest<HTMLElement>('.rm')!, $ = <T extends HTMLElement = HTMLElement>(s: string) => form.querySelector<T>(s);
  const f = (n: string) => form.elements.namedItem(n) as HTMLInputElement | null, val = (n: string) => f(n)?.value.trim() ?? '';
  const radio = (n: string) => form.querySelector<HTMLInputElement>(`input[name="${n}"]:checked`)?.value ?? '';
  const parse = <T>(x?: string) => { try { return x ? (JSON.parse(x) as T) : null; } catch { return null; } };
  const invited = new Map<string, Pick>(), err = $('[data-err]')!, go = $<HTMLButtonElement>('[data-go]')!, opts = $<HTMLDialogElement>('[data-opts]')!, title = $<HTMLTextAreaElement>('[name="title"]')!;
  const seed = parse<Seed>(form.dataset.seed), talk = parse<{ chat: string; invite: Pick }>(form.dataset.chat);
  const remote = () => form.dataset.kind === 'remote', now = () => remote() && radio('start') !== 'later';
  const say = (t: string) => { err.textContent = t; };
  let studio: Studio | null = null;

  // ---- The name: as tall as it needs to be, never two lines by accident of a return key.
  const copy = $('[data-copy]')!, grow = () => { copy.textContent = title.value || ' '; };
  title.addEventListener('input', () => { if (/[\r\n]/.test(title.value)) title.value = title.value.replace(/[\r\n]+/g, ' '); grow(); });
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } });
  title.addEventListener('blur', () => { title.value = title.value.replace(/\bsession(s?)\b/g, 'Session$1'); grow(); });
  grow();

  // ---- Online or in person: the same screen, two places.
  const tick = () => {
    const r = remote(), later = !now();
    form.querySelectorAll<HTMLElement>('[data-only]').forEach((e) => { e.hidden = e.dataset.only !== (r ? 'remote' : 'place'); });
    const when = $('[data-when]')!; when.hidden = !later;
    // The date stands on the screen for a place, and inside the options for a call that starts later.
    const home = r ? $('[data-when-later]')! : $('[data-when-place]')!; if (when.parentElement !== home) home.append(when);
    const people = Number(val('people')) || 5, day = val('date') ? new Date(val('date') + 'T12:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
    $('[data-sum]')!.textContent = [radio('visibility') === 'invite' ? 'Invite only' : 'Anyone can ask', `${people} people`, ...(r ? [later ? day || 'Later' : 'Now'] : [])].join(' · ');
    if (!form.hasAttribute('data-starting')) go.querySelector('span')!.textContent = now() ? 'Start Session' : 'Open Session';
  };
  form.addEventListener('input', tick); form.addEventListener('change', tick);
  form.querySelectorAll<HTMLButtonElement>('[data-kind-to]').forEach((b) => b.addEventListener('click', () => {
    form.dataset.kind = b.dataset.kindTo; say('');
    form.querySelectorAll('[data-kind-to]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    const u = new URL(location.href); if (b.dataset.kindTo === 'place') u.searchParams.set('kind', 'place'); else u.searchParams.delete('kind');
    if (api.live) history.replaceState(history.state, '', u.pathname + u.search);
    tick(); if (!remote()) studios?.();
  }));

  // ---- Who: the people most likely wanted are one tap away; anyone else is a search away.
  const row = $('[data-people]'), likely = parse<Pick[]>(form.dataset.likely) ?? [];
  const drawPeople = () => {
    if (!row) return;
    const list = [...invited.values(), ...likely.filter((p) => !invited.has(p.handle))].slice(0, Math.max(12, invited.size));
    row.querySelectorAll('[data-h]').forEach((e) => e.remove());
    row.append(...list.map((p) => {
      const li = document.createElement('li'), on = invited.has(p.handle); li.dataset.h = p.handle;
      li.innerHTML = `<button class="rs-p" type="button" aria-pressed="${on}" aria-label="${on ? 'Invited: ' : 'Invite '}${esc(p.name)}"><span class="rs-p__f${p.on ? ' is-on' : ''}">${facePic(p.photo)}<i>${ic('check')}</i></span><small>${esc(p.name.split(' ')[0])}</small></button>`;
      li.firstElementChild!.addEventListener('click', () => {
        // Changed where it stands, so the face under the finger never moves away from it.
        const b = li.firstElementChild as HTMLElement, was = invited.has(p.handle);
        if (was) invited.delete(p.handle); else invited.set(p.handle, p);
        b.setAttribute('aria-pressed', String(!was)); b.setAttribute('aria-label', (was ? 'Invite ' : 'Invited: ') + p.name); tick();
      });
      return li;
    }));
  };
  if (seed?.invite) invited.set(seed.invite.handle, seed.invite);
  if (talk) invited.set(talk.invite.handle, talk.invite);
  drawPeople();
  $('[data-find]')?.addEventListener('click', () => {
    const d = sheet('Invite', '<div data-pick></div>');
    picker(d.querySelector('[data-pick]')!, api, null, (p, b) => { invited.set(p.handle, p); b.textContent = 'Added'; b.disabled = true; drawPeople(); tick(); }, (h) => invited.has(h));
  });

  // ---- Where, in person: a studio on Opus, or a place typed by hand.
  const sBox = $('[data-studios]'), manual = $('[data-manual]');
  let studios: (() => void) | null = null;
  if (sBox && manual) {
    const q = sBox.querySelector<HTMLInputElement>('input')!, res = sBox.querySelector<HTMLElement>('[data-res]')!, card = $('[data-studio]')!, chosen = $('[data-where]')!;
    const item = (s: Studio) => `<span class="rs-st__i${s.photo ? '' : ' st-blank'}"${s.photo ? ` style="background-image:url(&quot;${esc(s.photo.replace(/["\\()\s]/g, encodeURIComponent))}&quot;)"` : ''}></span><span class="rs-st__t"><b>${esc(s.name)}</b><small>${esc(s.city)}</small></span>`;
    const set = (s: Studio | null) => { studio = s; sBox.hidden = !!s; card.hidden = !s; if (s) { manual.hidden = true; card.innerHTML = item(s) + '<button class="btn-app btn-app--soft btn-app--sm" type="button">Change</button>'; card.querySelector('button')!.addEventListener('click', () => { set(null); void run(); }); } chosen.toggleAttribute('data-typed', !manual.hidden); };
    let n = 0, t = 0, asked = false;
    const run = async () => {
      const mine = ++n, term = q.value.trim(), list = await api.studios(term).catch(() => []); if (mine !== n) return;
      res.replaceChildren(...list.slice(0, 5).map((s) => { const li = document.createElement('li'); li.innerHTML = `<button class="rs-st" type="button">${item(s)}</button>`; li.firstElementChild!.addEventListener('click', () => set(s)); return li; }));
      // Nothing on Opus to search yet: only the fields that can be filled in are shown.
      if (!list.length && !term && !studio) { manual.hidden = false; sBox.hidden = true; const other = $('[data-else]'); if (other) other.hidden = true; return; }
      if (!list.length) { res.innerHTML = '<li class="rm-pick__none">No studio by that name on Opus.</li>'; }
    };
    studios = () => { if (!asked) { asked = true; if (!studio) void run(); } };
    q.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(run, 160); });
    q.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); res.querySelector<HTMLElement>('button')?.click(); } });
    $('[data-else]')?.addEventListener('click', () => { set(null); manual.hidden = !manual.hidden; });
    const pre = parse<Studio>(sBox.dataset.pre); if (pre) set(pre);
    if (!remote()) studios();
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
  // One press is one Session, even if the answer is lost and the press is repeated.
  const once = crypto.randomUUID?.() ?? String(Date.now()) + Math.random();
  const quiet = (on: boolean) => { form.toggleAttribute('data-starting', on); page.toggleAttribute('data-lit', on); form.querySelectorAll<HTMLElement>('[data-calm]').forEach((e) => { e.inert = on; }); };

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (form.hasAttribute('data-starting')) return; say('');
    if (val('title').length < 3) { say('Give it a name.'); title.focus(); return; }
    const typed = !remote() && !studio && !!manual && !manual.hidden;
    if (!remote() && !studio && !typed) { say('Choose a studio, or somewhere else.'); sBox?.querySelector('input')?.focus(); return; }
    if (!now() && (!val('date') || !val('time'))) { say('Pick a day and a time.'); if (remote()) opts.showModal(); f(val('date') ? 'time' : 'date')?.focus(); return; }
    const isNow = now(), rem = remote();
    const body = { title: val('title'), note: val('note'), lookingFor: val('lookingFor'), now: isNow, date: val('date'), time: val('time'), endTime: val('endTime'), spots: String((Number(val('people')) || 5) - 1),
      where: rem ? 'remote' : 'place', studioId: rem ? '' : studio?.id ?? '', placeId: typed ? val('placeId') : '', studio: typed ? val('studio') : '', address: typed ? val('address') : '',
      visibility: radio('visibility') || 'public', invite: [...invited.keys()], demoId: seed?.id ?? '', demoRequest: seed?.requestId ?? '', key: once };
    quiet(true); go.querySelector('span')!.textContent = isNow ? 'Opening your room' : 'Saving';
    let d: Created;
    try { d = await api.create(body); } catch { d = { ok: false, error: 'You’re offline. Nothing was started.' }; }
    if (!d.ok || !d.href) {
      if (d.field === 'discord') { location.href = '/sessions/connect?next=' + encodeURIComponent(location.pathname + location.search); return; }
      quiet(false); tick(); say(d.error || 'Something went wrong. Try again.');
      const el = d.field ? f(d.field === 'spots' ? 'people' : d.field) : null; if (el && opts.contains(el)) opts.showModal(); el?.focus(); return;
    }
    sent();
    // Opened from a conversation: the Session is shown there too. If that fails the invitation itself still stands.
    if (talk) void fetch('/api/messages/' + encodeURIComponent(talk.chat), { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', sessionId: d.href.split('/')[2], cid: 'ses-' + d.href.split('/')[2] }) }).catch(() => null);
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
