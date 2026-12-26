/**
 * Edit profile (src/pages/account/profile.astro). Every change is a small patch to POST /api/profile/identity:
 * - patches wait for the last keystroke, are merged, and go one at a time, so quick presses never race each other and the
 *   last one wins;
 * - the answer is what is stored, and Undo sends back what was there before;
 * - a refused field says why beside itself and keeps what was typed; a lost connection keeps the patch and offers Retry.
 */
import { frameBanner, prepareImage, cropPhoto } from './image';
import { initSpecSheet } from './spec-sheet';
import { confirmSheet } from './confirm-sheet';
import { initOnline } from './online';
import { closeSheet, openSheet } from './ui';
import { isMusicSpecialty } from '@/data/specialties';
import { statusLabel } from '@/lib/online';
import { bannerStyle } from '@/lib/profile-look';
import type { MyIdentity } from '@/server/identity';
import type { ProfileData } from '@/server/profiles';
import type { Audience, VisKey } from '@/lib/profile-identity';

type Patch = Record<string, unknown>;
interface State { profile: ProfileData; identity: MyIdentity }
const isObj = (v: unknown): v is Patch => !!v && typeof v === 'object' && !Array.isArray(v);
/** `b` over `a`, into the groups (vis, facts, page, look) but never into a birth date or a list. */
const merge = (a: Patch, b: Patch): Patch => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = isObj(v) && isObj(out[k]) && k !== 'birth' ? merge(out[k] as Patch, v) : v;
  return out;
};
const nest = (path: string, v: unknown): Patch => path.split('.').reduceRight<unknown>((acc, k) => ({ [k]: acc }), v) as Patch;

export function initProfileEdit(): void {
  const form = document.querySelector<HTMLFormElement>('[data-pe]'), raw = document.getElementById('pe-data')?.textContent;
  if (!form || !raw) return;
  let state = JSON.parse(raw) as State;
  const $ = <T extends HTMLElement>(s: string, r: ParentNode = form) => r.querySelector<T>(s), $$ = <T extends HTMLElement>(s: string, r: ParentNode = form) => [...r.querySelectorAll<T>(s)];
  const toast = (t: string, error = false) => window.opusToast?.(t, error ? { error: true } : undefined);
  form.addEventListener('submit', (e) => e.preventDefault());

  /* ---------- saving ---------- */
  const st = document.querySelector<HTMLElement>('[data-st]')!, stT = $('[data-st-t]', st)!, undoB = $('[data-undo]', st)!, retryB = $('[data-retry]', st)!;
  const say = (t: string, o: { undo?: boolean; retry?: boolean } = {}) => { stT.textContent = t; undoB.hidden = !o.undo; retryB.hidden = !o.retry; st.classList.toggle('is-bad', !!o.retry); };
  let pending: Patch = {}, leaving: Patch = {}, timer = 0, busy = false, stuck = false, refused = false, flight: Promise<boolean> = Promise.resolve(true);
  const past: Patch[] = [];
  const waiting = () => Object.keys(pending).length > 0;
  const warn = (e: BeforeUnloadEvent) => { if (waiting() || busy) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', warn);
  // Leaving with something still waiting: it goes now, and outlives the page.
  window.addEventListener('pagehide', () => { if (waiting()) void send(pending, true).catch(() => null); });

  const send = (body: Patch, keepalive = false) => fetch('/api/profile/identity', { method: 'POST', credentials: 'same-origin', keepalive, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  /** What would put things back: the stored value of everything the patch touches. */
  function before(p: Patch): Patch {
    const { profile, identity } = state, out: Patch = {};
    const from = (keys: Patch, src: object) => Object.fromEntries(Object.keys(keys).map((k) => [k, (src as Patch)[k] ?? '']));
    for (const [k, v] of Object.entries(p)) {
      if (k === 'vis') out.vis = from(v as Patch, identity.vis);
      else if (k === 'facts') { const f = from(v as Patch, identity.facts); out.facts = f; }
      else if (k === 'page') out.page = from(v as Patch, identity.page);
      else if (k === 'birth') out.birth = identity.birth ?? { month: null, day: null, year: null };
      else if (k === 'socials') out.socials = profile.links;
      else out[k] = (profile as unknown as Patch)[k] ?? '';
    }
    return out;
  }
  const errAt = (field: string, msg: string) => {
    const row = $(`[data-row="${({ birth: 'birth', placeId: 'place', away: 'now-in', socials: 'socials', page: 'links' } as Record<string, string>)[field] ?? field}"]`);
    if (!row) { toast(msg, true); return; }
    let e = $('.pe-err', row); if (!e) { e = document.createElement('p'); e.className = 'pe-err'; e.setAttribute('role', 'alert'); row.append(e); }
    e.textContent = msg; row.scrollIntoView({ block: 'nearest' });
  };
  const clearErr = (el: Element | null) => el?.closest('[data-row]')?.querySelector('.pe-err')?.remove();

  function change(p: Patch, wait = 0) {
    pending = merge(pending, p); stuck = false;
    clearTimeout(timer); timer = window.setTimeout(() => void flush(), wait);
  }
  /** Sends what is waiting once anything already on its way has landed. A change still being typed waits for its own pause. */
  async function flush(isUndo = false): Promise<boolean> {
    clearTimeout(timer);
    while (busy) await flight;
    if (!waiting()) return true;
    busy = true; refused = false; flight = go(isUndo).finally(() => { busy = false; });
    return flight;
  }
  async function go(isUndo: boolean, part?: Patch): Promise<boolean> {
    const sent = part ?? pending, back = before(sent); if (!part) pending = {};
    leaving = sent; say('Saving…');
    let ok = false;
    try {
      const r = await send(sent), d = await r.json().catch(() => ({})) as State & { error?: string; field?: string };
      if (r.ok) {
        state = { profile: d.profile, identity: d.identity }; leaving = {}; ok = true;
        if (!isUndo) { past.push(back); if (past.length > 20) past.shift(); }
        settle(sent); if (!refused) say('Saved', { undo: past.length > 0 });
      } else if (r.status >= 500 || r.status === 429) { throw new Error(d.error); }
      else if (Object.keys(sent).length > 1) {
        // Something in it was refused, and nothing was written: each part goes on its own, so only that one is turned away.
        ok = true;
        for (const [k, v] of Object.entries(sent)) ok = (await go(isUndo, { [k]: v })) && ok;
      } else { errAt(d.field ?? Object.keys(sent)[0]!, d.error ?? 'That didn’t save.'); say('Not saved'); refused = true; leaving = {}; paintVis(); }
    } catch { pending = merge(sent, pending); stuck = true; say('Couldn’t save.', { retry: true }); }
    leaving = {}; return ok;
  }
  retryB.addEventListener('click', () => { stuck = false; void flush(); });
  window.addEventListener('online', () => { if (stuck) { stuck = false; void flush(); } });
  undoB.addEventListener('click', async () => {
    await flush();
    const back = past.pop(); if (!back) return;
    pending = back; if (!(await flush(true))) return;
    // Pieces with their own search or sheet are drawn again from the start; everything else is painted in place.
    if (['placeId', 'primarySpecialty', 'socials'].some((k) => k in back) || isObj(back.facts) && 'hometown' in back.facts || isObj(back.page) && ('away' in back.page || 'links' in back.page)) { location.reload(); return; }
    paint(); say('Undone', { undo: past.length > 0 });
  });

  /* ---------- drawing what is stored ---------- */
  const at = (path: string): unknown => { const [g, k] = path.split('.'); return k ? (state.identity as unknown as Record<string, Patch>)[g!]![k] : (state.profile as unknown as Patch)[g!]; };
  /** What the screen shows: what is stored, unless a newer choice is still on its way. */
  const audOf = (k: VisKey): Audience => (({ ...(leaving.vis as object), ...(pending.vis as object) } as Partial<Record<VisKey, Audience>>)[k]) ?? state.identity.vis[k];
  function paintVis() {
    $$('[data-vis]').forEach((v) => {
      const a = audOf(v.dataset.vis as VisKey), b = $<HTMLButtonElement>('[data-vis-a]', v)!;
      v.dataset.aud = a; $<HTMLInputElement>('[data-vis-s]', v)!.checked = a !== 'me'; b.hidden = a === 'me'; b.textContent = a === 'connections' ? 'Connections' : 'Everyone';
    });
  }
  function paintBirth() {
    const b = state.identity.birth;
    $$('[data-needs]').forEach((r) => { r.hidden = r.dataset.needs === 'year' ? !b?.year : !b; });
    const s = $('[data-b-say]'); if (s) s.textContent = b ? new Intl.DateTimeFormat(navigator.language.startsWith('en') ? navigator.language : 'en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(Date.UTC(2024, b.month - 1, b.day)) : '';
    $('[data-implied]')!.hidden = !state.identity.yearImplied;
  }
  function paintBanner() {
    const { look } = state.identity.facts, box = $('[data-bn]')!, img = $<HTMLImageElement>('[data-bn-img]', box)!, dim = $('[data-bn-dim]', box)!, src = box.dataset.src;
    img.hidden = dim.hidden = !src; if (src) { if (img.getAttribute('src') !== src) img.src = src; img.style.cssText = bannerStyle(state.identity.page.bannerY, look); dim.style.opacity = String(look.dim / 100); }
    $$('[data-frame], [data-remove="cover"]').forEach((x) => { x.hidden = !src; }); $('[data-up-l="cover"]')!.textContent = src ? 'Replace banner' : 'Upload banner';
  }
  const paintOrder = () => { const list = $('[data-sort]')!; state.identity.page.order.forEach((k) => { const li = $(`[data-k="${k}"]`, list); if (li) list.append(li); }); };
  function paint() {
    $$<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('[data-f]').forEach((i) => { i.value = String(at(i.dataset.f!) ?? ''); });
    $<HTMLInputElement>('[data-handle]')!.value = state.profile.handle;
    $$('[data-tags]').forEach((t) => drawTags(t, state.identity.facts[t.dataset.tags as 'tools']));
    const b = state.identity.birth; for (const k of ['month', 'day', 'year'] as const) $<HTMLInputElement>(`[data-b="${k}"]`)!.value = String(b?.[k] ?? '');
    $<HTMLInputElement>('[name="light"][value="' + (state.identity.facts.look.light === 'none' ? 'none' : 'auto') + '"]')!.checked = true;
    const y = $<HTMLInputElement>('[data-since-input]'); if (y) { y.value = String(state.identity.page.since || ''); }
    document.querySelectorAll<HTMLElement>('[data-genre]').forEach((g) => g.setAttribute('aria-pressed', String(state.profile.genres.includes(g.dataset.genre!)))); paintGenres();
    paintVis(); paintBirth(); paintBanner(); paintOrder();
  }
  /** After a save: only what follows from it. A field being typed in is never touched. */
  function settle(sent: Patch) {
    if ('birth' in sent || 'vis' in sent) paintBirth();
    if ('vis' in sent) paintVis();
    if ('handle' in sent) document.querySelector<HTMLAnchorElement>('[data-view]')!.href = '/' + state.profile.handle;
    if ('displayName' in sent) window.dispatchEvent(new CustomEvent('opus:me-patch', { detail: { name: state.profile.displayName } }));
    refreshPreview();
  }

  /* ---------- fields ---------- */
  $$<HTMLInputElement>('[data-f]').forEach((i) => {
    const send_ = (wait: number) => {
      clearErr(i);
      if (i.dataset.f === 'displayName' && !i.value.trim()) { errAt('displayName', 'Add a name.'); return; }
      change(nest(i.dataset.f!, i.value), wait);
    };
    if (i.tagName === 'SELECT') i.addEventListener('change', () => send_(0));
    else { i.addEventListener('input', () => send_(700)); i.addEventListener('blur', () => { if (waiting()) void flush(); }); }
    if (i.tagName === 'INPUT') i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); i.blur(); } });
  });
  // The address other people have: asked before it changes.
  const h = $<HTMLInputElement>('[data-handle]')!;
  const askHandle = async () => {
    const v = h.value.trim().replace(/^@/, '').toLowerCase(); clearErr(h);
    if (!v || v === state.profile.handle) { h.value = state.profile.handle; return; }
    if (!(await confirmSheet({ title: 'Change your username?', text: `Your page moves to opuscollect.net/${v}. Links to the old address may stop working.`, yes: 'Change', no: 'Keep it', danger: false }))) { h.value = state.profile.handle; return; }
    change({ handle: v });
  };
  h.addEventListener('change', () => void askHandle());
  h.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); h.blur(); } });
  // Cities come from the list only.
  $$('[data-place]').forEach((box) => $<HTMLInputElement>('[data-cf-value]', box)!.addEventListener('change', (e) => {
    const v = (e.target as HTMLInputElement).value, path = box.dataset.place!; clearErr(box);
    if (v !== String(at(path) ?? '') && (v || path !== 'placeId')) change(nest(path, v), v ? 0 : 900);
  }));
  // The start year: the row checks it and keeps the hidden value.
  const since = $('[data-since]');
  if (since) ['input', 'click'].forEach((t) => since.addEventListener(t, () => setTimeout(() => {
    const typed = $<HTMLInputElement>('[data-since-input]', since)!.value, n = Number($<HTMLInputElement>('input[name="since"]', since)!.value) || 0;
    if ((typed.length === 0 || typed.length === 4 && n) && n !== state.identity.page.since) change({ page: { since: n } }, 200);
  })));
  // Birthday: three fields, one date. Held here until they pause or move on, so half a date is never sent with something else.
  const birth = $('[data-birth]')!; let birthT = 0;
  birth.addEventListener('input', () => { clearTimeout(birthT); clearErr(birth); birthT = window.setTimeout(sendBirth, 900); });
  birth.addEventListener('focusout', (e) => { if (birthT && !birth.contains(e.relatedTarget as Node | null)) sendBirth(); });
  function sendBirth() {
    clearTimeout(birthT); birthT = 0;
    const v = Object.fromEntries((['month', 'day', 'year'] as const).map((k) => { const i = $<HTMLInputElement>(`[data-b="${k}"]`, birth)!; if (k !== 'month') i.value = i.value.replace(/\D/g, ''); return [k, i.value ? Number(i.value) : null]; }));
    if ((v.month && v.day && (!v.year || String(v.year).length === 4)) || (!v.month && !v.day && !v.year)) change({ birth: v });
  }
  $$<HTMLInputElement>('[data-light]').forEach((r) => r.addEventListener('change', () => change({ facts: { look: { light: r.value } } })));

  /* ---------- who sees it ---------- */
  async function setVis(k: VisKey, a: Audience) {
    const other = k === 'age' ? 'birthday' : k === 'birthday' ? 'age' : null;
    if (other && a !== 'me' && audOf(k) === 'me' && audOf(other) !== 'me' && state.identity.birth?.year
      && !(await confirmSheet({ title: 'Show both?', text: 'With your age and your birthday together, people can work out the year you were born.', yes: 'Show both', no: 'Keep one', danger: false }))) { paintVis(); return; }
    change({ vis: { [k]: a } }, 250); paintVis();
  }
  form.addEventListener('change', (e) => {
    const s = (e.target as Element).closest<HTMLInputElement>('[data-vis-s]'); if (!s) return;
    const v = s.closest<HTMLElement>('[data-vis]')!; void setVis(v.dataset.vis as VisKey, s.checked ? 'all' : 'me');
  });
  form.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-vis-a]'); if (!b) return;
    const v = b.closest<HTMLElement>('[data-vis]')!; void setVis(v.dataset.vis as VisKey, v.dataset.aud === 'connections' ? 'all' : 'connections');
  });

  /* ---------- short words ---------- */
  function drawTags(t: HTMLElement, values: string[]) {
    const ul = $('[data-tags-l]', t)!, opts = $$<HTMLOptionElement>('option', t);
    ul.replaceChildren(...values.map((v) => {
      const li = document.createElement('li'), s = document.createElement('span'), x = document.createElement('button'); li.dataset.v = v;
      s.textContent = t.dataset.closed !== undefined ? opts.find((o) => o.dataset.v === v)?.value ?? v : v; x.type = 'button'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove ' + s.textContent); li.append(s, x); return li;
    }));
    $('input', t)!.hidden = values.length >= Number(t.dataset.max);
  }
  $$('[data-tags]').forEach((t) => {
    const input = $<HTMLInputElement>('input', t)!, vals = () => $$('li', t).map((li) => li.dataset.v!);
    const put = (v: string[]) => { drawTags(t, v); change({ facts: { [t.dataset.tags!]: v } }, 300); };
    const add = () => {
      const typed = input.value.replace(/,+$/, '').trim(); if (!typed) return;
      const opt = $$<HTMLOptionElement>('option', t).find((o) => o.value.toLowerCase() === typed.toLowerCase());
      if (t.dataset.closed !== undefined && !opt) { toast('Choose one from the list.', true); return; }
      const v = opt?.dataset.v ?? typed; input.value = '';
      if (!vals().some((x) => x.toLowerCase() === v.toLowerCase())) put([...vals(), v]);
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || (e.key === ',' && t.dataset.tags !== 'rotation')) { e.preventDefault(); add(); }
      else if (e.key === 'Backspace' && !input.value && vals().length) put(vals().slice(0, -1));
    });
    input.addEventListener('input', (e) => { if (!(e as InputEvent).inputType || (e as InputEvent).inputType === 'insertReplacementText') add(); });
    input.addEventListener('blur', () => { if (t.dataset.closed === undefined || $$<HTMLOptionElement>('option', t).some((o) => o.value.toLowerCase() === input.value.trim().toLowerCase())) add(); else input.value = ''; });
    t.addEventListener('click', (e) => {
      const x = (e.target as Element).closest('li button'); if (x) { const li = x.closest('li')!; put(vals().filter((v) => v !== li.dataset.v)); input.focus({ preventScroll: true }); } else if (e.target === t) input.focus();
    });
  });

  /* ---------- roles and genres ---------- */
  const genreBox = document.querySelector<HTMLElement>('[data-genres]')!;
  const genres = () => $$('[aria-pressed="true"]', genreBox).map((b) => b.dataset.genre!);
  function paintGenres() {
    const g = genres(); $('[data-genre-summary]')!.textContent = g.length ? g.slice(0, 3).join(', ') + (g.length > 3 ? ' +' + (g.length - 3) : '') : 'Add';
    $$<HTMLButtonElement>('[data-genre]', genreBox).forEach((b) => { b.disabled = g.length >= 5 && b.getAttribute('aria-pressed') !== 'true'; });
  }
  genreBox.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-genre]'); if (!b || b.disabled) return;
    b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); paintGenres(); change({ genres: genres() }, 500);
  });
  paintGenres();
  initSpecSheet(form, (s) => {
    $('[data-row="genres"]')!.hidden = ![s.primary, ...s.extra].some((x) => x && isMusicSpecialty(x));
    if (s.primary) change({ primarySpecialty: s.primary, specialties: s.extra, page: { role: s.role } }, 600);
  });

  /* ---------- the order of the page: drag, or the arrow keys ---------- */
  const sort = $('[data-sort]')!, saveOrder = () => change({ page: { order: $$('[data-k]', sort).map((li) => li.dataset.k) } }, 300);
  $$('[data-grip]', sort).forEach((g) => {
    const li = g.closest<HTMLElement>('li')!;
    g.addEventListener('pointerdown', (e) => {
      if (e.button) return; e.preventDefault(); g.setPointerCapture(e.pointerId); li.classList.add('is-drag');
      let y0 = e.clientY, moved = false;
      const move = (m: PointerEvent) => {
        const prev = li.previousElementSibling as HTMLElement | null, next = li.nextElementSibling as HTMLElement | null;
        if (prev && m.clientY < prev.getBoundingClientRect().top + prev.offsetHeight / 2) { y0 -= prev.offsetHeight; prev.before(li); moved = true; }
        else if (next && m.clientY > next.getBoundingClientRect().top + next.offsetHeight / 2) { y0 += next.offsetHeight; next.after(li); moved = true; }
        li.style.transform = `translateY(${m.clientY - y0}px)`;
      };
      // Moving the row in the list can end the capture, so the moves are read from the window.
      const end = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); li.classList.remove('is-drag'); li.style.transform = ''; if (moved) saveOrder(); };
      window.addEventListener('pointermove', move); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    });
    g.addEventListener('keydown', (e) => {
      const to = e.key === 'ArrowUp' ? li.previousElementSibling : e.key === 'ArrowDown' ? li.nextElementSibling : null; if (!to) return;
      e.preventDefault(); if (e.key === 'ArrowUp') to.before(li); else to.after(li); g.focus(); saveOrder();
    });
  });
  $('[data-reset]')!.addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Restore the default look?', text: 'The order, the page light and the banner’s framing go back to how a new profile looks. Your photos, words and who sees what stay as they are.', yes: 'Restore', no: 'Cancel', danger: false }))) return;
    await flush();
    const back = before({ page: { order: 1, bannerY: 1 }, facts: { look: 1 } });
    change({ page: { order: [], bannerY: 50 }, facts: { look: { light: 'auto', x: 50, zoom: 1, dim: 0, blur: 0 } } });
    if (await flush()) { past[past.length - 1] = back; paint(); }
  });

  /* ---------- links ---------- */
  const isLink = (v: string) => /[/\s]|^https?:|^www\.|\.(com|net|org|tv|me|co|link|fm|io)$/i.test(v);
  const socialValue = (i: HTMLInputElement) => {
    const row = i.closest<HTMLElement>('[data-so-row]')!, v = i.value.trim().replace(/^@/, '');
    return !v || row.hidden ? '' : row.dataset.pre !== undefined && !isLink(v) ? `https://${row.dataset.pre}${v}${row.dataset.suf ?? ''}` : i.value.trim();
  };
  const socials = $$<HTMLInputElement>('[data-social]');
  const saveSocials = (wait: number) => change({ socials: Object.fromEntries(socials.map((i) => [i.dataset.social, socialValue(i)])) }, wait);
  const paintSocial = (i: HTMLInputElement) => i.closest('[data-so-row]')!.classList.toggle('is-link', isLink(i.value.trim().replace(/^@/, '')));
  socials.forEach((i) => { paintSocial(i); i.addEventListener('input', () => { paintSocial(i); if (i.dataset.social !== 'appleMusic' || !i.value || isLink(i.value)) saveSocials(900); }); });
  $$<HTMLButtonElement>('[data-so-chip]').forEach((c) => c.addEventListener('click', () => {
    const i = socials.find((x) => x.dataset.social === c.dataset.soChip)!, row = i.closest<HTMLElement>('[data-so-row]')!, show = row.hidden;
    row.hidden = !show; c.setAttribute('aria-pressed', String(show));
    if (!show) { const had = !!i.value; i.value = ''; if (had) saveSocials(0); return; }
    // The username they already use elsewhere is the likely one here too.
    const like = socials.find((x) => x !== i && x.value && !isLink(x.value) && x.closest<HTMLElement>('[data-so-row]')!.dataset.pre !== undefined)?.value;
    if (like && row.dataset.pre !== undefined) i.placeholder = like;
    i.focus();
  }));
  $$('[data-so-x]').forEach((x) => x.addEventListener('click', () => $(`[data-so-chip="${x.closest<HTMLElement>('[data-so-row]')!.dataset.soRow}"]`)!.click()));
  const apple = socials.find((i) => i.dataset.social === 'appleMusic'), found = $<HTMLUListElement>('[data-so-found]');
  if (apple && found) {
    let t = 0, seq = 0;
    apple.addEventListener('input', () => {
      clearTimeout(t); const q = apple.value.trim(); if (q.length < 2 || isLink(q)) { found.hidden = true; return; }
      t = window.setTimeout(async () => {
        const n = ++seq, r = await fetch('/api/socials/apple?q=' + encodeURIComponent(q)).catch(() => null), d = r?.ok ? await r.json().catch(() => null) as { results?: { name: string; genre: string; url: string }[] } | null : null;
        if (n !== seq) return;
        found.replaceChildren(...(d?.results?.length ? d.results.map((a) => { const li = document.createElement('li'), b = document.createElement('button'); b.type = 'button'; b.textContent = [a.name, a.genre].filter(Boolean).join(' · '); b.addEventListener('click', () => { apple.value = a.url; found.hidden = true; paintSocial(apple); saveSocials(0); }); li.append(b); return li; })
          : [Object.assign(document.createElement('li'), { textContent: 'Nobody found by that name. You can paste your link instead.' })]));
        found.hidden = false;
      }, 300);
    });
  }
  const links = $('[data-links]')!, addB = $('[data-add-link]')!;
  const saveLinks = (wait: number) => {
    const all = $$('li', links).map((li) => ({ label: $<HTMLInputElement>('[data-l]', li)!.value.trim(), url: $<HTMLInputElement>('[data-u]', li)!.value.trim() }));
    change({ page: { links: all.filter((l) => l.label && /^(https?:\/\/)?[^\s/]+\.[^\s]{2,}/.test(l.url)).map((l) => ({ ...l, url: /^https?:\/\//.test(l.url) ? l.url : 'https://' + l.url })) } }, wait);
  };
  const addLink = (l = { label: '', url: '' }) => {
    const li = document.createElement('li');
    li.innerHTML = '<input class="input" data-l placeholder="Name" maxlength="40" aria-label="Link name"><input class="input" data-u placeholder="https://" inputmode="url" autocapitalize="off" aria-label="Link address"><button type="button" class="icon-btn" aria-label="Remove link">×</button>';
    $<HTMLInputElement>('[data-l]', li)!.value = l.label; $<HTMLInputElement>('[data-u]', li)!.value = l.url;
    li.addEventListener('input', () => saveLinks(900)); $('button', li)!.addEventListener('click', () => { li.remove(); addB.hidden = false; saveLinks(0); });
    links.append(li); addB.hidden = links.children.length >= 8; return li;
  };
  state.identity.page.links.forEach((l) => addLink(l)); addB.addEventListener('click', () => $('input', addLink())!.focus());

  /* ---------- photo and banner ---------- */
  const closeMenus = () => $$('[data-menu]').forEach((m) => { m.hidden = true; $('[data-cam]', m.parentElement!)?.setAttribute('aria-expanded', 'false'); });
  $$('[data-cam]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation(); const m = $(`[data-menu="${b.dataset.cam}"]`)!, open = m.hidden;
    closeMenus(); m.hidden = !open; b.setAttribute('aria-expanded', String(open)); if (open) $('input, button:not([hidden])', m)?.focus();
  }));
  // The picture itself is the bigger target for the same menu.
  $('[data-bn]')!.addEventListener('click', (e) => { e.stopPropagation(); $('[data-cam="cover"]')!.click(); }); $('[data-photo-preview]')!.addEventListener('click', (e) => { e.stopPropagation(); $('[data-cam="photo"]')!.click(); });
  document.addEventListener('click', (e) => { if (!(e.target as Element).closest?.('.pe-cam')) closeMenus(); });
  form.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenus(); });
  const bar = $<HTMLProgressElement>('[data-up]')!;
  const upload = (slot: string, blob: Blob) => new Promise<string>((res, rej) => {
    const x = new XMLHttpRequest(); x.open('POST', '/api/profile/image?slot=' + slot); x.setRequestHeader('content-type', blob.type); x.responseType = 'json';
    x.upload.onprogress = (e) => { if (e.lengthComputable) bar.value = e.loaded / e.total * 100; };
    x.onload = () => (x.status < 300 ? res(x.response.url as string) : rej(new Error(x.response?.error ?? 'Upload failed.'))); x.onerror = () => rej(new Error('Upload failed. Check your connection and try again.'));
    bar.value = 0; bar.hidden = false; x.send(blob);
  }).finally(() => { bar.hidden = true; });
  const photoTo = (url: string) => { $('[data-photo-preview]')!.style.backgroundImage = url ? `url(${url})` : ''; $('[data-remove="photo"]')!.hidden = !url; $('[data-up-l="photo"]')!.textContent = url ? 'Replace photo' : 'Upload photo'; window.dispatchEvent(new CustomEvent('opus:me-patch', { detail: { photo: url || null } })); refreshPreview(); };
  async function adjust() {
    const src = $('[data-bn]')!.dataset.src; if (!src) return;
    const { look } = state.identity.facts, r = await frameBanner(src, { x: look.x, y: state.identity.page.bannerY, zoom: look.zoom, dim: look.dim, blur: look.blur }); if (!r) return;
    change({ page: { bannerY: r.y }, facts: { look: { x: r.x, zoom: r.zoom, dim: r.dim, blur: r.blur } } }); if (await flush()) paintBanner();
  }
  $$<HTMLInputElement>('[data-upload]').forEach((input) => input.addEventListener('change', async () => {
    const file = input.files?.[0], slot = input.dataset.upload!; closeMenus(); if (!file) return;
    try {
      // Re-encoded in the browser: resized, turned upright, and every bit of metadata (GPS too) dropped before upload.
      const blob = slot === 'photo' ? await cropPhoto(file, 800) : await prepareImage(file, 2400, 'free'); if (!blob) return;
      const url = await upload(slot, blob);
      if (slot === 'photo') { photoTo(url); toast('Photo updated'); }
      else { $('[data-bn]')!.dataset.src = url; change({ page: { bannerY: 50 }, facts: { look: { x: 50, zoom: 1, dim: 0, blur: 0 } } }); await flush(); past.pop(); undoB.hidden = !past.length; paintBanner(); await adjust(); }
    } catch (e) { toast((e as Error).message || 'Upload failed.', true); } finally { input.value = ''; }
  }));
  $('[data-frame]')!.addEventListener('click', () => { closeMenus(); void adjust(); });
  $$('[data-remove]').forEach((b) => b.addEventListener('click', async () => {
    closeMenus(); const slot = b.dataset.remove!;
    if (!(await confirmSheet({ title: slot === 'photo' ? 'Remove your photo?' : 'Remove your banner?', text: 'You can add another at any time.', yes: 'Remove' }))) return;
    const r = await fetch('/api/profile/image?slot=' + slot, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) { toast('Couldn’t remove it. Try again.', true); return; }
    if (slot === 'photo') photoTo(''); else { $('[data-bn]')!.dataset.src = ''; paintBanner(); refreshPreview(); }
  }));

  /* ---------- status ---------- */
  if (document.getElementById('on-status')) {
    initOnline();
    document.getElementById('on-status')!.addEventListener('close', async () => {
      const d = await fetch('/api/presence', { credentials: 'same-origin' }).then((r) => r.json()).catch(() => null) as { me?: { status: Parameters<typeof statusLabel>[0] | null } } | null, s = $('[data-status-say]');
      if (s && d?.me) s.textContent = d.me.status ? statusLabel(d.me.status) : 'Set a status';
    });
  }

  /* ---------- the preview: the real page, as someone else gets it ---------- */
  const pv = document.querySelector<HTMLDialogElement>('[data-pv]')!, body = $('[data-pv-b]', pv)!;
  const pick = (n: string) => pv.querySelector<HTMLInputElement>(`[name="${n}"]:checked`)!.value;
  function fit() {
    const fr = $('iframe', body); if (!fr) return;
    const phone = pick('pv-size') === 'phone' || innerWidth <= 640, w = phone ? Math.min(390, body.clientWidth) : 1280, k = Math.min(1, body.clientWidth / w);
    body.dataset.size = phone ? 'phone' : 'desktop'; fr.style.cssText = `width:${w}px;height:${body.clientHeight / k}px;transform:scale(${k})`;
  }
  function drawPreview() {
    const as = pick('pv-as'), fr = document.createElement('iframe'); fr.title = 'Your profile'; fr.src = `/${state.profile.handle}?embed=1${as ? '&as=' + as : ''}`;
    // The old one stays until the new one is ready, so nothing flashes.
    fr.addEventListener('load', () => { while (body.firstElementChild && body.firstElementChild !== fr) body.firstElementChild.remove(); fit(); }); body.append(fr); fit();
  }
  function refreshPreview() { if (pv.open) drawPreview(); }
  document.querySelector('[data-pv-open]')!.addEventListener('click', async () => { if (waiting()) await flush(); requestAnimationFrame(drawPreview); });
  pv.addEventListener('change', (e) => ((e.target as HTMLInputElement).name === 'pv-as' ? drawPreview() : fit())); pv.addEventListener('close', () => body.replaceChildren());
  window.addEventListener('resize', () => { if (pv.open) fit(); });
  const rowOf: Record<string, string> = { banner: '#photo', photo: '#photo', links: '#links' };
  window.addEventListener('message', (e) => {
    const d = e.data as { opus?: string; edit?: string; eye?: string; to?: string };
    if (e.origin !== location.origin || d?.opus !== 'profile-preview' || !pv.open || !$$('iframe', body).some((f) => (f as HTMLIFrameElement).contentWindow === e.source)) return;
    if (d.eye && d.eye in state.identity.vis && (d.to === 'all' || d.to === 'me')) { void setVis(d.eye as VisKey, d.to); return; }
    if (!d.edit) return;
    const row = rowOf[d.edit] ? document.querySelector<HTMLElement>(rowOf[d.edit]!) : $(`[data-row="${d.edit === 'birthday' || d.edit === 'age' ? 'birth' : d.edit}"]`); if (!row) return;
    pv.addEventListener('close', () => setTimeout(() => { row.scrollIntoView({ block: 'center' }); row.querySelector<HTMLElement>('input:not([type=hidden]), textarea, select, button, a')?.focus({ preventScroll: true }); row.classList.add('is-lit'); setTimeout(() => row.classList.remove('is-lit'), 1400); }, 60), { once: true });
    closeSheet(pv);
  });
  if (location.hash === '#preview') openSheet(pv);
}
