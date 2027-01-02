/**
 * One surface for a person: a glance (1), then their profile in brief (2), and the whole page is a press away. Ported from
 * the approved prototype (docs/mobile-first.md). `t` is how far in you are; a spring moves it, a finger can hold it at any moment,
 * and everything drawn is worked out from it. Transform and opacity only. From 961px it is a card beside the face.
 *
 * It opens with what the page already knows and fills in when /api/people/<handle> answers. While it is open it is looked at
 * again, so a Session that ends or fills up is said at once. It is a real <dialog>: Back, Escape, focus and the scroll lock
 * are the app's own (ui.ts). Nothing on it is optimistic: a button changes when the server has said yes.
 */
import { motion } from '@/lib/motion';
import { actsFor, bgOf, facePicOf, glanceHtml, previewHtml, roomArt, whole, type Glimpse, type Person } from '@/lib/person-card';
import type { CardData } from '@/lib/online-html';
import { find } from './play-preview';
import { rubber } from './rubber';
import { toast } from './ui';

type Level = 0 | 1 | 2;
type W = Window & { opusGo?: (href: string) => boolean | Promise<unknown>; opusPlayer?: { play(t: object): void; toggle(t?: object): void; pause(): void; state(): { src: string; playing: boolean; t: number; d: number } } };
const w = window as W;
let ART_Q = 150, ART_P = 176;
const FACE = 92, FACE_Q = 84, KEEP = 45_000, LOOK = 15_000;
const mix = (a: number, b: number, k: number) => a + (b - a) * k, part = (t: number, a: number, b: number) => Math.min(1, Math.max(0, (t - a) / (b - a)));

let d: HTMLDialogElement, el: HTMLElement, scrim: HTMLElement, scroller: HTMLElement, face: HTMLElement, art: HTMLElement, q: HTMLElement, p: HTMLElement, foot: HTMLElement;
let t = 0, v = 0, raf = 0, level: Level = 0, h = 0, hq = 380, hqTo = 380, hp = 560, hpTo = 560, extra = 0;
let who: Person | null = null, ready = false, sample = false, from: HTMLElement | null = null, timer = 0, asked = 0, drawn = '';
const kept = new Map<string, { at: number; p: Person }>(), flying = new Map<string, Promise<Person | null>>();
const desk = () => innerWidth > 960;

/* ---------- facts ---------- */
function facts(handle: string, fresh = false): Promise<Person | null> {
  const k = kept.get(handle);
  if (!fresh && k && Date.now() - k.at < KEEP) return Promise.resolve(k.p);
  let f = flying.get(handle);
  if (!f) {
    f = fetch('/api/people/' + encodeURIComponent(handle), { credentials: 'same-origin' }).then(async (r) => {
      if (r.status === 404) { kept.delete(handle); return null; }
      if (!r.ok) throw new Error(String(r.status));
      const x = (await r.json()) as Person; kept.set(handle, { at: Date.now(), p: x }); return x;
    }).finally(() => flying.delete(handle));
    flying.set(handle, f);
  }
  return f;
}
/** Something about somebody changed (a request, an answer, a Session): what was remembered is not true any more. */
export const forgetPeople = (handle?: string) => { if (handle) kept.delete(handle); else kept.clear(); };

async function look(fresh = false): Promise<void> {
  const at = who?.handle; if (!at || sample) return;
  const mine = ++asked;
  try {
    const x = await facts(at, fresh);
    if (mine !== asked || who?.handle !== at || !level) return;
    if (!x) { q.innerHTML = '<h2 id="ps-h"><span>This profile isn’t available</span></h2><div class="ps-acts"><button class="btn-app btn-app--soft" type="button" data-ps-close>Close</button></div>'; p.innerHTML = ''; go(1); refit(); return; }
    ready = true; who = x; draw();
  } catch (e) {
    if (mine !== asked || ready || !level) return;
    const out = (e as Error).message === '401';
    q.querySelector('.ps-acts')!.outerHTML = `<div class="ps-acts"><p>${out ? 'You’re signed out.' : 'That didn’t load.'}</p><button class="btn-app btn-app--soft" type="button" ${out ? 'data-ps-in>Sign in' : 'data-ps-again>Try again'}</button></div>`; refit();
  }
}

/* ---------- drawing ---------- */
function draw(): void {
  if (!who) return;
  const key = JSON.stringify(who) + ready; if (key === drawn) return;
  // Under a request on its way or a key being used, the button stays the same element in the same place.
  const on = d.contains(document.activeElement) ? document.activeElement as HTMLElement : null, was = on && on !== el ? [on.closest('[data-ps-q], [data-ps-p]'), on.getAttribute('data-ps-do')] as const : null;
  drawn = key;
  const s = who.session && !who.session.masked ? who.session : null;
  const a = s ? roomArt(s.id, [who.photo, ...s.faces]) : who.banner ? `<i${bgOf(who.banner.url).replace('"background', `"background-position:${who.banner.at};background`)}></i>` : who.photo ? `<i class="is-far"${bgOf(who.photo)}></i>` : who.stage || '<i class="is-plain"></i>';
  if (art.dataset.k !== a) { art.dataset.k = a; art.innerHTML = a; }
  const f = facePicOf(who); if (face.dataset.k !== f) { face.dataset.k = f; face.innerHTML = f; }
  face.dataset.state = s || who.session ? 'session' : who.state;
  q.innerHTML = glanceHtml(who, ready || sample); p.innerHTML = ready || sample ? previewHtml(who) : '';
  paintPlay();
  if (was?.[0]) (was[0].querySelector<HTMLElement>(was[1] ? `[data-ps-do="${was[1]}"]` : 'button') ?? el).focus({ preventScroll: true });
  refit();
}

/* ---------- where it stands ---------- */
function measure(): void {
  h = innerHeight; const wide = el.clientWidth, low = h < 520;
  ART_Q = low ? 74 : 150; ART_P = low ? 104 : 176; el.style.setProperty('--aq', ART_Q + 50 + 'px'); el.style.setProperty('--ap', ART_P + 'px');
  hqTo = q.offsetHeight; hpTo = Math.min(h - Math.max(44, h * 0.06), p.offsetHeight + foot.offsetHeight);
  if (!t) { hq = hqTo; hp = hpTo; }
  face.dataset.x = String(wide / 2 - FACE_Q / 2);
}
const y = (at: number) => (at <= 0 ? h + 24 : at <= 1 ? mix(h + 24, h - hq, at) : mix(h - hq, h - hp, Math.min(1, at - 1)));
const tOf = (px: number) => { const a = y(0), b = y(1), c = y(2); return px >= a ? 0 : px >= b ? (a - px) / (a - b) : px >= c ? 1 + (b - px) / (b - c || 1) : 2; };
function paint(): void {
  const s = el.style, k = part(t, 1, 2), e = k * k * (3 - 2 * k);
  if (!desk()) s.transform = `translate3d(0,${(y(t) + extra).toFixed(2)}px,0)`;
  scrim.style.opacity = String(desk() ? (level === 2 ? 0.42 : 0.2) : t <= 1 ? t * 0.62 : mix(0.62, 0.74, k));
  q.style.opacity = String(1 - part(t, 1.05, 1.5)); q.style.transform = `translateY(${-24 * k}px)`; q.style.visibility = t > 1.5 ? 'hidden' : '';
  p.style.opacity = String(part(t, 1.3, 1.85)); p.style.transform = `translateY(${24 * (1 - e)}px)`; p.style.visibility = t < 1.3 ? 'hidden' : 'visible';
  art.style.transform = `translateY(${-(ART_P - ART_Q) * (1 - e)}px)`;
  face.style.transform = `translate3d(${mix(Number(face.dataset.x), 20, e)}px,${mix(ART_Q - FACE_Q / 2 - 6, ART_P - FACE + 34, e)}px,0) scale(${mix(FACE_Q / FACE, 1, e)})`;
  if (!desk()) { const ft = Math.max(0, hp - foot.offsetHeight); foot.style.top = ft + 'px'; foot.style.bottom = 'auto'; scroller.style.height = level === 2 ? ft + 'px' : ''; }
  foot.style.opacity = String(part(t, 1.6, 2)); foot.style.visibility = t > 1.6 ? 'visible' : 'hidden';
}
function run(): void {
  if (raf) return; let last = performance.now();
  const step = (now: number) => {
    let dt = Math.min(0.034, (now - last) / 1000); last = now;
    for (; dt > 0; dt -= 0.008) { const x = Math.min(0.008, dt); v += (-310 * (t - level) - 31 * v) * x; t += v * x; hq += (hqTo - hq) * Math.min(1, x * 18); hp += (hpTo - hp) * Math.min(1, x * 18); }
    extra *= 0.8;
    if ((!level && t < 0.03) || (Math.abs(t - level) < 0.0015 && Math.abs(v) < 0.02 && Math.abs(hqTo - hq) + Math.abs(hpTo - hp) < 0.5 && Math.abs(extra) < 0.3)) { t = level; v = extra = raf = 0; hq = hqTo; hp = hpTo; paint(); if (!level) done(); return; }
    paint(); raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}
function done(): void { cancelAnimationFrame(raf); raf = 0; t = v = 0; if (d.open) HTMLDialogElement.prototype.close.call(d); }
function refit(): void { if (!level) return; if (desk()) place(false); else { measure(); if (motion() === 'fluid') run(); else { hq = hqTo; hp = hpTo; paint(); } } }

function go(to: Level): void {
  const was = level; if (!was && !to) return;
  level = to; el.dataset.level = String(to); d.setAttribute('aria-labelledby', to > 1 ? 'ps-ph' : 'ps-h');
  q.inert = to !== 1; p.inert = foot.inert = to !== 2;
  if (to !== was) scroller.scrollTop = 0;
  if (desk()) { place(true, was); return; }
  el.style.cssText = ''; measure();
  if (motion() !== 'fluid') { t = to; hq = hqTo; hp = hpTo; paint(); if (!to) done(); else if (!was) el.animate([{ opacity: 0 }, { opacity: 1 }], 140); return; }
  run();
}

/* ---------- a computer: a card beside the face, then a larger one ---------- */
function place(move: boolean, was: Level = level): void {
  const s = el.style, fluid = motion() === 'fluid', old = was ? el.getBoundingClientRect() : null, oldFace = was ? face.getBoundingClientRect() : null;
  cancelAnimationFrame(raf); raf = 0;
  if (!level) { scrim.style.opacity = '0'; const a = el.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.98)' }], { duration: fluid ? 120 : 1, fill: 'forwards' }); a.onfinish = () => { a.cancel(); if (!level) done(); }; return; }
  const rail = document.querySelector('#app-rail')?.getBoundingClientRect().right ?? 0, wide = level === 1 ? 348 : 432, left = was ? el.offsetLeft : NaN;
  s.cssText = ''; s.width = wide + 'px'; measure();
  const H = Math.min(innerHeight - 48, level === 1 ? q.offsetHeight : p.offsetHeight + foot.offsetHeight), at = from?.isConnected ? (from.querySelector('.person__pic') ?? from).getBoundingClientRect() : null;
  const x = at ? at.left + at.width / 2 - wide / 2 : Number.isNaN(left) ? (innerWidth + rail - wide) / 2 : left;
  const top = at ? (at.bottom + 14 + H < innerHeight - 24 ? at.bottom + 14 : at.top - H - 14 > 24 ? at.top - H - 14 : innerHeight - H - 24) : (innerHeight - H) / 2;
  s.left = Math.max(rail + 12, Math.min(innerWidth - wide - 16, x)) + 'px'; s.top = Math.max(24, Math.min(innerHeight - H - 24, top)) + 'px'; s.height = H + 'px';
  foot.style.top = 'auto'; foot.style.bottom = '0'; scroller.style.height = level === 2 ? H - foot.offsetHeight + 'px' : '';
  t = level; hq = hp = H; paint();
  if (!move || !fluid) return;
  const o = { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }, now = el.getBoundingClientRect();
  if (!old) { if (at) el.style.transformOrigin = `${at.left + at.width / 2 - now.left}px ${at.top + at.height / 2 - now.top}px`; el.animate([{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }], { ...o, duration: 190 }); return; }
  const c = `inset(${Math.max(0, old.top - now.top)}px ${Math.max(0, now.right - old.right)}px ${Math.max(0, now.bottom - old.bottom)}px ${Math.max(0, old.left - now.left)}px round 24px)`;
  el.animate([{ clipPath: c }, { clipPath: 'inset(0 round 24px)' }], o);
  if (oldFace) { const f = face.getBoundingClientRect(), base = face.style.transform; face.animate([{ transform: `translate(${oldFace.left - f.left}px,${oldFace.top - f.top}px) ${base}` }, { transform: base }], o); }
  (level > 1 ? p : q).animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, delay: 60, fill: 'backwards' });
}

/* ---------- a finger ---------- */
function touch(): void {
  let y0 = 0, x0 = 0, t0 = 0, on = false, held = false, start = 0, trail: [number, number][] = [];
  const end = () => {
    if (!on) return; on = false; if (!held) return; held = false; window.setTimeout(() => el.classList.remove('is-held'));
    const a = trail[0]!, b = trail.at(-1)!, speed = b[1] > a[1] ? (b[0] - a[0]) / (b[1] - a[1]) : 0;
    let to = Math.round(tOf(y(t) + speed * 170)); if (Math.abs(speed) > 0.35) to = Math.min(2, Math.max(0, start + (speed > 0 ? -1 : 1)));
    if (to === 2 && !ready && !sample) to = 1;
    v = Math.max(-9, Math.min(9, (-speed * 1000) / Math.max(200, Math.abs(y(Math.floor(t)) - y(Math.min(2, Math.floor(t) + 1))) || 300)));
    if (to === level) run(); else go(to as Level);
  };
  el.addEventListener('touchstart', (e) => { if (desk() || e.touches.length > 1) return; on = true; held = false; y0 = e.touches[0]!.clientY; x0 = e.touches[0]!.clientX; start = level; trail = [[y0, e.timeStamp]]; }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!on) return; const at = e.touches[0]!.clientY, dy = at - y0, dx = Math.abs(e.touches[0]!.clientX - x0);
    if (!held) {
      if (Math.abs(dy) < 7 && dx < 7) return;
      // A preview taller than the screen scrolls itself first; only a pull from its top moves the sheet.
      const long = level === 2 && scroller.scrollHeight > scroller.clientHeight + 2;
      if (dx > Math.abs(dy) || (long && (dy < 0 || scroller.scrollTop > 0))) { on = false; return; }
      held = true; y0 = at; cancelAnimationFrame(raf); raf = 0; t0 = y(t); el.classList.add('is-held');
    }
    if (e.cancelable) e.preventDefault(); trail.push([at, e.timeStamp]); while (trail.length > 2 && e.timeStamp - trail[0]![1] > 90) trail.shift();
    const to = t0 + at - y0, lim = y(2); extra = to < lim ? -rubber(lim - to, 46) : 0; t = tOf(Math.max(lim, to)); paint();
  }, { passive: false });
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  el.addEventListener('click', (e) => { if (el.classList.contains('is-held')) { e.preventDefault(); e.stopPropagation(); } }, true);
}

/* ---------- doing things ---------- */
const post = async (url: string, body: object): Promise<{ ok: boolean; error?: string; field?: string; status?: number } & Record<string, unknown>> => {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  const x = (await r?.json().catch(() => null)) as Record<string, unknown> | null; return { ...(x ?? {}), ok: !!r?.ok, status: r?.status };
};
/** The sheet closes, its step in the history is taken back, and then the place is opened: nothing is left behind it. */
function leaveTo(href: string): void {
  let went = false; const off = () => { if (went) return; went = true; removeEventListener('popstate', off); window.setTimeout(() => { const r = w.opusGo?.(href); if (!r) location.assign(href); }); };
  addEventListener('popstate', off); window.setTimeout(off, 420);
  level = 0; cancelAnimationFrame(raf); raf = 0; el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: motion() === 'fluid' ? 110 : 1, fill: 'forwards' }).onfinish = (e) => { done(); (e.target as Animation).cancel(); };
}
/** One word for every surface that shows this person (people.ts listens on Home). */
const said = (rel: Person['rel']) => { window.dispatchEvent(new CustomEvent('opus:rel', { detail: { handle: who!.handle, rel } })); window.dispatchEvent(new Event('opus:me-refresh')); };
async function act(b: HTMLElement): Promise<void> {
  const x = who!, s = x.session, k = b.dataset.psDo!; if (b.hasAttribute('data-busy')) return;
  if (sample) { toast('This is an example person.'); return; }
  if (k === 'edit') return leaveTo('/account/profile');
  if (k === 'message') return leaveTo('/messages?to=' + encodeURIComponent(x.handle));
  if (k === 'start') return leaveTo('/sessions/new?with=' + encodeURIComponent(x.handle));
  if (k === 'open') return leaveTo('/sessions/' + encodeURIComponent(s!.id));
  if (k === 'listen') { if (x.listen) w.opusPlayer?.toggle(x.listen); return; }
  b.setAttribute('data-busy', '');
  const room = s && '/api/sessions/' + encodeURIComponent(s.id);
  const r = k === 'connect' ? await post('/api/connections', { to: x.handle, message: '' })
    : k === 'accept' || k === 'decline' || k === 'withdraw' ? await post('/api/connections/' + encodeURIComponent(x.relId), { action: k })
      : k === 'invite' ? await post('/api/sessions/' + encodeURIComponent(x.hosting), { action: 'invite', userId: x.handle })
        : await post(room!, { action: k === 'join' ? 'accept-invite' : k === 'ask' ? 'join' : 'leave' });
  b.removeAttribute('data-busy');
  if (!r.ok) {
    if (r.field === 'discord') return leaveTo('/sessions/connect?next=' + encodeURIComponent('/sessions/' + s!.id));
    if (r.status === 401) return leaveTo('/sign-in?next=' + encodeURIComponent('/' + x.handle));
    toast(r.error ?? 'That didn’t go through. Try again.', { error: true }); forgetPeople(x.handle); void look(true); return;
  }
  forgetPeople(x.handle);
  if (k === 'join') return leaveTo('/sessions/' + encodeURIComponent(s!.id) + '?call=1');
  if (k === 'connect') said('sent'); else if (k === 'accept') said('connected'); else if (k === 'decline' || k === 'withdraw') said('none');
  if (k === 'ask' || k === 'unask') window.dispatchEvent(new Event('opus:session-changed'));
  if (k === 'invite') toast('Invited ' + x.name);
  if (k === 'decline') { go(0); return; }
  await look(true);
}
async function playWork(b: HTMLElement): Promise<void> {
  const k = who?.work; if (!k?.play) return;
  if (!k.play.src && k.play.ask) { b.setAttribute('data-busy', ''); const u = await find(k.play.ask); b.removeAttribute('data-busy'); if (!u) { leaveTo(k.href); return; } k.play.src = u; }
  w.opusPlayer?.toggle({ src: k.play.src, title: k.title, by: who!.name, cover: k.art ?? '', href: k.href, ms: k.play.ms });
}
function paintPlay(): void {
  const box = p?.querySelector<HTMLElement>('[data-ps-work]'), s = w.opusPlayer?.state(), src = who?.work?.play?.src; if (!box) return;
  const on = !!src && s?.src === src; box.classList.toggle('is-playing', on && !!s?.playing); box.style.setProperty('--f', on && s?.d ? String(s.t / s.d) : '0');
}

/* ---------- opening ---------- */
/** `g`: whatever the page already knows. `at`: what was pressed; the card stands by it and focus returns there. */
export function openPerson(g: Glimpse, at: HTMLElement | null = null, o: { sample?: boolean } = {}): void {
  if (!d) return;
  const old = kept.get(g.handle); sample = !!o.sample; from = at;
  who = old && Date.now() - old.at < KEEP ? old.p : whole(g); ready = who === old?.p; drawn = '';
  const fresh = !d.open;
  if (fresh) { el.style.cssText = ''; t = v = 0; level = 0; at?.focus({ preventScroll: true }); d.showModal(); el.focus({ preventScroll: true }); }
  draw(); go(1); void look(!ready);
  if (ready) void look(true);
  clearInterval(timer); timer = window.setInterval(() => { if (d.open && !document.hidden && !el.querySelector('[data-busy]')) void look(true); }, LOOK);
}
const fromCard = (c: CardData): Glimpse => ({ handle: c.handle, name: c.name, photo: c.photo, verified: c.verified, role: c.role, state: c.state, line: c.state === 'session' ? '' : c.line, ...(c.state === 'session' ? { session: { id: c.session || '', title: c.line.split(' · ').slice(1).join(' · '), hosting: c.line.startsWith('Hosting'), people: 0, spots: 0, place: '', need: '', faces: [], seat: null, locked: false, masked: !c.session } } : {}), rel: 'connected' });
const glimpse = (b: HTMLElement): { g: Glimpse; sample: boolean } | null => {
  if (b.dataset.onPerson) {
    const c = JSON.parse(b.dataset.onPerson) as CardData, g = fromCard(c);
    // What was true when the server last answered is not said once it stopped answering.
    return { g: b.closest('[data-unknown]') ? { ...g, state: 'away', line: '', session: null } : g, sample: c.sample };
  }
  const name = b.dataset.name ?? b.textContent?.trim() ?? '', photo = b.dataset.photo || null;
  return b.dataset.person ? { g: { handle: b.dataset.person, name, photo, role: b.dataset.role ?? '', rel: 'none' }, sample: b.hasAttribute('data-sample') } : null;
};

export function initPersonSheet(): void {
  const x = document.querySelector<HTMLDialogElement>('#person-sheet'); if (!x || d) return; d = x;
  const $ = (s: string) => d.querySelector<HTMLElement>(`[data-ps-${s}]`)!;
  el = $('el'); scrim = $('scrim'); scroller = $('scroll'); face = $('face'); art = $('art'); q = $('q'); p = $('p'); foot = $('foot');
  touch();
  // Any way of closing (Back, Escape, a press outside) plays the way out; the dialog itself closes when it has left.
  const shut = () => go(0);
  d.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
  d.close = () => { if (!d.open) return; if (level) shut(); else done(); };
  d.addEventListener('close', () => { level = 0; t = v = 0; clearInterval(timer); asked++; if (from?.isConnected) from.focus({ preventScroll: true }); from = null; });
  scrim.addEventListener('click', shut);
  addEventListener('resize', () => { if (level) { cancelAnimationFrame(raf); raf = 0; if (!desk()) { el.style.cssText = ''; t = level; } refit(); paint(); } });
  addEventListener('opus:player', paintPlay);
  const again = () => { kept.clear(); if (level) void look(true); };
  addEventListener('opus:session-changed', again); addEventListener('opus:alert', again); addEventListener('opus:going', () => { if (d.open) { level = 0; done(); } });
  d.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('button, a'); if (!b) return;
    if (b.dataset.psDo) void act(b);
    else if (b.hasAttribute('data-ps-close')) shut();
    else if (b.hasAttribute('data-ps-in')) location.assign('/sign-in?next=' + encodeURIComponent(location.pathname + location.search));
    else if (b.hasAttribute('data-ps-again')) { drawn = ''; draw(); void look(true); }
    else if (sample && (b.hasAttribute('data-ps-open') || b.dataset.psTo)) { e.preventDefault(); toast('This is an example person.'); }
    else if (b.hasAttribute('data-ps-more')) { if (ready || sample) go(2); }
    else if (b.hasAttribute('data-ps-open')) leaveTo('/' + who!.handle);
    else if (b.hasAttribute('data-ps-play')) void playWork(b);
    else if (b.dataset.psTo) { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); leaveTo(b.dataset.psTo); }
    else if (b.hasAttribute('data-ps-follow')) void (async () => {
      if (sample) { toast('This is an example person.'); return; }
      const on = b.getAttribute('aria-pressed') !== 'true', x = who!; b.setAttribute('data-busy', '');
      const r = await post('/api/follow', { handle: x.handle, on }); b.removeAttribute('data-busy');
      if (!r.ok) { toast(r.error ?? 'That didn’t go through. Try again.', { error: true }); return; }
      forgetPeople(x.handle); await look(true);
    })();
  });
  // The facts are asked for as the finger lands or the mouse rests, so they are usually there when the sheet is.
  const near = (e: Event) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-on-person], [data-person]'); if (!b) return; const g = glimpse(b); if (g && !g.sample) void facts(g.g.handle).catch(() => null); };
  document.addEventListener('pointerdown', near, { passive: true });
  let rest = 0; document.addEventListener('pointerover', (e) => { if (e.pointerType !== 'mouse') return; clearTimeout(rest); rest = window.setTimeout(() => near(e), 140); }, { passive: true });
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-on-person], [data-person]'), g = b && glimpse(b); if (!b || !g) return;
    e.preventDefault(); openPerson(g.g, b, { sample: g.sample });
  });
}
