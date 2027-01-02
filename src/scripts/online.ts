/**
 * Online in the browser (Bogo 2026-12-23): the row on Home and the list in Connections, kept true. Pressing a face opens
 * the shell's person sheet (person-sheet.ts); the member's own status is the shell's too (status-sheet.ts).
 * The row refreshes once a minute while it is in view, and never changes its order under a finger or an open sheet.
 */
import { glide } from '@/lib/motion';
import { UNKNOWN_LINE, REFRESH_MS } from '@/lib/online';
import type { Me } from './status-sheet';
import type { CardData } from '@/lib/online-html';

type W = Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; opusPlayer?: { play(t: NonNullable<CardData['listen']>): void } };
const w = window as W;
const toast = (t: string, error = false) => w.opusToast?.(t, error ? { error: true } : undefined);
interface Answer { total: number; row: string; head: string; unknown?: boolean; list?: string; me: Me }

export function initOnline() {
  const roots = document.querySelectorAll<HTMLElement>('[data-online], [data-online-people]');
  if (!roots.length) return;
  const row = document.querySelector<HTMLElement>('[data-online]'), list = row?.querySelector<HTMLElement>('[data-online-list]') ?? null;
  const people = document.querySelector<HTMLElement>('[data-online-people]');
  const example = [...roots].some((r) => r.hasAttribute('data-example'));
  // A press on a face opens the one person sheet of the app (person-sheet.ts); this file keeps the row true.
  const open = () => !!document.querySelector('dialog.ps[open]');
  const listen = (d: CardData) => { if (d.listen?.src) w.opusPlayer?.play(d.listen); };
  const onClick = (e: Event) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-on-example], [data-on-listen]');
    if (act) {
      if (act.hasAttribute('data-on-example')) { toast('This is an example person.'); return; }
      const d = act.closest('.on-li') ? (JSON.parse(act.closest('.on-li')!.querySelector<HTMLElement>('[data-on-person]')!.dataset.onPerson!) as CardData) : null;
      if (!d) return;
      if (act.hasAttribute('data-on-listen')) listen(d);
    }
  };
  roots.forEach((r) => r.addEventListener('click', onClick));

  /* ---------- the row: its ends and its arrows ---------- */
  const edges = () => {
    if (!list) return;
    const l = list.scrollLeft > 4, r = list.scrollLeft < list.scrollWidth - list.clientWidth - 4;
    list.parentElement!.dataset.more = [l && 'l', r && 'r'].filter(Boolean).join(' ');
  };
  let touched = 0;
  const touch = () => { touched = Date.now(); };
  list?.addEventListener('scroll', () => { edges(); touch(); }, { passive: true });
  (['pointerdown', 'pointermove', 'keydown'] as const).forEach((k) => list?.addEventListener(k, touch, { passive: true }));
  if (list) new ResizeObserver(edges).observe(list);
  // The arrows move by what is in view, less one person, so nobody is skipped.
  row?.querySelectorAll<HTMLElement>('[data-online-go]').forEach((b) => b.addEventListener('click', () => {
    if (!list) return;
    const step = list.clientWidth - (list.firstElementChild?.clientWidth ?? 0);
    list.scrollBy({ left: b.dataset.onlineGo === 'l' ? -step : step, behavior: glide() });
  }));

  /** The member's own facts, handed to the one status sheet in the shell (status-sheet.ts). */
  const known = (m: Me) => { window.dispatchEvent(new CustomEvent('opus:presence-me', { detail: m })); };

  /* ---------- staying true ---------- */
  /** Presence is told only while it is known: five minutes without an answer and every mark goes. */
  const unsure = (on: boolean) => { if (row) { if (on) { row.dataset.unknown = ''; last = ''; list?.querySelectorAll('[data-on-person]').forEach((b) => b.setAttribute('aria-label', (b.querySelector('.on-p__n')?.textContent ?? '') + ', ' + UNKNOWN_LINE)); } else delete row.dataset.unknown; } };
  /**
   * New facts in place, people where they are: what the row does while someone is using it. Whoever is new waits at
   * the end; whoever is gone leaves. The right order returns with the first refresh after they have let go.
   */
  const patch = (l: HTMLElement, next: HTMLElement) => {
    const old = new Map([...l.children].map((x) => [(x as HTMLElement).dataset.pid, x as HTMLElement]));
    for (const n of [...next.children] as HTMLElement[]) {
      const o = old.get(n.dataset.pid); old.delete(n.dataset.pid);
      if (!o) { l.append(n); continue; }
      if (o.outerHTML === n.outerHTML) continue;
      const had = o.contains(document.activeElement); o.replaceWith(n);
      if (had) n.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    }
    old.forEach((x) => x.remove());
  };
  let last = '', at = Date.now();
  async function refresh(force = false) {
    const root = row ?? people;
    if (!root?.isConnected || (!force && document.hidden)) return;
    const r = await fetch('/api/presence' + (people ? '?list' : ''), { credentials: 'same-origin' }).catch(() => null);
    if (!root.isConnected) return;
    if (!r?.ok) { if (!example && Date.now() - at > 5 * 60_000) unsure(true); return; }
    const a = (await r.json()) as Answer;
    at = Date.now(); known(a.me);
    // The preview's example people stay; only the member's own picture is real there.
    const mine = document.createElement('ul'); mine.innerHTML = a.row;
    if (example) { if (list && mine.firstElementChild) list.firstElementChild?.replaceWith(mine.firstElementChild); return; }
    unsure(!!a.unknown);
    if (list && a.row !== last) {
      const using = open() || Date.now() - touched < 10_000 || list.scrollLeft > 4 || list.matches(':hover') || list.contains(document.activeElement);
      if (using) { patch(list, mine); last = ''; } else { list.innerHTML = a.row; last = a.row; }
      edges();
    }
    const head = row?.querySelector<HTMLElement>('[data-online-head]');
    if (head && head.innerHTML !== a.head && !head.contains(document.activeElement)) head.innerHTML = a.head;
    if (people && !a.unknown) window.dispatchEvent(new CustomEvent('opus:online-list', { detail: { html: a.list ?? '', total: a.total } }));
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > REFRESH_MS) void refresh(); });
  setInterval(() => void refresh(), REFRESH_MS);
  // They changed something in the status sheet: their own picture says so at once.
  window.addEventListener('opus:presence', () => void refresh(true));
  // Somebody just arrived or started something: the row says so with the alert, not a minute later.
  window.addEventListener('opus:alert', () => window.setTimeout(() => void refresh(true), 1_500));
  // A request was answered from the sheet: a new connection takes their place in the row without a reload.
  window.addEventListener('opus:rel', () => void refresh(true));
  // Automatic status just changed (src/scripts/presence-beat.ts).
  window.addEventListener('opus:studio-said', () => { void refresh(true); });
  const first = document.querySelector<HTMLElement>('[data-online-me]')?.dataset.onlineMe;
  if (first) known(JSON.parse(first) as Me);
  edges();
}
