/**
 * The scheduler (WhenPicker.astro; rules in src/lib/when.ts). `mountWhen` turns the closed line into a working picker and
 * gives the page a small handle: the zone the choice is made in, whose clocks to show beside it, and what was chosen.
 * Every change counts at once, so closing it any way keeps it. Keyboard: the calendar moves with the arrows (Page Up and
 * Down for months), each wheel with up and down, and the time can simply be typed.
 */
import { addDays, localDay, weekdayOf } from '@/lib/booking-time';
import { zoneLabel } from '@/lib/clock';
import { esc } from '@/lib/html';
import { roomIcon as ic } from '@/lib/room-icons';
import { AHEAD_DAYS, LENGTHS, LEN_MAX, LEN_MIN, addMonths, clockText, dayName, endsText, firstWhen, fullDay, hhmm, instants, lengthText, monthDays, monthName, rangeText, readTime, zoneLines, type When, type Zone } from '@/lib/when';

export interface WhenOpts {
  /** The zone the time is said in. Defaults to the reader's own. */
  tz?: string;
  /** What that zone is called here: "London" for a studio there. Said only when it isn't the reader's own time. */
  place?: string | null;
  /** The length is chosen somewhere else (or not at all), so only a start is asked. */
  startOnly?: boolean;
  /** A length known elsewhere, to say where it ends. */
  len?: number;
  others?: Zone[];
  value?: When | null;
  changed?: (w: When) => void;
}
export interface WhenPicker {
  value(): When; start(): number; end(): number; tz(): string;
  set(w: Partial<When>): void; zone(tz: string, place?: string | null): void; others(z: Zone[]): void;
  /** Said under the line until the choice changes; empty clears it. */
  say(text: string): void; open(): void; past(): boolean;
}
export const myZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const desk = () => matchMedia('(min-width: 721px) and (pointer: fine), (min-width: 961px)').matches;
const ROW = 40, WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], MINS = Array.from({ length: 12 }, (_, i) => i * 5), HALF = ['AM', 'PM'];

export function mountWhen(root: HTMLElement, o: WhenOpts = {}): WhenPicker {
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s);
  const mine = myZone(), btn = $<HTMLButtonElement>('[data-wn-open]')!, zones = $('[data-wn-zones]')!;
  let tz = o.tz ?? mine, place = o.place ?? null, others = o.others ?? [], note = '', touched = !!o.value, d: HTMLDialogElement | null = null, draw = () => {};
  let w: When = o.value ?? firstWhen(Date.now(), tz, o.len ?? 120);
  const today = () => localDay(Date.now(), tz), last = () => addDays(today(), AHEAD_DAYS);
  const len = () => (o.startOnly && o.len === undefined ? 0 : w.len);
  const past = () => instants(w, tz).start < Date.now();
  const lines = () => zoneLines({ ...w, len: len() }, tz, [{ tz: mine, you: true }, ...others]);
  const zoneHtml = () => {
    const l = lines(), base = l.length ? `<li class="wn__base">${ic('globe')}<span>${esc(place ? `${place} time` : zoneLabel(tz))}</span></li>` : '';
    return (note || past() ? `<li class="wn__note" role="alert">${esc(note || 'That time has already passed.')}</li>` : '') + base
      + l.map((x) => `<li>${ic(x.sky)}<span><b>${esc(x.who === 'You' ? 'Your time' : x.who)}</b>${x.place ? ` <i>${esc(x.place)}</i>` : ''}</span><span class="wn__zt">${esc(x.time)}${x.day ? `<small>${esc(x.day)}</small>` : ''}</span></li>`).join('');
  };
  const paint = () => {
    $<HTMLInputElement>('[data-wn-day]')!.value = w.day; $<HTMLInputElement>('[data-wn-start]')!.value = hhmm(w.start);
    const e = $<HTMLInputElement>('[data-wn-end]'); if (e) e.value = o.startOnly ? '' : hhmm(w.start + w.len);
    const day = dayName(w.day, today()), time = o.startOnly ? clockText(w.start) : rangeText(w.start, w.len);
    $('[data-wn-day-text]')!.textContent = day; $('[data-wn-time-text]')!.innerHTML = esc(time) + (o.startOnly ? '' : `<span class="wn__len"> · ${esc(lengthText(w.len))}</span>`);
    btn.setAttribute('aria-label', `${root.dataset.label ?? 'When'}: ${day}, ${time}${o.startOnly ? '' : ', ' + lengthText(w.len)}. Change`);
    zones.innerHTML = zoneHtml(); zones.hidden = !zones.childElementCount;
    draw();
  };
  const set = (x: Partial<When>, by = true) => {
    const n = { ...w, ...x }; if (n.day === w.day && n.start === w.start && n.len === w.len) return;
    w = n; if (by) { touched = true; note = ''; } paint(); if (by) { o.changed?.(w); root.dispatchEvent(new Event('change', { bubbles: true })); }
  };

  const open = () => {
    if (d) return;
    const big = desk(), id = 'wn' + Math.random().toString(36).slice(2, 7);
    d = document.createElement('dialog'); d.className = 'sheet wn-d' + (big ? ' wn-d--pop' : ''); d.setAttribute('aria-label', root.dataset.label ?? 'When'); if (o.startOnly) d.toggleAttribute('data-start-only', true);
    const wheel = (k: string, label: string, list: string[]) => `<div class="wn-w" data-w="${k}" role="spinbutton" tabindex="0" aria-label="${label}">${list.map((x) => `<span aria-hidden="true">${x}</span>`).join('')}</div>`;
    d.innerHTML = `<div class="sheet__head wn-d__h"><h2>${esc(root.dataset.label ?? 'When')}</h2><button class="btn-app btn-app--sm" type="button" data-done>Done</button></div>
<div class="sheet__body wn-d__b">
  <section class="wn-c" aria-label="Day">
    <div class="wn-c__h"><h3 id="${id}m" aria-live="polite"></h3><button class="icon-btn" type="button" data-by="-1" aria-label="Previous month">${ic('left')}</button><button class="icon-btn" type="button" data-by="1" aria-label="Next month">${ic('right')}</button></div>
    <table class="wn-c__g" role="grid" aria-labelledby="${id}m"><thead><tr>${WD.map((x) => `<th scope="col" abbr="${x}">${x[0]}</th>`).join('')}</tr></thead><tbody></tbody></table>
    <button class="wn-c__today" type="button" data-today>Today</button>
  </section>
  <section class="wn-t" aria-label="Time">
    <div class="wn-t__r"><label for="${id}s">Starts</label><input class="wn-in" id="${id}s" data-in="start" autocomplete="off" enterkeyhint="done" spellcheck="false" /></div>
    <div class="wn-ws"${big ? '' : ' data-big'}>${wheel('h', 'Hour', HOURS.map(String))}${wheel('m', 'Minute', MINS.map((x) => String(x).padStart(2, '0')))}${wheel('p', 'AM or PM', HALF)}</div>
    ${o.startOnly ? '' : `<div class="wn-l" role="radiogroup" aria-label="How long">${LENGTHS.map((x) => `<button type="button" role="radio" data-len="${x}">${lengthText(x)}</button>`).join('')}<button type="button" role="radio" data-len="custom">Custom</button></div>
    <div class="wn-t__r wn-t__more" data-more hidden><label for="${id}e">Ends</label><span class="wn-by"><button type="button" data-more-by="-15" aria-label="15 minutes shorter">${ic('minus')}</button><output data-len-text></output><button type="button" data-more-by="15" aria-label="15 minutes longer">${ic('plus')}</button></span><input class="wn-in" id="${id}e" data-in="end" autocomplete="off" enterkeyhint="done" spellcheck="false" /></div>
    <p class="wn-t__e" data-ends aria-live="polite"></p>`}
  </section>
  <ul class="wn__z" role="list" data-z hidden></ul>
</div>`;
    const q = <T extends HTMLElement = HTMLElement>(s: string) => d!.querySelector<T>(s);
    let month = w.day, at = w.day, custom = !o.startOnly && !LENGTHS.some((x) => x === w.len), busy = false;
    const body = q('.wn-c__g tbody')!;

    // ---- The calendar.
    let sig = '';
    const cal = (focus = false) => {
      const t = today(), max = last(), s = [month.slice(0, 7), w.day, at, t].join(); if (s === sig && !focus) return; sig = s;
      q('.wn-c__h h3')!.textContent = monthName(month);
      const days = monthDays(month); let html = '';
      for (let i = 0; i < days.length; i += 7) html += `<tr>${days.slice(i, i + 7).map((x) => {
        const out = x.slice(0, 7) !== month.slice(0, 7), no = x < t || x > max, on = x === w.day;
        return `<td role="gridcell" aria-selected="${on}">${out ? '' : `<button type="button" data-day="${x}" tabindex="${x === at ? 0 : -1}" aria-label="${x === t ? 'Today, ' : ''}${fullDay(x)}"${x === t ? ' aria-current="date"' : ''}${on ? ' data-on' : ''}${no ? ' disabled' : ''}>${Number(x.slice(8))}</button>`}</td>`;
      }).join('')}</tr>`;
      body.innerHTML = html;
      q<HTMLButtonElement>('[data-by="-1"]')!.disabled = month.slice(0, 7) <= t.slice(0, 7); q<HTMLButtonElement>('[data-by="1"]')!.disabled = month.slice(0, 7) >= max.slice(0, 7);
      const tb = q<HTMLButtonElement>('[data-today]')!; tb.hidden = w.day === t && month.slice(0, 7) === t.slice(0, 7);
      if (focus) q(`[data-day="${at}"]`)?.focus();
    };
    const go = (x: string, focus = true) => { const t = today(), max = last(); at = x < t ? t : x > max ? max : x; month = at; cal(focus); };
    body.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-day]'); if (b) { at = b.dataset.day!; set({ day: at }); cal(true); } });
    body.addEventListener('keydown', (e) => {
      const by: Record<string, () => string> = { ArrowLeft: () => addDays(at, -1), ArrowRight: () => addDays(at, 1), ArrowUp: () => addDays(at, -7), ArrowDown: () => addDays(at, 7), PageUp: () => addMonths(at, -1), PageDown: () => addMonths(at, 1), Home: () => addDays(at, -weekdayOf(at)), End: () => addDays(at, 6 - weekdayOf(at)) };
      if (by[e.key]) { e.preventDefault(); go(by[e.key]!()); }
    });
    d.querySelectorAll<HTMLElement>('[data-by]').forEach((b) => b.addEventListener('click', () => { const m = addMonths(month.slice(0, 7) + '-01', Number(b.dataset.by)); go(m.slice(0, 7) === w.day.slice(0, 7) ? w.day : m, false); }));
    q('[data-today]')!.addEventListener('click', () => { set({ day: today() }); go(today()); });

    // ---- The wheels: three columns that settle on a value. The number under the band is the choice.
    const wheels = [...d.querySelectorAll<HTMLElement>('[data-w]')];
    const idx = (k: string) => { const m = ((w.start % 1440) + 1440) % 1440; return k === 'h' ? Math.floor(m / 60) % 12 : k === 'm' ? Math.min(11, Math.round((m % 60) / 5)) : m >= 720 ? 1 : 0; };
    const take = (k: string, i: number) => {
      const h = Math.floor(w.start / 60), m = w.start % 60;
      set({ start: k === 'h' ? (h >= 12 ? 12 : 0) * 60 + i * 60 + m : k === 'm' ? h * 60 + MINS[i]! : (h % 12) * 60 + i * 720 + m });
    };
    const held = new Map<HTMLElement, number>();
    const turn = (e: HTMLElement, smooth: boolean) => {
      const i = idx(e.dataset.w!), top = i * ROW;
      e.querySelectorAll('span').forEach((s, n) => s.toggleAttribute('data-on', n === i));
      e.setAttribute('aria-valuenow', String(i)); e.setAttribute('aria-valuemin', '0'); e.setAttribute('aria-valuemax', String(e.childElementCount - 1));
      e.setAttribute('aria-valuetext', e.dataset.w === 'm' ? String(w.start % 60).padStart(2, '0') : e.children[i]!.textContent!);
      if (held.has(e) || Math.abs(e.scrollTop - top) <= 1) return;
      const glide = smooth && document.documentElement.dataset.motion !== 'off' && document.documentElement.dataset.motion !== 'reduced';
      held.set(e, -1); e.scrollTo({ top, behavior: glide ? 'smooth' : 'auto' });
      setTimeout(() => { if (held.get(e) === -1) held.delete(e); }, glide ? 420 : 40);
    };
    for (const e of wheels) {
      const k = e.dataset.w!; let by = 0;
      // A finger always wins over a wheel that is still gliding to its place.
      const mineNow = () => { if (held.get(e) === -1) held.delete(e); };
      e.addEventListener('pointerdown', mineNow, { passive: true }); e.addEventListener('touchstart', mineNow, { passive: true }); e.addEventListener('wheel', mineNow, { passive: true });
      e.addEventListener('scroll', () => {
        if (held.get(e) === -1) return; // moved by us, not by a finger
        clearTimeout(held.get(e)); const n = Math.max(0, Math.min(e.childElementCount - 1, Math.round(e.scrollTop / ROW)));
        e.querySelectorAll('span').forEach((s, i) => s.toggleAttribute('data-on', i === n));
        held.set(e, window.setTimeout(() => { held.delete(e); if (n !== idx(k)) take(k, n); else turn(e, true); }, 110));
      }, { passive: true });
      e.addEventListener('click', (ev) => { const s = (ev.target as HTMLElement).closest('span'); if (s) { const i = [...e.children].indexOf(s); clearTimeout(held.get(e)); held.delete(e); if (i !== idx(k)) take(k, i); else turn(e, true); } });
      e.addEventListener('keydown', (ev) => {
        const n = e.childElementCount, i = idx(k), step = ev.key === 'ArrowDown' ? 1 : ev.key === 'ArrowUp' ? -1 : 0;
        if (step) { ev.preventDefault(); take(k, k === 'p' ? Math.max(0, Math.min(1, i + step)) : (i + step + n) % n); return; }
        if (ev.key === 'Home' || ev.key === 'End') { ev.preventDefault(); take(k, ev.key === 'Home' ? 0 : n - 1); return; }
        if (k === 'p' && /^[ap]$/i.test(ev.key)) { take(k, /p/i.test(ev.key) ? 1 : 0); return; }
        if (/^\d$/.test(ev.key)) { // two quick digits make one number
          const x = Number(ev.key), two = by * 10 + x; by = two; setTimeout(() => { by = 0; }, 900);
          if (k === 'h') { const v = two >= 1 && two <= 12 ? two : x; if (v) take(k, v % 12); } else if (k === 'm') { const v = two < 60 ? two : x; set({ start: Math.floor(w.start / 60) * 60 + v }); }
        }
      });
    }

    // ---- Typed times, and how long.
    const inS = q<HTMLInputElement>('[data-in="start"]')!, inE = q<HTMLInputElement>('[data-in="end"]');
    const typed = (i: HTMLInputElement, use: (m: number) => void, near: () => number) => {
      const done = () => { const m = readTime(i.value, near()); i.toggleAttribute('data-bad', m === null && !!i.value.trim()); if (m !== null) use(m); if (m !== null || !i.value.trim()) show(true); };
      i.addEventListener('focus', () => i.select()); i.addEventListener('blur', () => { done(); i.removeAttribute('data-bad'); show(true); });
      i.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { e.preventDefault(); done(); i.select(); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const m = readTime(i.value, near()); if (m !== null) use((m + (e.key === 'ArrowUp' ? 15 : -15) + 1440) % 1440); show(true); }
      });
    };
    typed(inS, (m) => set({ start: m }), () => w.start);
    if (inE) typed(inE, (m) => { const n = (m - w.start + 1440) % 1440; set({ len: Math.max(LEN_MIN, Math.min(LEN_MAX, n || LEN_MIN)) }); }, () => (w.start + w.len) % 1440);
    const radios = [...d.querySelectorAll<HTMLElement>('[data-len]')];
    const pick = (b: HTMLElement) => { custom = b.dataset.len === 'custom'; if (!custom) set({ len: Number(b.dataset.len) }); show(true); };
    radios.forEach((b, i) => { b.addEventListener('click', () => pick(b)); b.addEventListener('keydown', (e) => { const s = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0; if (s) { e.preventDefault(); const n = radios[(i + s + radios.length) % radios.length]!; pick(n); n.focus(); } }); });
    d.querySelectorAll<HTMLElement>('[data-more-by]').forEach((b) => b.addEventListener('click', () => set({ len: Math.max(LEN_MIN, Math.min(LEN_MAX, w.len + Number(b.dataset.moreBy))) })));

    const show = (smooth = true) => {
      if (!d) return;
      cal(); wheels.forEach((e) => turn(e, smooth));
      if (document.activeElement !== inS || busy) inS.value = clockText(w.start);
      if (inE && document.activeElement !== inE) inE.value = clockText(w.start + w.len);
      radios.forEach((b) => { const on = custom ? b.dataset.len === 'custom' : Number(b.dataset.len) === w.len; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1; });
      const more = q('[data-more]'); if (more) { more.hidden = !custom; q('[data-len-text]')!.textContent = lengthText(w.len); q<HTMLButtonElement>('[data-more-by="-15"]')!.disabled = w.len <= LEN_MIN; q<HTMLButtonElement>('[data-more-by="15"]')!.disabled = w.len >= LEN_MAX; }
      const ends = q('[data-ends]'); if (ends) ends.textContent = custom && w.start + w.len < 1440 ? '' : endsText(w);
      const z = q('[data-z]')!; z.innerHTML = zoneHtml(); z.hidden = !z.childElementCount;
    };
    draw = () => { if (!LENGTHS.some((x) => x === w.len)) custom = true; busy = true; show(true); busy = false; };
    q('[data-done]')!.addEventListener('click', () => d!.close());
    d.addEventListener('click', (e) => { if (e.target === d) { const r = d!.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d!.close(); } });
    // Under the line or over it, whichever has room. It keeps that side while it is open, however it grows.
    let over: boolean | null = null;
    const spot = () => {
      if (!d || !big) return;
      const r = btn.getBoundingClientRect(), h = d.offsetHeight, wd = d.offsetWidth, below = innerHeight - r.bottom - 16;
      d.style.left = Math.max(12, Math.min(innerWidth - wd - 12, r.left + r.width / 2 - wd / 2)) + 'px';
      over ??= below < h && below < r.top;
      d.style.top = Math.max(12, over ? r.top - h - 8 : Math.min(r.bottom + 8, innerHeight - h - 12)) + 'px';
    };
    d.addEventListener('close', () => { removeEventListener('resize', spot); grows.disconnect(); btn.setAttribute('aria-expanded', 'false'); d?.remove(); d = null; draw = () => {}; btn.focus({ preventScroll: true }); });
    addEventListener('resize', spot); const grows = new ResizeObserver(spot); grows.observe(d);
    // Inside another dialog it opens over that dialog, in the same top layer.
    (root.closest('dialog') ?? document.body).append(d); d.showModal(); btn.setAttribute('aria-expanded', 'true');
    show(false); spot(); requestAnimationFrame(() => { wheels.forEach((e) => { held.delete(e); turn(e, false); }); });
    q(`[data-day="${at}"]`)?.focus({ preventScroll: true });
  };
  btn.addEventListener('click', open);
  paint();
  return {
    value: () => w, start: () => instants(w, tz).start, end: () => instants({ ...w, len: len() }, tz).end, tz: () => tz, past,
    set: (x) => set(x, false),
    zone(z, p = null) {
      const moved = z !== tz; tz = z; place = p;
      // Nobody chose a time yet: begin again from what is sensible there. A chosen time keeps its hour: 7 PM stays 7 PM.
      if (moved && !touched) w = firstWhen(Date.now(), tz, w.len);
      if (w.day < today()) w = { ...w, day: today() };
      paint();
    },
    others(z) { others = z; paint(); }, say(t) { note = t; paint(); }, open,
  };
}
