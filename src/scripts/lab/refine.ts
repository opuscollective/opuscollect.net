export {};
/* Refinements playground script: the switches, the one floating surface (select, menu, popover, bottom sheet), the live type readout.
   Playground only. Nothing here is loaded by a product page. */
const root = document.querySelector<HTMLElement>('.rf');
if (root) init(root);

type Item = { v?: string; l?: string; danger?: boolean; sep?: boolean };
type Kind = 'listbox' | 'menu' | 'radio';

function init(root: HTMLElement) {
  const frame = root.querySelector<HTMLElement>('[data-frame]')!;
  const scroller = root.querySelector<HTMLElement>('[data-scroll]')!;
  const bar = root.querySelector<HTMLElement>('.rf-bar')!;
  const KEYS: Record<string, string> = { f: 'font', w: 'weight', t: 'theme', v: 'view', c: 'controls', b: 'btn', n: 'menus' };
  const coarse = matchMedia('(pointer: coarse)');
  const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const MORE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg>';
  let uid = 0;

  /* ---------- switches (every one is in the address) ---------- */
  function syncPicks() {
    root.querySelectorAll<HTMLElement>('[data-k]').forEach((b) => {
      b.setAttribute('aria-pressed', root.dataset[KEYS[b.dataset.k!]] === b.dataset.v ? 'true' : 'false');
    });
    root.querySelectorAll<HTMLElement>('.rf-th').forEach((t) => {
      if (t.dataset.th === root.dataset.theme) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
    });
  }
  function setSwitch(k: string, v: string) {
    root.dataset[KEYS[k]] = v;
    if (k === 't') document.documentElement.dataset.theme = v === 'light' ? 'light' : 'dark';
    const u = new URL(location.href);
    u.searchParams.set(k, v);
    history.replaceState(null, '', u);
    closeSurface(false, true);
    syncPicks();
    measure();
    readout();
  }
  root.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-k][data-v]');
    if (b && root.contains(b)) setSwitch(b.dataset.k!, b.dataset.v!);
  });

  /* ---------- measuring: phone mode (frame <= 600px or a coarse pointer) ---------- */
  const isPhone = () => frame.clientWidth <= 600 || coarse.matches;
  function measure() {
    root.dataset.phone = isPhone() ? '1' : '0';
    root.style.setProperty('--rf-bar-h', bar.offsetHeight + 'px');
    const native = root.dataset.menus === 'native' && root.dataset.phone === '1';
    root.querySelectorAll<HTMLElement>('.rf-sel__btn').forEach((b) => {
      if (native) { b.tabIndex = -1; b.setAttribute('aria-hidden', 'true'); } else { b.removeAttribute('tabindex'); b.removeAttribute('aria-hidden'); }
    });
  }
  new ResizeObserver(() => { measure(); }).observe(frame);
  new ResizeObserver(() => root.style.setProperty('--rf-bar-h', bar.offsetHeight + 'px')).observe(bar);
  measure();

  /* ---------- the type readout, taken from the elements themselves ---------- */
  function readout() {
    const out = root.querySelector('[data-read]');
    if (!out) return;
    out.innerHTML = '';
    root.querySelectorAll<HTMLElement>('[data-spec]').forEach((el) => {
      const cs = getComputedStyle(el);
      const fs = parseFloat(cs.fontSize);
      const ls = cs.letterSpacing === 'normal' ? 0 : parseFloat(cs.letterSpacing) / fs;
      const em = (Math.round(ls * 1000) / 1000).toString().replace('-', '\u2212');
      const row = document.createElement('div');
      row.innerHTML = '<dt></dt><dd></dd>';
      row.firstChild!.textContent = el.dataset.spec!;
      row.lastChild!.textContent = Math.round(fs) + ' px · ' + cs.fontWeight + ' · ' + em + ' em';
      out.appendChild(row);
    });
  }
  document.fonts?.ready.then(readout);
  readout();

  /* ---------- the floating surface ---------- */
  type Open = { trigger: HTMLElement; close: (focus: boolean, now?: boolean) => void };
  let cur: Open | null = null;
  const reduced = () => parseFloat(getComputedStyle(root).getPropertyValue('--rf-tm')) === 0 || matchMedia('(prefers-reduced-motion: reduce)').matches;

  function closeSurface(focus: boolean, now = false) {
    if (cur) cur.close(focus, now);
  }

  function openSurface(o: { trigger: HTMLElement; kind: Kind; items: Item[]; selected?: string; title: string; align?: 'start' | 'end'; viaKey: boolean; onPick: (it: Item) => void }) {
    closeSurface(false, true);
    const sheet = isPhone();
    const id = 'rf-pop-' + ++uid;
    const pop = document.createElement('div');
    pop.className = 'rf-pop rf-pop--' + (sheet ? 'sheet' : 'pop') + (o.kind === 'menu' ? ' rf-pop--menu' : '');
    const role = o.kind === 'listbox' ? 'listbox' : 'menu';
    const optRole = o.kind === 'listbox' ? 'option' : o.kind === 'radio' ? 'menuitemradio' : 'menuitem';
    const head = sheet ? '<div class="rf-pop__head" data-drag><div class="rf-pop__grab"></div><div class="rf-pop__title"></div></div>' : '';
    pop.innerHTML = (sheet ? '<div class="rf-pop__scrim"></div>' : '') + '<div class="rf-pop__panel">' + head +
      '<div class="rf-pop__list" tabindex="-1" role="' + role + '" id="' + id + '"></div><div class="rf-pop__more" aria-hidden="true">' + MORE + '</div></div>';
    const panel = pop.querySelector<HTMLElement>('.rf-pop__panel')!;
    const list = pop.querySelector<HTMLElement>('.rf-pop__list')!;
    list.setAttribute('aria-label', o.title);
    const t = pop.querySelector('.rf-pop__title');
    if (t) t.textContent = o.title;

    const opts: HTMLElement[] = [];
    o.items.forEach((it) => {
      if (it.sep) { const s = document.createElement('div'); s.className = 'rf-sep'; s.setAttribute('role', 'separator'); list.appendChild(s); return; }
      const el = document.createElement('div');
      el.className = 'rf-opt' + (it.danger ? ' rf-opt--danger' : '');
      el.id = id + '-' + opts.length;
      el.setAttribute('role', optRole);
      el.dataset.i = String(opts.length);
      const sel = o.kind !== 'menu' && it.v === o.selected;
      if (o.kind === 'listbox') el.setAttribute('aria-selected', sel ? 'true' : 'false');
      if (o.kind === 'radio') el.setAttribute('aria-checked', sel ? 'true' : 'false');
      el.innerHTML = (sel ? CHECK : '') + '<span></span>';
      el.lastElementChild!.textContent = it.l ?? it.v ?? '';
      list.appendChild(el);
      opts.push(el);
    });
    frame.appendChild(pop);

    let active = -1;
    const setActive = (i: number, scroll = true) => {
      if (opts[active]) opts[active].classList.remove('is-active');
      active = Math.max(-1, Math.min(opts.length - 1, i));
      const el = opts[active];
      if (el) {
        el.classList.add('is-active');
        list.setAttribute('aria-activedescendant', el.id);
        if (scroll) {
          const top = el.offsetTop, bot = top + el.offsetHeight;
          if (top < list.scrollTop + 6) list.scrollTop = top - 6;
          else if (bot > list.scrollTop + list.clientHeight - 6) list.scrollTop = bot - list.clientHeight + 6;
        }
      } else list.removeAttribute('aria-activedescendant');
    };
    const selIdx = o.items.filter((x) => !x.sep).findIndex((x) => x.v === o.selected);

    /* position */
    const place = () => {
      if (sheet) return;
      const fr = frame.getBoundingClientRect();
      const tr = o.trigger.getBoundingClientRect();
      const ox = fr.left + frame.clientLeft, oy = fr.top + frame.clientTop;
      const topBound = Math.max(fr.top, bar.getBoundingClientRect().bottom, 0) + 8;
      const botBound = Math.min(fr.bottom, innerHeight) - 8;
      const w = Math.min(Math.max(o.kind === 'listbox' ? tr.width : 216, o.kind === 'listbox' ? 140 : 216), fr.width - 16);
      let left = o.align === 'end' ? tr.right - w : tr.left;
      left = Math.max(fr.left + 8, Math.min(left, fr.right - 8 - w));
      panel.style.width = w + 'px';
      const natural = list.scrollHeight;
      const cap = 7.5 * 42 + 12;
      const below = botBound - (tr.bottom + 6), above = tr.top - 6 - topBound;
      const down = natural <= below || below >= above;
      const h = Math.max(96, Math.min(natural, cap, down ? below : above));
      panel.style.maxHeight = h + 'px';
      const actual = Math.min(h, natural);
      const top = down ? tr.bottom + 6 : tr.top - 6 - actual;
      panel.style.left = left - ox + 'px';
      panel.style.top = top - oy + 'px';
      panel.style.transformOrigin = (tr.left + tr.width / 2 - left) + 'px ' + (down ? '0' : '100%');
      panel.dataset.side = down ? 'below' : 'above';
    };
    place();
    const more = () => { panel.dataset.more = list.scrollTop + list.clientHeight < list.scrollHeight - 4 ? '1' : '0'; };
    more();
    list.addEventListener('scroll', more, { passive: true });

    o.trigger.setAttribute('aria-expanded', 'true');
    o.trigger.setAttribute('aria-controls', id);
    root.classList.add('rf-lock');
    if (sheet) document.documentElement.classList.add('rf-lock-html');

    // commit the closed position, then open (Safari skips the transition otherwise)
    void pop.offsetWidth;
    pop.classList.add('is-open');
    list.focus({ preventScroll: true });
    if (o.kind === 'listbox') {
      setActive(Math.max(0, selIdx), false);
      const el = opts[active];
      if (el) list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
      more();
    } else if (o.viaKey) setActive(0, false);

    let done = false;
    const teardown = (focus: boolean, now?: boolean) => {
      if (done) return;
      done = true;
      cur = null;
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', docKey, true);
      window.removeEventListener('resize', onResize);
      scroller.removeEventListener('scroll', onScroll);
      o.trigger.setAttribute('aria-expanded', 'false');
      o.trigger.removeAttribute('aria-controls');
      root.classList.remove('rf-lock');
      document.documentElement.classList.remove('rf-lock-html');
      pop.classList.remove('is-open');
      pop.style.pointerEvents = 'none';
      if (focus) o.trigger.focus({ preventScroll: true });
      const gone = () => pop.remove();
      if (now || reduced()) { gone(); return; }
      let fin = false;
      const end = () => { if (!fin) { fin = true; gone(); } };
      panel.addEventListener('transitionend', end, { once: true });
      setTimeout(end, 340);
    };
    cur = { trigger: o.trigger, close: teardown };

    const pickAt = (i: number) => {
      const it = o.items.filter((x) => !x.sep)[i];
      if (!it) return;
      teardown(true);
      o.onPick(it);
    };
    list.addEventListener('click', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.rf-opt');
      if (el) pickAt(Number(el.dataset.i));
    });
    list.addEventListener('pointermove', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('.rf-opt');
      if (el && Number(el.dataset.i) !== active) setActive(Number(el.dataset.i), false);
    });

    let buf = '', bufT = 0;
    const typeahead = (ch: string) => {
      const now = Date.now();
      buf = now - bufT > 600 ? ch : buf + ch;
      bufT = now;
      const names = opts.map((x) => (x.textContent || '').toLowerCase());
      const cycle = buf.length > 1 && buf.split('').every((c) => c === buf[0]) ? 1 : 0;
      const term = cycle ? buf[0] : buf;
      const start = cycle ? active + 1 : active < 0 ? 0 : buf.length > 1 ? active : active + 1;
      for (let k = 0; k < names.length; k++) {
        const i = (start + k) % names.length;
        if (names[i].startsWith(term)) { setActive(i); return; }
      }
    };
    list.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'ArrowDown') { e.preventDefault(); setActive(active < 0 ? 0 : Math.min(active + 1, opts.length - 1)); }
      else if (k === 'ArrowUp') { e.preventDefault(); setActive(active < 0 ? opts.length - 1 : Math.max(active - 1, 0)); }
      else if (k === 'Home') { e.preventDefault(); setActive(0); }
      else if (k === 'End') { e.preventDefault(); setActive(opts.length - 1); }
      else if (k === 'PageDown') { e.preventDefault(); setActive(active + 6); }
      else if (k === 'PageUp') { e.preventDefault(); setActive(active - 6); }
      else if (k === 'Enter' || k === ' ') { e.preventDefault(); if (active >= 0) pickAt(active); }
      else if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); teardown(true); }
      else if (k === 'Tab') { e.preventDefault(); teardown(true); }
      else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); typeahead(k.toLowerCase()); }
    });
    function docKey(e: KeyboardEvent) { if (e.key === 'Escape' && !pop.contains(document.activeElement)) teardown(true); }
    function outside(e: PointerEvent) {
      const n = e.target as Node;
      if (panel.contains(n) || o.trigger.contains(n)) return;
      teardown(false);
    }
    function onResize() { if (!sheet) teardown(false, true); }
    function onScroll() { if (!sheet) teardown(false, true); }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', docKey, true);
    window.addEventListener('resize', onResize);
    if (root.dataset.view === 'phone' && innerWidth > 600) scroller.addEventListener('scroll', onScroll, { passive: true });
    pop.querySelector('.rf-pop__scrim')?.addEventListener('click', () => teardown(true));

    /* drag the sheet down by its head: it follows the finger, springs back or closes */
    const head2 = pop.querySelector<HTMLElement>('[data-drag]');
    if (head2) {
      let y0 = 0, dy = 0, t0 = 0, drag = false;
      head2.addEventListener('pointerdown', (e) => { drag = true; y0 = e.clientY; t0 = e.timeStamp; dy = 0; head2.setPointerCapture(e.pointerId); pop.classList.add('is-drag'); });
      head2.addEventListener('pointermove', (e) => { if (!drag) return; dy = Math.max(0, e.clientY - y0); panel.style.transform = 'translateY(' + dy + 'px)'; });
      const up = (e: PointerEvent) => {
        if (!drag) return;
        drag = false;
        pop.classList.remove('is-drag');
        const v = dy / Math.max(1, e.timeStamp - t0);
        if (dy > 90 || v > 0.6) { panel.style.transform = ''; teardown(true); } else panel.style.transform = '';
      };
      head2.addEventListener('pointerup', up);
      head2.addEventListener('pointercancel', up);
    }
  }

  /* ---------- selects ---------- */
  const last = root.querySelector<HTMLElement>('[data-last]');
  root.querySelectorAll<HTMLElement>('[data-sel]').forEach((wrap) => {
    const btn = wrap.querySelector<HTMLButtonElement>('.rf-sel__btn')!;
    const nat = wrap.querySelector<HTMLSelectElement>('select')!;
    const val = wrap.querySelector<HTMLElement>('.rf-fld__v')!;
    const label = wrap.querySelector<HTMLElement>('.rf-fld__l')!.textContent || '';
    const sync = () => { val.textContent = nat.options[nat.selectedIndex]?.text ?? ''; };
    nat.addEventListener('change', sync);
    const open = (viaKey: boolean) => openSurface({
      trigger: btn, kind: 'listbox', title: label, viaKey, selected: nat.value,
      items: Array.from(nat.options).map((x) => ({ v: x.value, l: x.text })),
      onPick: (it) => { nat.value = it.v!; nat.dispatchEvent(new Event('change', { bubbles: true })); },
    });
    btn.addEventListener('click', () => { if (btn.getAttribute('aria-expanded') === 'true') closeSurface(false); else open(false); });
    let buf = '', bufT = 0;
    btn.addEventListener('keydown', (e) => {
      const k = e.key;
      if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); open(true); }
      else if (k.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const now = Date.now(); buf = now - bufT > 600 ? k.toLowerCase() : buf + k.toLowerCase(); bufT = now;
        const hit = Array.from(nat.options).find((x) => x.text.toLowerCase().startsWith(buf));
        if (hit) { nat.value = hit.value; nat.dispatchEvent(new Event('change', { bubbles: true })); }
      }
    });
  });

  /* ---------- contextual menu and sort popover ---------- */
  root.querySelectorAll<HTMLElement>('[data-menu]').forEach((btn) => {
    const items: Item[] = JSON.parse(btn.dataset.items || '[]');
    const kind = (btn.dataset.kind as Kind) || 'menu';
    const open = (viaKey: boolean) => openSurface({
      trigger: btn, kind, items, title: btn.dataset.title || 'Menu', align: (btn.dataset.align as 'start' | 'end') || 'start', viaKey,
      selected: btn.dataset.value,
      onPick: (it) => {
        if (kind === 'radio') {
          btn.dataset.value = it.v;
          const s = btn.querySelector('[data-sortval]');
          if (s) s.textContent = it.l || '';
          if (last) last.textContent = 'Sorted by ' + (it.l || '').toLowerCase() + '.';
        } else if (last) last.textContent = (it.l || '') + ' chosen. Nothing happens in Opus from here.';
      },
    });
    btn.addEventListener('click', () => { if (btn.getAttribute('aria-expanded') === 'true') closeSurface(false); else open(false); });
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') { e.preventDefault(); open(true); }
    });
  });
}
