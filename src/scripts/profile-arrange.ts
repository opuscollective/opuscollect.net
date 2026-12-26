/**
 * What happens inside a profile's tabs: narrowing a grid, the Library as artwork or a list, and, for its owner, choosing
 * what leads (pins), what they show of other people's work, and answering credits. The page changes at once and goes
 * back to how it was, with words, when the server says no. Every choice is one key of the page settings (/api/page).
 */
import { flip } from '@/scripts/interact/leave';
import { confirmSheet } from '@/scripts/confirm-sheet';
import { TILE_MARK } from '@/lib/profile-tiles';

interface PageSet { pinPosts: string[]; pinWorks: string[]; creditWorks: string[]; demo: boolean }
const MAX: Record<'pinPosts' | 'pinWorks', number> = { pinPosts: 3, pinWorks: 6 };
const VIEW = 'opus.lib.view';
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error?: boolean }) => void }).opusToast?.(t, error ? { error: true } : undefined);
const post = async (url: string, body: unknown) => {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'That didn’t save. Try again.');
};
const seen = (list: HTMLElement) => () => ([...list.children] as HTMLElement[]).filter((x) => x.offsetParent);

function filters(op: HTMLElement) {
  op.querySelectorAll<HTMLElement>('[data-flt]').forEach((bar) => bar.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-tag]'), list = op.querySelector<HTMLElement>(`[data-tiles="${bar.dataset.flt}"]`); if (!b || !list) return;
    bar.querySelectorAll('[data-tag]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    const t = b.dataset.tag!;
    flip(seen(list), () => ([...list.children] as HTMLElement[]).forEach((li) => { li.hidden = !!t && !(li.dataset.tags ?? '').split('|').includes(t); }), { ms: 220 });
  }));
}
function library(op: HTMLElement) {
  const lb = op.querySelector<HTMLElement>('[data-lb]'); if (!lb) return;
  const set = (v: string) => { lb.dataset.view = v; lb.querySelectorAll<HTMLElement>('[data-lb-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lbView === v))); };
  try { if (localStorage.getItem(VIEW) === 'list') set('list'); } catch { /* the grid */ }
  lb.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-lb-view]'); if (!b) return;
    set(b.dataset.lbView!); try { localStorage.setItem(VIEW, b.dataset.lbView!); } catch { /* for this visit */ }
  });
}

export function initArrange(): void {
  const op = document.querySelector<HTMLElement>('.op[data-who]'); if (!op) return;
  filters(op); library(op);
  // A picture that doesn't come (a video taken down, a site that is away) leaves its words, never a broken frame.
  const lost = (img: HTMLImageElement) => {
    const li = img.closest<HTMLElement>('.pt'); if (!li || li.querySelector('.pt__say, .pt__f')) { img.remove(); return; }
    const s = document.createElement('span'); s.className = 'pt__say pt__say--t'; s.setAttribute('aria-hidden', 'true');
    s.textContent = li.querySelector('.hl__t')?.textContent || (li.querySelector('.pt__a')?.getAttribute('aria-label') ?? '').replace(/^Pinned\. |^Video: |\. \d+ likes?, \d+ comments?$/g, '').replace(/^Video: /, '').replace(/https?:\/\/\S+/g, '').trim() || 'Video';
    li.classList.add('pt--say'); img.replaceWith(s);
  };
  op.addEventListener('error', (e) => { const t = e.target as Element; if (t instanceof HTMLImageElement && t.matches('.pt__i')) lost(t); }, true);
  op.querySelectorAll<HTMLImageElement>('.pt__i').forEach((i) => { if (i.complete && !i.naturalWidth && i.getAttribute('src')) lost(i); });
  // A post opened from the grid comes back to it (src/pages/p/[id].astro).
  op.addEventListener('click', (e) => { if ((e.target as Element).closest('[data-tiles="posts"] .pt__a')) try { sessionStorage.setItem('opus.grid', op.dataset.who!); } catch { /* Back still works */ } });
  const raw = op.querySelector('[data-page-set]')?.textContent; if (!raw) return;
  let page = JSON.parse(raw) as PageSet, queue: Promise<unknown> = Promise.resolve();
  /** One save after another, so two quick presses never overwrite each other. */
  const save = (body: Partial<Record<string, unknown>>) => { const p = queue.then(() => post('/api/page', body)); queue = p.catch(() => undefined); return p; };

  op.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-arrange]'); if (!b) return;
    const on = b.getAttribute('aria-pressed') !== 'true', pane = b.closest<HTMLElement>('[data-pan]')!;
    b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Done' : 'Arrange'; pane.classList.toggle('is-arranging', on);
  });

  const paint = (li: HTMLElement, b: HTMLElement, on: boolean) => {
    b.setAttribute('aria-pressed', String(on)); b.textContent = on ? 'Unpin' : 'Pin'; li.toggleAttribute('data-pinned', on);
    const pic = li.querySelector('.pt__p')!; let m = pic.querySelector('.pt__m');
    const at = m && [...m.children].find((s) => s.innerHTML === pinShape); at?.remove();
    if (on) { if (!m) { m = document.createElement('span'); m.className = 'pt__m'; pic.append(m); } m.insertAdjacentHTML('beforeend', TILE_MARK.pin); }
  };
  const pinShape = (() => { const t = document.createElement('template'); t.innerHTML = TILE_MARK.pin; return t.content.firstElementChild!.innerHTML; })();
  const pin = async (b: HTMLElement, key: 'pinPosts' | 'pinWorks') => {
    const li = b.closest<HTMLElement>('.pt')!, list = li.parentElement!, id = b.dataset.id!, was = [...page[key]], on = !was.includes(id);
    if (on && was.length >= MAX[key]) { toast(`You can pin ${MAX[key]}. Unpin one first.`, true); return; }
    const next = on ? [...was, id] : was.filter((x) => x !== id), before = li.nextElementSibling;
    page = { ...page, [key]: next };
    const pins = () => ([...list.children] as HTMLElement[]).filter((x) => x.hasAttribute('data-pinned') && x !== li);
    // A pinned tile joins the end of the pins; an unpinned one stands right after them until the page is next drawn.
    flip(seen(list), () => { paint(li, b, on); const p = pins(); if (p.length) p.at(-1)!.after(li); else list.prepend(li); }, { ms: 260 });
    try { await save(key === 'pinWorks' ? { pinWorks: next, creditWorks: page.creditWorks, featured: null, essentials: [] } : { pinPosts: next }); }
    catch (err) { page = { ...page, [key]: was }; flip(seen(list), () => { paint(li, b, !on); list.insertBefore(li, before); }, { ms: 260 }); toast((err as Error).message, true); }
  };
  const showCredit = async (b: HTMLElement) => {
    const id = b.dataset.id!, was = [...page.creditWorks], pinsWere = page.pinWorks, on = !was.includes(id), next = on ? [...was, id] : was.filter((x) => x !== id);
    page = { ...page, creditWorks: next, pinWorks: on ? page.pinWorks : page.pinWorks.filter((x) => x !== id) };
    const all = op.querySelectorAll<HTMLElement>(`[data-tile-act="credit-work"][data-id="${CSS.escape(id)}"]`);
    const say = (v: boolean) => all.forEach((x) => { x.setAttribute('aria-pressed', String(v)); x.textContent = v ? 'Take out of Works' : 'Show in Works'; });
    say(on);
    const works = op.querySelector<HTMLElement>('[data-tiles="works"]'), here = works?.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`), src = op.querySelector<HTMLElement>(`[data-tiles="credits"] [data-key="${CSS.escape(id)}"]`);
    let undo = () => {};
    if (on && works && src) { const c = src.cloneNode(true) as HTMLElement; works.append(c); undo = () => c.remove(); }
    else if (!on && here) { const next = here.nextSibling, par = here.parentNode!; here.remove(); undo = () => par.insertBefore(here, next); }
    try { await save({ creditWorks: next, pinWorks: page.pinWorks, ...(on ? {} : { featured: null, essentials: [] }) }); toast(on ? 'Shown in Works' : 'Only in Credits now'); if (on && !works) location.reload(); }
    catch (err) { page = { ...page, creditWorks: was, pinWorks: pinsWere }; say(!on); undo(); toast((err as Error).message, true); }
  };
  const drop = async (b: HTMLElement) => {
    const li = b.closest<HTMLElement>('.pt')!;
    if (!(await confirmSheet({ title: 'Remove this credit?', text: 'It leaves your profile and your name comes off the work. You can add it back yourself from the work’s page.', yes: 'Remove', no: 'Keep it' }))) return;
    b.dataset.busy = '';
    try { for (const id of b.dataset.id!.split(',').filter(Boolean)) await post('/api/credits/' + encodeURIComponent(id), { action: 'decline' }); flip(seen(li.parentElement!), () => li.remove(), { ms: 220 }); op.querySelector(`[data-tiles="works"] [data-key="${CSS.escape(li.dataset.key!)}"]`)?.remove(); toast('Credit removed'); }
    catch (err) { delete b.dataset.busy; toast((err as Error).message, true); }
  };
  op.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-tile-act]'); if (!b || b.dataset.busy !== undefined) return;
    e.preventDefault();
    const act = b.dataset.tileAct;
    if (act === 'pin-post') void pin(b, 'pinPosts'); else if (act === 'pin-work') void pin(b, 'pinWorks'); else if (act === 'credit-work') void showCredit(b); else if (act === 'drop-credit') void drop(b);
  });

  // Somebody credited them: yes puts it on the profile, no takes it off the work.
  op.querySelectorAll<HTMLElement>('[data-credit]').forEach((li) => li.addEventListener('click', async (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-credit-act]'); if (!b || li.dataset.busy !== undefined) return;
    li.dataset.busy = ''; b.dataset.busy = '';
    try { await post(`/api/releases/${li.dataset.credit}/credits`, { do: 'answer', action: b.dataset.creditAct, ids: li.dataset.ids!.split(',') }); if (b.dataset.creditAct === 'confirm') { location.hash = 'credits'; location.reload(); return; } const ul = li.parentElement!; li.remove(); if (!ul.children.length) ul.remove(); toast('Declined'); }
    catch (err) { delete li.dataset.busy; delete b.dataset.busy; toast((err as Error).message, true); }
  }));

  // The Library's order. The row menu may be standing in a phone's sheet, so the item is found by its id.
  op.querySelectorAll<HTMLElement>('[data-lb-move]').forEach((b) => b.addEventListener('click', async () => {
    const li = op.querySelector<HTMLElement>(`[data-demo="${CSS.escape(b.dataset.lbMove!)}"]`)!, list = li.parentElement!, to = Number(b.dataset.dir) < 0 ? li.previousElementSibling : li.nextElementSibling;
    li.querySelector('details')?.removeAttribute('open'); if (!to) return;
    const back = li.nextElementSibling;
    flip(seen(list), () => { if (Number(b.dataset.dir) < 0) to.before(li); else to.after(li); }, { ms: 260 });
    const demoOrder = ([...list.children] as HTMLElement[]).map((x) => x.dataset.demo!);
    try { await save({ demoOrder, ...(page.demo ? { featured: null } : {}) }); page.demo = false; } catch (err) { flip(seen(list), () => list.insertBefore(li, back), { ms: 260 }); toast((err as Error).message, true); }
  }));

  // A new post takes its place in the grid without the page going away.
  const added = async () => {
    if (!op.isConnected) return;
    const grid = op.querySelector<HTMLElement>('[data-grid]'); if (!grid) { location.hash = ''; location.reload(); return; }
    try {
      const r = await fetch(grid.dataset.src!, { credentials: 'same-origin' }); if (!r.ok) throw new Error();
      const t = document.createElement('template'); t.innerHTML = ((await r.json()) as { html: string }).html;
      const has = new Set(([...grid.children] as HTMLElement[]).map((c) => c.dataset.key));
      const fresh = ([...t.content.children] as HTMLElement[]).filter((c) => !has.has(c.dataset.key)), last = [...grid.querySelectorAll(':scope > [data-pinned]')].at(-1);
      flip(seen(grid), () => { if (last) last.after(...fresh); else grid.prepend(...fresh); }, { ms: 260 });
    } catch { location.reload(); }
  };
  addEventListener('opus:posted', () => void added());
}
