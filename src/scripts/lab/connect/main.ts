/** Home D, Connection Driven: what the page does (/lab/connect). Everything a member could change is changed in this page only. */
import { initFeed } from '@/scripts/feed';
import { initOnline } from '@/scripts/online';
import { bars, feeds } from '@/scripts/lab/home-lab';
import { setBadge } from '@/lib/badge';
import { motion } from '@/lib/motion';
import { softLight } from '@/scripts/ambient';
import { esc } from '@/lib/html';
import { facePic } from '@/lib/person';
import { closeSheet, openSheet } from '@/scripts/ui';
import type { World, Person, Snd, Now } from '@/data/lab/connect';
import * as H from './html';
import { Surface, type Level } from './sheet';

type W = Window & { opusToast?: (t: string, o?: { action?: { label: string; run: () => void } }) => void; opusPlayer?: { toggle(t: object): void; state(): { src: string; playing: boolean; t: number; d: number } }; __hmGo?: (href: string) => boolean };
const win = window as W, root = document.documentElement;
const $ = <T extends HTMLElement = HTMLElement>(s: string, el: ParentNode = document) => el.querySelector<T>(s)!, all = (s: string, el: ParentNode = document) => [...el.querySelectorAll<HTMLElement>(s)];
const say = (t: string) => win.opusToast?.(t), later = (ms: number, f: () => void) => setTimeout(f, motion() === 'fluid' ? ms : Math.min(ms, 300));

export function initConnect(): void {
  const w = JSON.parse($('[data-cn-world]').textContent!) as World, set = (k: string) => root.getAttribute('data-hm-' + k);
  const snds = new Map<string, Snd>(); for (const p of w.people) { for (const s of p.sounds) snds.set(s.id, s); for (const k of p.works) if (k.snd) snds.set(k.snd.id, k.snd); for (const t of p.posts) if (t.snd) snds.set(t.snd.id, t.snd); } for (const c of w.cont) if (c.snd) snds.set(c.snd.id, c.snd); for (const s of w.needs) snds.set(s.id, s);
  let who: Person | null = null, pushed = false; const trail: string[] = [];
  const surf = new Surface($('[data-cn-sheet]'), $('[data-cn-scrim]'), all('.app.hm > :not([data-cn-keep]), #app-rail'), (to, was) => {
    if (to && !was) { history.pushState({ ...history.state, cn: 1 }, ''); pushed = true; }
    if (!to) { trail.length = 0; delete surf.el.dataset.room; if (pushed) { pushed = false; history.back(); } menu(null); }
    if (to > 1) tab(tabNow);
    all('#app-rail').forEach((r) => { r.inert = to === 1 || to === 2; }); // whole profile: the bar belongs to the page again
  });
  const el = surf.el;
  addEventListener('popstate', () => { if (!pushed) return; if (trail.length) { history.pushState({ ...history.state, cn: 1 }, ''); back(); return; } pushed = false; surf.go(0); });

  /* ---------- Home, drawn again where something changed ---------- */
  function row() {
    const list = $('[data-online-list]'), was = new Map(all('[data-pid]', list).map((i) => [i.dataset.pid!, i.getBoundingClientRect().left])), x = list.scrollLeft;
    list.innerHTML = H.rowHtml(w); list.scrollLeft = x; $('[data-cn-asks]').innerHTML = H.asksHtml(w);
    if (motion() !== 'fluid') return;
    for (const i of all('[data-pid]', list)) { const a = was.get(i.dataset.pid!), b = i.getBoundingClientRect().left; if (a == null) i.animate([{ opacity: 0, transform: 'scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }); else if (Math.abs(a - b) > 1) i.animate([{ transform: `translateX(${a - b}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.2,1)' }); }
  }
  /** Somebody's activity changed. Home is redrawn under the sheet, and the sheet says the new thing where the old one stood. */
  function changed(p?: Person | null) {
    row(); all('[data-cn-live]').forEach((x) => { x.innerHTML = H.liveHtml(w); }); all('[data-cn-cont]').forEach((x) => { x.innerHTML = H.contHtml(w); }); all('[data-cn-meet]').forEach((x) => { x.innerHTML = H.meetHtml(w); });
    const a = $('#cn-add [data-cn-addlist]'); if (a) a.innerHTML = H.addHtml(w);
    if (who && surf.level && el.dataset.room == null) { fill(who, true); if (p === who && motion() === 'fluid') for (const s of ['.cn-q__t', '.cn-q__a', '.cn-p__a', '.cn-p__c']) $(s, el)?.animate([{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 }); surf.refit(); }
  }
  function fill(p: Person, same = false) {
    const r = H.room(w, H.shown(w, p).s), art = r ? r.art : p.banner; who = p;
    $('[data-cn-q]', el).innerHTML = H.quickHtml(w, p); $('[data-cn-p]', el).innerHTML = H.profileHtml(w, p); $('[data-cn-p] h2', el).id = 'cn-ph';
    $('[data-cn-face]', el).innerHTML = facePic(p.photo || null, '', false, p.name) + H.mark(H.shown(w, p)); $('[data-cn-face]', el).dataset.state = r ? 'session' : '';
    $('[data-cn-name]', el).textContent = p.name;
    // The profile wears its owner's own picture; a Session, its artwork, only while it is what you are looking at.
    const two = all('[data-cn-art] > i', el); two[0]!.style.backgroundImage = `url("${H.artUrl(art)}")`; two[1]!.style.backgroundImage = `url("${H.artUrl(p.banner)}")`;
    const light = $('[data-cn-light]', el); void softLight(H.artUrl(p.banner)).then((u) => { if (who === p) light.style.backgroundImage = u ? `url(${u})` : ''; });
    if (!same) { tabNow = 0; surf.scroller.scrollTop = 0; } tab(tabNow); sounds();
  }
  function open(id: string, from: HTMLElement | null, to: Level = 1) {
    const p = H.by(w, id); if (!p) return; const add = $<HTMLDialogElement>('#cn-add'); if (add?.open) { closeSheet(add); }
    if (surf.level && who && who !== p) { trail.push(who.id); swap(() => fill(p)); surf.refit(); return; }
    fill(p); surf.go(to, from);
  }
  const swap = (f: () => void) => { f(); if (motion() === 'fluid') $('[data-cn-scroll]', el).animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 220, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  const back = () => { const id = trail.pop(); if (id) { swap(() => fill(H.by(w, id))); surf.refit(); } else surf.go(0); };

  /* ---------- tabs, and the small menu ---------- */
  let tabNow = 0;
  function tab(i: number) {
    tabNow = i; const bar = $('.cn-tabs', el); if (!bar) return; const b = all('[role=tab]', bar);
    b.forEach((x, k) => { x.setAttribute('aria-selected', String(k === i)); x.tabIndex = k === i ? 0 : -1; $('#cn-pn' + k, el).hidden = k !== i; });
    const t = b[i]!, l = $('i', bar); l.style.transform = `translateX(${t.offsetLeft + t.offsetWidth / 2 - 50}px) scaleX(${(t.offsetWidth * 0.5) / 100})`;
  }
  const pop = $('[data-cn-menu]');
  function menu(b: HTMLElement | null) {
    if (!b || !who) { pop.hidden = true; return; } const p = who;
    pop.innerHTML = `<button type="button" role="menuitem" data-cn-go="follow" data-who="${p.id}">${p.following ? 'Unfollow' : 'Follow'} ${esc(H.first(p))}<small>${p.following ? 'Their posts leave Following' : 'Their posts come to Following'}</small></button>` + (p.rel === 'connected' ? `<button type="button" role="menuitem" data-cn-go="remove" data-who="${p.id}">Remove connection<small>Following stays as it is</small></button>` : '') + '<button type="button" role="menuitem" data-cn-say="your phone’s share sheet">Share profile</button>';
    pop.hidden = false; const r = b.getBoundingClientRect(), h = pop.offsetHeight; pop.style.left = Math.min(innerWidth - pop.offsetWidth - 12, Math.max(12, r.right - pop.offsetWidth)) + 'px'; pop.style.top = (r.bottom + 8 + h > innerHeight - 12 ? r.top - h - 8 : r.bottom + 8) + 'px'; $('button', pop).focus({ preventScroll: true });
  }

  /* ---------- what the buttons do ---------- */
  const act: Record<string, (p: Person | null, b: HTMLElement) => void> = {
    profile: () => surf.go(2), works: () => { surf.go(3); tab(1); }, whole: () => surf.go(3),
    people: (_p, b) => say('In Opus this opens ' + (b.dataset.list === 'Mutual' ? 'the people you both know' : 'their ' + b.dataset.list!.toLowerCase())),
    message: (p) => say('In Opus this opens your messages with ' + H.first(p!)), time: (p) => say('In Opus this asks ' + H.first(p!) + ' for a time'),
    start: (p) => say(p ? 'In Opus this opens a private Session for you and ' + H.first(p) : 'In Opus this opens Start session'), invite: (p) => say('In Opus this starts a Session and invites ' + H.first(p!)),
    connect: (p) => { p!.rel = 'sent'; changed(p); }, withdraw: (p) => { p!.rel = 'none'; changed(p); },
    accept: (p) => { p!.rel = 'connected'; p!.now = { k: 'available', label: 'Available to collaborate' }; p!.note = ''; changed(p); setBadge('[data-hdr-home]', w.amount === 'full' ? 2 : 0); if (!surf.level) say('Connected with ' + H.first(p!)); },
    decline: (p) => { p!.rel = 'none'; changed(p); surf.go(0); },
    follow: (p) => { p!.following = !p!.following; p!.n[1] += p!.following ? 1 : -1; changed(p); say((p!.following ? 'Following ' : 'You no longer follow ') + H.first(p!)); },
    remove: (p) => { p!.rel = 'none'; changed(p); say('Connection removed' + (p!.following ? '. You still follow ' + H.first(p!) : '')); },
    ask: (_p, b) => { const r = H.room(w, b.dataset.room)!; r.seat = 'asked'; const h = H.by(w, r.host); changed(h); later(2600, () => { if (r.seat !== 'asked') return; r.seat = 'invited'; changed(h); if (who !== h) say(H.first(h) + ' let you in'); }); },
    unask: (_p, b) => { const r = H.room(w, b.dataset.room)!; r.seat = 'ask'; changed(H.by(w, r.host)); },
    join: (_p, b) => { const r = H.room(w, b.dataset.room)!, h = H.by(w, r.host), box = $('[data-cn-room]', el); if (!surf.level) fill(h); el.dataset.room = ''; box.innerHTML = H.roomHtml(w, r); box.style.setProperty('--art', `url("${H.artUrl(r.art)}")`); box.hidden = false; r.seat = 'in'; surf.go(3, b); if (motion() === 'fluid') all('li', box).forEach((x, i) => x.animate([{ opacity: 0, transform: 'scale(.8)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: 80 + i * 40, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards' })); },
    leave: (_p, b) => { H.room(w, b.dataset.room)!.seat = 'left'; surf.go(0); changed(); },
  };
  const box = $('[data-cn-room]', el); new MutationObserver(() => { if (el.hidden) { box.hidden = true; } }).observe(el, { attributes: true, attributeFilter: ['hidden'] });
  document.addEventListener('click', (e) => {
    const t = e.target as HTMLElement, b = t.closest<HTMLElement>('[data-cn], [data-cn-go], [data-cn-play], [data-cn-tab], [data-cn-more], [data-cn-add], [data-cn-say], [data-cn-back], [data-cn-do], [data-cn-set]');
    if (!pop.hidden && !t.closest('[data-cn-more]')) menu(null);
    if (!b) return; const d = b.dataset;
    if (d.cn) open(d.cn, b); else if (d.cnPlay) { const s = snds.get(d.cnPlay)!; win.opusPlayer?.toggle({ src: s.src, title: s.title, by: s.by, cover: H.artUrl(s.art), href: '/sounds', ms: s.ms }); }
    else if (d.cnTab) { tab(Number(d.cnTab)); if (surf.level === 2) surf.go(3); } else if ('cnMore' in d) menu(pop.hidden ? b : null); else if ('cnAdd' in d) openSheet($<HTMLDialogElement>('#cn-add')); else if (d.cnSay) say('In Opus this opens ' + d.cnSay); else if ('cnBack' in d) back();
    else if (d.cnDo) scene(d.cnDo); else if (d.cnSet) option(d.cnSet);
    else if (d.cnGo) act[d.cnGo]?.(d.who ? H.by(w, d.who) : null, b);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && surf.level && !document.querySelector('dialog[open]')) { e.preventDefault(); if (!pop.hidden) menu(null); else back(); }
    const t = (e.target as HTMLElement).closest?.('[data-cn-tab]'); if (t && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { tab((tabNow + (e.key === 'ArrowRight' ? 1 : 3)) % 4); all('[data-cn-tab]', el)[tabNow]!.focus(); }
    if (e.key === 'Tab' && surf.level) { const f = all('button:not([disabled]), a[href]', el).filter((x) => x.offsetParent && getComputedStyle(x).visibility !== 'hidden'); const a = f[0], z = f[f.length - 1]; if (e.shiftKey && (document.activeElement === a || document.activeElement === el)) { e.preventDefault(); z?.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a?.focus(); } }
  });
  /** Someone who wrote a post is a profile, not a glance: it opens whole, over the place it was pressed. */
  win.__hmGo = (href) => { const id = href.replace(/^\//, '').split(/[/?#]/)[0]!; if (!w.people.some((p) => p.id === id)) return false; open(id, document.activeElement as HTMLElement, 3); return true; };
  function sounds() { const s = win.opusPlayer?.state(); for (const b of all('[data-cn-play]')) { const x = snds.get(b.dataset.cnPlay!)!, mine = s?.src === x.src; b.classList.toggle('is-playing', !!mine && !!s?.playing); b.style.setProperty('--f', mine && s?.d ? (s.t / s.d).toFixed(4) : '0'); } }
  addEventListener('opus:player', sounds);

  /* ---------- a computer: a glance on hover ---------- */
  const peek = $('[data-cn-peek]'); let soon = 0;
  if (matchMedia('(hover: hover)').matches) {
    document.addEventListener('pointerover', (e) => { const b = (e.target as HTMLElement).closest?.<HTMLElement>('[data-online-list] [data-cn]'); clearTimeout(soon); if (!b || surf.level || innerWidth < 961) { peek.hidden = true; return; }
      soon = window.setTimeout(() => { const p = H.by(w, b.dataset.cn!), r = H.room(w, H.shown(w, p).s), at = b.getBoundingClientRect(); if (surf.level) return; peek.innerHTML = `<b>${esc(p.name)}</b><span>${esc(r ? r.title : p.role)}</span><small>${esc(r ? `${r.in.length} of ${r.cap} · Looking for ${r.need}` : H.activity(w, p) || mutualOr(p))}</small>`; peek.hidden = false; peek.style.left = Math.max(12, at.left + at.width / 2 - peek.offsetWidth / 2) + 'px'; peek.style.top = at.bottom + 6 + 'px'; }, 320); });
    document.addEventListener('pointerdown', () => { clearTimeout(soon); peek.hidden = true; });
  }
  const mutualOr = (p: Person) => H.mutualWords(w, p) || 'Offline';

  /* ---------- the review sheet: options, things that happen, and the fifteen scenarios ---------- */
  function paint() { all('[data-cn-set]').forEach((b) => { const [k, v] = b.dataset.cnSet!.split(':'); b.setAttribute('aria-pressed', String(set(k!) === v)); }); }
  function option(kv: string) { const [k, v] = kv.split(':') as [string, string], u = new URL(location.href); u.searchParams.set(k, v); u.searchParams.delete('s'); if (k === 'n' || k === 'k') { location.replace(u); return; } root.setAttribute('data-hm-' + k, v); if (k === 't') { root.dataset.theme = root.dataset.themePref = v; } history.replaceState(history.state, '', u); paint(); }
  const now = (id: string, n: Now) => { const p = H.by(w, id); p.now = n; changed(p); };
  const face = (id: string) => $(`[data-online-list] [data-cn="${id}"]`);
  const end = () => { const i = w.rooms.findIndex((r) => r.id === 'late'); if (i < 0) return; w.rooms.splice(i, 1); H.by(w, 'sol').now = { k: 'online' }; now('dre', H.by(w, 'dre').rel === 'connected' ? { k: 'available', label: 'Available to collaborate' } : { k: 'online' }); };
  const SCENES: Record<string, [string, string, () => void]> = {
    1: ['new', 'audio', () => {}], 2: ['three', 'audio', () => {}], 3: ['full', 'mixed', () => {}], 4: ['full', 'audio', () => {}], 5: ['full', 'mixed', () => scrollTo({ top: 620, behavior: 'smooth' })],
    6: ['full', 'audio', () => open('dre', face('dre'))], 7: ['full', 'audio', () => open('maya', face('maya'))], 8: ['full', 'audio', () => { open('imani', face('imani')); }],
    9: ['full', 'audio', () => { open('theo', face('theo')); later(1100, () => surf.go(2)); }], 10: ['full', 'audio', () => { open('maya', face('maya')); later(900, () => surf.go(2)); later(2200, () => surf.go(3)); }],
    11: ['full', 'mixed', () => { scrollTo(0, 900); $('[data-online-list]').scrollLeft = 260; later(500, () => open('theo', null, 3)); later(2400, () => surf.go(0)); }],
    12: ['three', 'audio', () => open('ada', face('ada'))], 13: ['full', 'audio', () => open('wren', $('.cn-ask'))], 14: ['full', 'audio', () => open('theo', face('theo'), 2)], 15: ['full', 'audio', () => open('marlon', face('marlon'))],
    end: ['', '', () => later(3000, end)], away: ['', '', () => later(3000, () => now('maya', { k: 'off', seen: 'Active just now' }))], hide: ['', '', () => later(3000, () => now('theo', { k: 'private' }))],
  };
  function scene(k: string) {
    const s = SCENES[k]; if (!s) return; const sheet = $<HTMLDialogElement>('#cn-review'); if (sheet.open) closeSheet(sheet); if (surf.level) surf.go(0);
    if (s[0] && !fresh) { const u = new URL(location.href); u.searchParams.set('n', s[0]); u.searchParams.set('k', s[1]); u.searchParams.set('s', k); location.replace(u); return; } // each starts from its own untouched Home
    fresh = false; if (!s[0]) say('In three seconds. Open their portrait now.'); later(s[0] ? 350 : 0, s[2]);
  }
  let fresh = true;
  paint();

  dispatchEvent(new CustomEvent('opus:me', { detail: { me: { name: 'Bogo', photo: w.me.photo, verified: true, handle: 'bogo' }, discord: 'bogo' } }));
  $('#app-rail a[href="/account/world"]')?.setAttribute('aria-current', 'page'); dispatchEvent(new Event('resize'));
  setBadge('[data-hdr-home]', w.amount === 'full' ? 3 : w.amount === 'three' ? 1 : 0); setBadge('[data-hdr-msg]', w.amount === 'full' ? 1 : 0);
  initFeed(); initOnline(); bars(); feeds();
  addEventListener('hm:top', () => surf.level ? surf.go(0) : scrollTo({ top: 0, behavior: motion() === 'fluid' ? 'smooth' : 'auto' }));
  const s = new URLSearchParams(location.search).get('s'); if (s) scene(s); fresh = false;
}
