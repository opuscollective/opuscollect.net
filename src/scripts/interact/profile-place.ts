/**
 * Where a member was on a profile, kept while they are away from it: the tab, each tab's own place, and the posts that
 * had been loaded further down. Started once by the shell (src/scripts/ui.ts), because a page's own script begins again
 * at every visit. In this page's memory only, for ten minutes.
 */
import { freshRows } from '@/scripts/feed';
import { postsView } from '@/scripts/profile-posts';
import { arriveFrom, onScreen, spot, type Spot } from '@/scripts/interact/object';
import { tabOf, PROFILE_TABS, type ProfileTab } from '@/lib/profile-tabs';

export interface Place { at: number; tab: ProfileTab; y: Record<string, number>; grid: string; next: string; top: number; /** Which way the posts were being read, and what the full posts held. */ view: string; feed: string; feedNext: string }
const kept = new Map<string, Place>();
let back: Place | null = null, leaving: { who: string; read: () => Place | null } | null = null;

export const profilePage = () => document.querySelector<HTMLElement>('.op[data-who]');
export const panesOf = (op: HTMLElement) => new Map([...op.querySelectorAll<HTMLElement>('[data-pan]')].map((p) => [p.dataset.pan as ProfileTab, p]));
export function markTab(op: HTMLElement, id: ProfileTab) {
  op.dataset.on = id;
  panesOf(op).forEach((p, k) => { p.hidden = k !== id; });
  op.querySelectorAll<HTMLElement>('[data-tab]').forEach((b) => { const on = b.dataset.tab === id; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; });
  op.querySelector<HTMLElement>('.pft__on')?.style.setProperty('--i', String(PROFILE_TABS.findIndex((t) => t.id === id)));
}

/** The profile on screen says how to read its place when it is left. */
export const onLeave = (who: string, read: () => Place | null) => { leaving = { who, read }; };
/** Each tab's place on a profile just come Back to, once. */
export const arrived = (): Record<string, number> => { const y = back?.y ?? {}; back = null; return y; };
/** A post that was deleted never returns with a grid that was kept. */
export function postGone(id: string) {
  for (const k of kept.values()) {
    const t = document.createElement('template'); t.innerHTML = k.grid;
    t.content.querySelectorAll(`[data-key="${CSS.escape(id)}"]`).forEach((x) => x.remove()); k.grid = t.innerHTML;
    t.innerHTML = k.feed; t.content.querySelectorAll(`[data-post="${CSS.escape(id)}"]`).forEach((x) => x.remove()); k.feed = t.innerHTML;
  }
}

/** The posts loaded further down go back under the fresh first page before the page is scrolled. */
function putBack() {
  back = null;
  const op = profilePage(), k = op && kept.get(op.dataset.who ?? '');
  if (!op || !k || Date.now() - k.at > 600_000) return;
  const grid = op.querySelector<HTMLElement>('[data-grid]');
  if (grid && k.grid) {
    const t = document.createElement('template'); t.innerHTML = k.grid;
    const has = new Set([...grid.children].map((c) => (c as HTMLElement).dataset.key));
    [...t.content.children].forEach((c) => { if (!has.has((c as HTMLElement).dataset.key)) grid.append(c); });
    if (k.next) grid.dataset.next = k.next; else delete grid.dataset.next;
  }
  const list = op.querySelector<HTMLElement>('[data-pfeed] [data-feed-list]');
  if (list && k.view === 'feed' && k.feed) {
    list.innerHTML = k.feed; freshRows(list); list.dataset.read = ''; if (k.feedNext) list.dataset.next = k.feedNext;
    postsView(op, 'feed');
  }
  markTab(op, tabOf(location.hash) ?? 'posts');
  back = k;
  addEventListener('opus:page', () => { if (profilePage() === op) window.scrollTo({ top: k.top, behavior: 'instant' as ScrollBehavior }); }, { once: true });
}

let wired = false;
export function initProfilePlace() {
  if (wired) return; wired = true;
  addEventListener('opus:going', () => {
    const l = leaving, k = l?.read(); leaving = null; if (!l || !k) return;
    kept.delete(l.who); kept.set(l.who, k); if (kept.size > 6) kept.delete(kept.keys().next().value!);
  });
  // A tile that was pressed becomes the post: its picture travels to where it stands in the page that opens.
  let press: { id: string; s: Spot; at: number } | null = null;
  addEventListener('click', (e) => {
    const li = (e.target as Element | null)?.closest?.<HTMLElement>('[data-tiles="posts"] .pt--post'), p = li?.querySelector<HTMLElement>('.pt__p');
    press = li && p ? { id: li.dataset.key!, s: spot(p), at: performance.now() } : null;
  }, true);
  addEventListener('opus:put', (e) => {
    const from = press; press = null; if (!from || (e as CustomEvent<{ how: string }>).detail.how === 'pop' || performance.now() - from.at > 4000) return;
    const m = document.querySelector<HTMLElement>(`[data-run] [data-post="${CSS.escape(from.id)}"] .fp__media > *`);
    if (m && onScreen(from.s)) requestAnimationFrame(() => { const a = arriveFrom(m, from.s, 320); if (a) { m.style.position = 'relative'; m.style.zIndex = '3'; a.finished.catch(() => undefined).then(() => { m.style.position = m.style.zIndex = ''; }); } });
  });
  addEventListener('opus:put', (e) => { if ((e as CustomEvent<{ how: string }>).detail.how === 'pop') putBack(); else back = null; });
}
