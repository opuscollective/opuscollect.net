/**
 * Quick Actions in the browser: what a press does, the one sheet they share (Customize, Request feedback, Record
 * idea), where Create's rows lead and Home's section. Create itself, opening and closing, is create-menu.ts. Started once by the shell (AppRail.astro); it survives soft
 * navigation. What exists and who may use it is src/lib/quick-actions.ts and never decided here.
 *
 * An action is a link (`[data-qa]`) that works by itself. Here it is done where the member already is when that is
 * quicker: the file picker, the composer, the recorder. Files never skip a step: the upload page still asks who can hear
 * it and whose it is.
 */
import { ACTION, MAX_PINS, actionIcon, findActions, isAction, linkOf, withPins, type ActionKey, type QuickState } from '@/lib/quick-actions';
import { homeHtml, lineHtml } from '@/lib/quick-actions-html';
import { ACCEPT } from '@/lib/demos';
import { softPlace } from '@/lib/soft-place';
import { dur, motion } from '@/lib/motion';
import { closeSheet, openSheet, toast } from './ui';
import { flip } from './interact/leave';
import { reorder } from './interact/reorder-marked';

type State = QuickState & { uid: string; handle: string | null; at: number };
type View = 'edit' | 'feedback' | 'record';
const KEY = 'opus.qa.v1', FRESH = 10 * 60_000;
const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s);

let state: State | null = null, got = 0;
/** Recording needs a microphone the browser will share; where it can't, the action is not drawn. */
const canRecord = () => !!navigator.mediaDevices?.getUserMedia && 'AudioWorkletNode' in window;
const fit = (s: State): State => { if (canRecord()) return s; const no = (k: ActionKey) => k !== 'idea'; return { ...s, pins: s.pins.filter(no), rest: s.rest.filter(no), start: s.start.filter(no), steps: s.steps.filter((x) => x.key !== 'idea') }; };
const remember = () => { try { localStorage.setItem(KEY, JSON.stringify({ got, state })); } catch { /* private window */ } };
const recall = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null') as { got: number; state: State } | null; if (v?.state && Array.isArray(v.state.pins) && [...v.state.pins, ...v.state.rest].every(isAction)) { state = v.state; got = v.got; } } catch { /* nothing kept */ } };
const use = (s: State) => {
  // Saved a moment ago here, and the answer is from before that reached every copy of the store: ours is the newer one.
  if (state && state.uid === s.uid && state.at > s.at && Date.now() - state.at < 120_000) s = { ...withPins(s, state.own ? state.pins : null), at: state.at };
  state = fit(s); got = Date.now(); remember(); paint();
};
let asking: Promise<void> | null = null;
const load = (force = false): Promise<void> => {
  if (!force && state && Date.now() - got < FRESH) return Promise.resolve();
  return (asking ??= fetch('/api/quick-actions', { credentials: 'same-origin' }).then(async (r) => { if (r.ok) use((await r.json()) as State); }).catch(() => undefined).finally(() => { asking = null; }));
};

// ---------- saving: at once here, a moment later on Opus ----------
let timer = 0, unsaved = false;
const send = async () => {
  clearTimeout(timer); if (!unsaved || !state) return;
  unsaved = false;
  const body = JSON.stringify(state.own ? { pins: state.pins } : { reset: true });
  const r = await fetch('/api/quick-actions', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'content-type': 'application/json' }, body }).catch(() => null);
  if (!r?.ok) { unsaved = true; toast('Your actions aren’t saved yet.', { error: true, action: { label: 'Try again', run: () => void send() } }); return; }
  if (!unsaved) { const s = (await r.json()) as State; use(s); say('Saved'); }
};
const setPins = (pins: ActionKey[] | null) => {
  if (!state) return;
  state = { ...withPins(state, pins), at: Date.now() }; unsaved = true; remember(); paint();
  clearTimeout(timer); timer = window.setTimeout(() => void send(), 600);
};

// ---------- drawing ----------
/** Create's rows are always the same five in the same order. Only what cannot work on this build or this device is left out; one step away, a row says which step. */
function paintCreate(s: State) {
  document.querySelectorAll<HTMLAnchorElement>('[data-create-menu] [data-qa]').forEach((r) => {
    const k = r.dataset.qa as ActionKey, on = s.pins.includes(k) || s.rest.includes(k), step = s.steps.find((x) => x.key === k);
    r.hidden = !on && !step; r.href = step ? step.href : linkOf(k, s);
  });
}
function paint() {
  if (!state) return;
  paintCreate(state);
  document.querySelectorAll<HTMLElement>('[data-qa-home]').forEach((h) => { h.innerHTML = (h.dataset.qaHome === 'line' ? lineHtml : homeHtml)(state!); h.hidden = !state!.pins.length; });
}

// ---------- going ----------
const win = window as unknown as { opusGo?: (href: string) => boolean };
const go = (href: string) => { if (!win.opusGo || win.opusGo(href) === false) location.href = href; };
/** Runs once the sheet is away and its step of history with it. */
const after = (d: HTMLDialogElement, fn: () => void) => {
  let ran = false; const once = () => { if (!ran) { ran = true; fn(); } };
  d.addEventListener('close', () => { addEventListener('popstate', () => setTimeout(once), { once: true }); setTimeout(once, 160); }, { once: true });
  closeSheet(d);
};
/** To a page, from wherever the press was. With the sheet open, a page that loads takes the sheet's own place in history, so Back is one press. */
const leaveTo = (href: string) => {
  const d = sheet(), u = new URL(href, location.href);
  if (!d?.open) go(href);
  else if (softPlace(u.pathname)) after(d, () => go(href));
  else location.replace(href);
};

// ---------- what a press does ----------
let picker: HTMLInputElement | null = null;
/** The device's own file picker, at once. The chosen file is waiting on the upload page (hand-off.ts). */
export function pickAudio(need = '') {
  picker?.remove();
  const i = (picker = document.createElement('input'));
  i.type = 'file'; i.accept = ACCEPT; i.hidden = true; i.dataset.qaFile = '';
  i.addEventListener('change', () => { const f = i.files?.[0]; if (f) void bring(f, need); });
  document.body.append(i); i.click();
}
async function bring(file: File, need: string) {
  const { problemWith } = await import('./demo-upload');
  const wrong = problemWith(file);
  if (wrong) { toast(wrong, { error: true }); return; }
  const base = '/sounds/new?kind=demo' + (need ? '&need=' + need : '');
  try { const { holdFile } = await import('./hand-off'); await holdFile(state!.uid, file); leaveTo(base + '&file=1'); }
  catch { leaveTo(base); } // this browser keeps nothing between pages: the page asks for the file itself
}

const composer = () => (document.querySelector('[data-sheet-open="fd-new"]') ? $<HTMLDialogElement>('dialog#fd-new') : null);
/** `ref`: one of the member's own things, already in the post when it opens (Share, on a Sound). */
function compose(attach: boolean, ref = ''): boolean {
  const d = composer(); if (!d) return false;
  const mine = sheet();
  // Over the sheet, then the sheet goes: the keyboard only rises for a field focused within the press itself.
  openSheet(d); $('[data-new-text]', d)?.focus({ preventScroll: true });
  if (ref) d.dispatchEvent(new CustomEvent('opus:attach', { detail: ref }));
  else if (attach) { const b = $<HTMLButtonElement>('[data-new-ref]', d); if (b && !b.disabled && $('[data-new-attach]', d)?.hidden) b.click(); }
  if (mine?.open) {
    mine.close();
    d.addEventListener('close', () => setTimeout(() => { if (!document.querySelector('dialog[open]') && history.state?.sheet) history.back(); }, 90), { once: true });
  }
  return true;
}
const later = (key: ActionKey, ref = '') => { try { sessionStorage.setItem('opus.compose', ref ? key + ' ' + ref : key); } catch { /* private window */ } };

/** Does it here when that is possible; false = follow the link. `pressed`: a real press, which the file picker and the microphone need. */
function act(key: ActionKey, pressed: boolean, ref = ''): boolean {
  const step = state!.steps.find((x) => x.key === key);
  if (step) { toast(step.why + '.', { action: { label: step.go, run: () => go(step.href) } }); return true; }
  switch (ACTION[key].behaviour) {
    case 'file': if (!pressed) return false; pickAudio(); return true;
    case 'compose': case 'attach':
      if (!compose(ACTION[key].behaviour === 'attach', ref)) { later(key, ref); leaveTo('/account/world'); }
      return true;
    case 'feedback': show('feedback'); return true;
    case 'record': if (!canRecord()) return false; show('record', pressed); return true;
    default: if (!sheet()?.open) return false; leaveTo(linkOf(key, state!)); return true;
  }
}

/** Arriving with something to start: from another page here (New post), or by an action's own address (`?do=`). */
function arrive() {
  let key: string | null = null;
  try { key = sessionStorage.getItem('opus.compose'); sessionStorage.removeItem('opus.compose'); } catch { /* private window */ }
  const u = new URL(location.href), asked = /^\/account\/(world|yours)$/.test(u.pathname) ? u.searchParams.get('do') : null;
  if (asked !== null) { u.searchParams.delete('do'); history.replaceState(history.state, '', u.pathname + u.search + u.hash); key = asked; }
  const [name, ref = ''] = (key ?? '').split(' ');
  if (!isAction(name)) return;
  const want = name;
  void load().then(() => {
    if (!state || ![...state.pins, ...state.rest].includes(want)) return;
    if (!/compose|attach/.test(ACTION[want].behaviour)) { act(want, false); return; }
    let n = 0; const open = () => { if (!compose(ACTION[want].behaviour === 'attach', ref) && ++n < 12) setTimeout(open, 150); };
    setTimeout(open, 200);
  });
}

// ---------- the sheet ----------
const sheet = () => $<HTMLDialogElement>('dialog#qa-sheet');
let view: View = 'edit', first: View = 'edit', stop: (() => void) | null = null;
const TITLES: Record<View, string> = { edit: 'Quick actions', feedback: 'Request feedback', record: 'Record idea' };
const say = (t: string) => { const l = $('[data-qa-say]'); if (l) l.textContent = t; };
const esc = (t: string) => t.replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');

function show(v: View, pressed = false) {
  const d = sheet(); if (!d) return;
  const body = $('[data-qa-body]', d)!, was = d.open;
  stop?.(); stop = null;
  if (!was) first = v;
  view = v; d.dataset.view = v; say('');
  $('#qa-h', d)!.textContent = TITLES[v];
  $('[data-qa-back]', d)!.hidden = v === first;
  $('[data-qa-foot]', d)!.hidden = v !== 'edit';
  body.scrollTop = 0;
  if (v === 'edit') edit(body);
  else if (v === 'feedback') void feedback(body);
  else { body.replaceChildren(); void import('./quick-record').then((m) => { if (view === 'record') stop = m.record(body, { now: pressed, say, use: (f) => void bring(f, ''), uid: state?.uid ?? '' }); }); }
  if (!was) { openSheet(d); return; }
  if (motion() === 'fluid') body.animate([{ opacity: 0, transform: 'translateX(' + (v === first ? -14 : 14) + 'px)' }, { opacity: 1, transform: 'none' }], { duration: dur(200), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  $('#qa-h', d)!.focus({ preventScroll: true });
}

const ARROW = (up: boolean) => '<svg class="qa-ic" viewBox="0 0 256 256" aria-hidden="true"><path d="' + (up ? 'M48 160l80-80 80 80' : 'M208 96l-80 80-80-80') + '"/></svg>';
const GRIP = '<svg class="qa-ic qa-ic--dots" viewBox="0 0 256 256" aria-hidden="true"><circle cx="92" cy="60" r="12"/><circle cx="164" cy="60" r="12"/><circle cx="92" cy="128" r="12"/><circle cx="164" cy="128" r="12"/><circle cx="92" cy="196" r="12"/><circle cx="164" cy="196" r="12"/></svg>';
const PLUS = (minus: boolean) => '<svg class="qa-ic" viewBox="0 0 256 256" aria-hidden="true"><path d="M40 128h176' + (minus ? '' : 'M128 40v176') + '"/></svg>';
const rowT = (k: ActionKey, small: string) => '<span class="qa-pic">' + actionIcon(k) + '</span><span class="qa-t"><b>' + ACTION[k].name + '</b><small>' + small + '</small></span>';

/** Customize: the pinned ones in order, the others to add, and anything one step away. Every change saves itself. */
function edit(body: HTMLElement) {
  if (!state) { body.innerHTML = '<p class="qa-note">Loading</p>'; void load().then(() => { if (view === 'edit' && state) edit(body); }); return; }
  body.innerHTML = '<h3 id="qa-e1">Pinned</h3><p class="qa-note">Shown on Home, and first when you search.</p><ul class="qa-list" data-pins role="list" aria-labelledby="qa-e1"></ul><h3>More</h3><p class="qa-note" data-full hidden>Four is the most. Unpin one to add another.</p><ul class="qa-list" data-more role="list"></ul><div data-steps></div><p class="sr-only" id="qa-gh">Drag, use the up and down arrow keys, or press for buttons.</p>';
  const pins = $('[data-pins]', body)!, more = $('[data-more]', body)!;
  const li = (k: ActionKey, pinned: boolean) => { const n = document.createElement('li'); n.dataset.k = k; const a = ACTION[k];
    n.innerHTML = pinned
      ? '<button type="button" class="qa-b" data-off aria-label="Unpin ' + a.name + '">' + PLUS(true) + '</button>' + rowT(k, a.line) + '<span class="qa-ud"><button type="button" class="qa-b" data-move="-1" aria-label="Move ' + a.name + ' up">' + ARROW(true) + '</button><button type="button" class="qa-b" data-move="1" aria-label="Move ' + a.name + ' down">' + ARROW(false) + '</button></span><button type="button" class="qa-b qa-grip" data-grip aria-label="Reorder ' + a.name + '" aria-describedby="qa-gh">' + GRIP + '</button>'
      : '<button type="button" class="qa-b" data-on aria-label="Pin ' + a.name + '">' + PLUS(false) + '</button>' + rowT(k, a.line);
    return n; };
  const draw = () => {
    pins.replaceChildren(...state!.pins.map((k) => li(k, true))); more.replaceChildren(...state!.rest.map((k) => li(k, false)));
    const full = state!.pins.length >= MAX_PINS; $('[data-full]', body)!.hidden = !full;
    more.querySelectorAll<HTMLButtonElement>('[data-on]').forEach((b) => { b.disabled = full; });
    pins.hidden = !state!.pins.length;
    const r = $<HTMLButtonElement>('[data-qa-reset]'); if (r) r.disabled = !state!.own;
    $('[data-steps]', body)!.innerHTML = state!.steps.length ? '<h3>One step away</h3><ul class="qa-list" role="list">' + state!.steps.map((s) => '<li class="qa-step"><span class="qa-pic">' + actionIcon(s.key) + '</span><span class="qa-t"><b>' + ACTION[s.key].name + '</b><small>' + s.why + '</small></span><a class="btn-app btn-app--sm btn-app--ghost" href="' + s.href + '">' + s.go + '</a></li>').join('') + '</ul>' : '';
  };
  draw(); redraw = draw;
  const change = (k: ActionKey, next: ActionKey[], words: string, to: string) => {
    flip(() => body.querySelectorAll<HTMLElement>('li[data-k]'), () => { setPins(next); draw(); }, { ms: 220, key: (e) => e.dataset.k });
    say(ACTION[k].name + ' ' + words);
    (body.querySelector<HTMLElement>('li[data-k="' + k + '"] ' + to) ?? $('#qa-h'))?.focus({ preventScroll: true });
  };
  body.onclick = (e) => {
    const t = e.target as Element, n = t.closest<HTMLElement>('li[data-k]'), k = n?.dataset.k as ActionKey | undefined; if (!k || !state) return;
    if (t.closest('[data-off]')) change(k, state.pins.filter((x) => x !== k), 'unpinned', '[data-on]');
    else if (t.closest('[data-on]') && state.pins.length < MAX_PINS) change(k, [...state.pins, k], 'pinned', '[data-off]');
  };
  reorder(pins, { name: (n) => ACTION[n.dataset.k as ActionKey].name, say, changed: () => { setPins([...pins.children].map((n) => (n as HTMLElement).dataset.k as ActionKey)); const r = $<HTMLButtonElement>('[data-qa-reset]'); if (r) r.disabled = false; } });
}
let redraw: (() => void) | null = null;

/** Request feedback: which Sound. Choosing one opens its own settings, where the member decides who can hear it. */
async function feedback(body: HTMLElement) {
  body.innerHTML = '<ul class="qa-list" aria-busy="true">' + '<li class="qa-skel"><span class="skel"></span><span class="skel"></span></li>'.repeat(3) + '</ul>';
  type S = { title: string; kind: string; art: string | null; audience: string; asking: boolean; href: string };
  const got = await fetch('/api/quick-actions?for=feedback', { credentials: 'same-origin' }).then(async (r) => (r.ok ? ((await r.json()) as { sounds: S[] }).sounds : null)).catch(() => null);
  if (view !== 'feedback') return;
  if (!got) { body.innerHTML = '<div class="state state--plain"><h3>Your Sounds didn’t load.</h3><div class="state__acts"><button type="button" class="btn-app btn-app--ghost" data-again>Try again</button></div></div>'; $('[data-again]', body)!.onclick = () => void feedback(body); return; }
  body.innerHTML = (got.length ? '<ul class="qa-list" role="list">' + got.map((s) => '<li><a class="qa-row" href="' + esc(s.href) + '"><span class="qa-art' + (s.art ? '' : ' st-blank') + '"' + (s.art ? ' style="background-image:url(&quot;' + esc(s.art) + '&quot;)"' : '') + '></span><span class="qa-t"><b>' + esc(s.title) + '</b><small>' + esc(s.kind + ' · ' + (s.asking ? 'Open for feedback' : s.audience)) + '</small></span></a></li>').join('') + '</ul>' : '<p class="qa-note qa-note--top">Upload something unfinished, then choose who can hear it.</p>')
    + '<button type="button" class="btn-app btn-app--block' + (got.length ? ' btn-app--ghost' : '') + '" data-up>Upload a new one</button>';
  $('[data-up]', body)!.onclick = () => pickAudio('feedback');
}

// ---------- search ----------
/** Actions as rows for the search panel: the pinned ones with nothing typed, else the ones whose words begin with what was. */
export function actionRows(q: string): HTMLAnchorElement[] {
  if (!state) return [];
  return (q.trim() ? findActions(q, state) : state.pins).map((k) => {
    const a = document.createElement('a');
    a.className = 'rsp__row rsp__row--qa'; a.href = linkOf(k, state!); a.dataset.qa = k;
    a.innerHTML = '<span class="rsp__pic rsp__pic--pin">' + actionIcon(k) + '</span><span class="rsp__w"><span class="rsp__n"><span class="rsp__nt">' + ACTION[k].name + '</span></span><span class="rsp__s">' + ACTION[k].line + '</span></span>';
    return a;
  });
}

let begun = false;
export function initQuickActions() {
  if (begun) return; begun = true;
  recall(); paint();
  // Before the page's own links are followed (soft-nav.ts leaves a press alone once it is answered).
  document.addEventListener('click', (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const t = e.target as Element | null, a = t?.closest?.<HTMLElement>('[data-qa]');
    if (a && isAction(a.dataset.qa)) { if (state && act(a.dataset.qa, true, a.dataset.ref)) e.preventDefault(); return; }
    if (t?.closest('[data-qa-edit]')) { show('edit'); return; }
    if (t?.closest('[data-qa-back]')) { show(first); return; }
    if (t?.closest('[data-qa-reset]')) { flip(() => document.querySelectorAll<HTMLElement>('#qa-sheet li[data-k]'), () => { setPins(null); redraw?.(); }, { ms: 220, key: (x) => x.dataset.k }); say('Defaults restored'); return; }
    // A row in the sheet that opens a page (a Sound, a step to finish).
    const link = t?.closest<HTMLAnchorElement>('#qa-sheet a[href]');
    if (link) { e.preventDefault(); leaveTo(link.getAttribute('href')!); }
  }, true);
  sheet()?.addEventListener('close', () => { stop?.(); stop = null; redraw = null; void send(); });
  addEventListener('pagehide', () => void send());
  addEventListener('storage', (e) => { if (e.key === KEY && !unsaved) { recall(); paint(); } });
  // Someone else signed in on this device, or the shell just refreshed its counts and this is getting old.
  addEventListener('opus:me', (e) => { const me = (e as CustomEvent<{ me?: { handle?: string } | null }>).detail?.me; void load(!!state && !!me && me.handle !== state.handle); });
  // Home comes with its own answer, read as the page was made.
  const seed = () => { const el = $('[data-qa-seed]') ?? $('[data-qa-home]'); if (!el?.dataset.state) return; try { const s = JSON.parse(el.dataset.state) as State; delete el.dataset.state; if (!unsaved) use(s); } catch { /* the ordinary request answers */ } };
  seed(); arrive();
  if (!state) void load();
  addEventListener('opus:page', () => { seed(); paint(); arrive(); });
}
