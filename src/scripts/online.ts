/**
 * Online in the browser (Bogo 2026-12-23): the row on Home, the list in Connections and the card for one person.
 * One card per page (OnlineRow.astro / OnlineKit); the member's own status is the shell's (status-sheet.ts). Pressing a face opens the
 * card where you are: nothing navigates, nothing scrolls, and whatever is playing keeps playing.
 * The row refreshes once a minute while it is in view (never hidden, never while the finger or the card is on it).
 */
import { faceAttrs } from '@/lib/face';
import { esc } from '@/lib/html';
import { glide } from '@/lib/motion';
import { UNKNOWN_LINE, REFRESH_MS } from '@/lib/online';
import type { Me } from './status-sheet';
import type { CardData } from '@/lib/online-html';
import { SEAL_SVG } from '@/lib/person';

type W = Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; opusPlayer?: { play(t: NonNullable<CardData['listen']>): void } };
const w = window as W;
const toast = (t: string, error = false) => w.opusToast?.(t, error ? { error: true } : undefined);
interface Answer { total: number; row: string; head: string; unknown?: boolean; list?: string; me: Me }
const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));

const BELL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.700" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4"/></svg>';
function cardHtml(d: CardData): string {
  const ex = d.sample ? ' data-on-example' : '';
  const btn = (a: string, cls: string): string => {
    if (d.sample) return `<button class="btn-app ${cls}" type="button"${ex}>${a === 'join' ? 'Request to join' : a === 'listen' ? 'Listen' : a === 'message' ? 'Message' : a === 'invite' ? 'Invite to session' : a === 'start' ? 'Start a session' : 'View profile'}</button>`;
    if (a === 'join') return `<a class="btn-app ${cls}" href="/sessions/${esc(d.session)}">Request to join</a>`;
    if (a === 'listen') return `<button class="btn-app ${cls}" type="button" data-on-listen>Listen</button>`;
    if (a === 'message') return `<button class="btn-app ${cls}" type="button" data-message-handle="${esc(d.handle)}" data-on-close>Message</button>`;
    if (a === 'start') return `<a class="btn-app ${cls}" href="/sessions/new?with=${esc(encodeURIComponent(d.handle))}">Start a session</a>`;
    if (a === 'invite') return `<button class="btn-app ${cls}" type="button" data-on-invite>Invite to session</button>`;
    return `<a class="btn-app ${cls}" href="/${esc(d.handle)}">View profile</a>`;
  };
  // One filled action: what they are doing (join, listen), else Message. The rest stand under it as equals.
  const [first, ...rest] = d.acts;
  return `<div class="on-card__top"><span class="on-card__pic" data-state="${esc(d.state)}"><span class="person__pic${d.photo ? '' : ' st-blank'}"${faceAttrs(d.name, d.photo)}${d.photo ? ` style="background-image:url(&quot;${esc(cssUrl(d.photo))}&quot;)"` : ''}></span></span>` +
    `<span class="on-card__t"><b><span>${esc(d.name)}</span>${d.verified ? SEAL_SVG : ''}</b>${d.role ? `<small>${esc(d.role)}</small>` : ''}<small class="on-card__now">${esc(d.line)}</small>${d.sub ? `<small>${esc(d.sub)}</small>` : ''}</span>${d.sample || !document.querySelector('[data-online-me][data-alerts-on]') ? '' : `<button class="icon-btn on-card__bell" type="button" data-on-close data-sheet-open="al-prefs" data-alerts-for="${esc(d.handle)}" data-name="${esc(d.name)}" aria-label="Alerts from ${esc(d.name)}">${BELL}</button>`}</div>` +
    `<div class="on-card__acts">${btn(first!, 'btn-app--block')}<div class="on-card__row">${rest.map((a) => btn(a, 'btn-app--ghost')).join('')}</div></div>`;
}

export function initOnline() {
  const roots = document.querySelectorAll<HTMLElement>('[data-online], [data-online-people]');
  const pop = document.querySelector<HTMLElement>('[data-online-pop]'), sheet = document.querySelector<HTMLDialogElement>('#on-card'), body = document.querySelector<HTMLElement>('[data-online-card]');
  if (!roots.length || !pop || !sheet || !body) return;
  const row = document.querySelector<HTMLElement>('[data-online]'), list = row?.querySelector<HTMLElement>('[data-online-list]') ?? null;
  const people = document.querySelector<HTMLElement>('[data-online-people]');
  const example = [...roots].some((r) => r.hasAttribute('data-example'));
  const phone = window.matchMedia('(max-width: 960px)');
  let card: CardData | null = null, opener: HTMLElement | null = null, hosting = row?.dataset.hosting ?? people?.dataset.hosting ?? '';

  /* ---------- the card ---------- */
  const close = () => { if (sheet.open) sheet.querySelector<HTMLElement>('[data-sheet-close]')?.click(); if (pop.matches(':popover-open')) pop.hidePopover(); };
  let pinned = false, wait = 0, leave = 0;
  let openedAt = 0;
  const place = (b: HTMLElement) => {
    const f = (b.querySelector('.on-p__pic') ?? b).getBoundingClientRect(), width = pop.offsetWidth, height = pop.offsetHeight;
    const left = Math.max(12, Math.min(innerWidth - width - 12, f.left + f.width / 2 - width / 2));
    const under = b.getBoundingClientRect().bottom + 8, top = under + height > innerHeight - 12 ? Math.max(12, f.top - height - 10) : under;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    pop.style.setProperty('--on-ox', (f.left + f.width / 2 - left) + 'px');
  };
  /** `peek`: a mouse resting on a face. The focus stays where it is, and leaving puts the card away. */
  const openCard = (b: HTMLElement, peek = false) => {
    const same = pop.matches(':popover-open') && opener === b;
    if (!peek) clearTimeout(wait);
    card = JSON.parse(b.dataset.onPerson!) as CardData; opener = b; pinned = !peek;
    // What was true when the server last answered is not said once it stopped answering.
    if (b.closest('[data-unknown]')) card = { ...card, state: 'away', line: UNKNOWN_LINE, sub: '', listen: null, session: '', acts: card.acts.filter((a) => a !== 'join' && a !== 'listen') };
    if (same) { if (!peek) pop.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true }); return; }
    if (phone.matches) { body.innerHTML = cardHtml(card); sheet.setAttribute('aria-label', card.name); sheet.showModal(); return; }
    pop.innerHTML = cardHtml(card); pop.setAttribute('aria-label', card.name);
    if (!pop.matches(':popover-open')) pop.showPopover();
    place(b); openedAt = Date.now();
    if (!peek) pop.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  };
  // Rest on a face for a moment and the card comes; a press keeps it. Never on touch, where a press opens the sheet.
  const mouse = window.matchMedia('(hover: hover) and (pointer: fine)');
  const stay = () => clearTimeout(leave), part = () => { clearTimeout(wait); clearTimeout(leave); if (!pinned && pop.matches(':popover-open')) leave = window.setTimeout(() => { if (!pinned) pop.hidePopover(); }, 220); };
  roots.forEach((r) => {
    r.addEventListener('pointerover', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-on-person]');
      if (!b || e.pointerType !== 'mouse' || !mouse.matches || phone.matches || b.contains(e.relatedTarget as Node | null)) return;
      stay(); clearTimeout(wait);
      if (pop.matches(':popover-open') && pinned) return;
      wait = window.setTimeout(() => { if (b.isConnected && !document.querySelector('dialog[open]')) openCard(b, true); }, pop.matches(':popover-open') ? 120 : 380);
    });
    r.addEventListener('pointerout', (e) => { const b = (e.target as HTMLElement).closest('[data-on-person]'); if (e.pointerType === 'mouse' && b && !b.contains(e.relatedTarget as Node | null)) part(); });
  });
  pop.addEventListener('pointerenter', stay); pop.addEventListener('pointerleave', part);
  pop.addEventListener('focusin', () => { pinned = true; });
  pop.addEventListener('focusout', (e) => { const to = e.relatedTarget as Node | null; if (to && !pop.contains(to)) close(); });
  document.addEventListener('pointerdown', (e) => { const t = e.target as Node; if (pop.matches(':popover-open') && !pop.contains(t) && !opener?.contains(t)) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pop.matches(':popover-open')) { e.preventDefault(); close(); } });
  // Leaving the card gives the focus back to the face it came from, unless the press went somewhere else.
  pop.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState === 'closed' && pop.contains(document.activeElement)) opener?.focus({ preventScroll: true });
  });
  const listen = (d: CardData) => { if (d.listen?.src) w.opusPlayer?.play(d.listen); };
  const onClick = async (e: Event) => {
    const t = e.target as HTMLElement;
    const act = t.closest<HTMLElement>('[data-on-example], [data-on-listen], [data-on-invite], [data-on-close]');
    if (act) {
      if (act.hasAttribute('data-on-example')) { toast('This is an example person.'); return; }
      const d = act.closest('.on-li') ? (JSON.parse(act.closest('.on-li')!.querySelector<HTMLElement>('[data-on-person]')!.dataset.onPerson!) as CardData) : card;
      if (!d) return;
      if (act.hasAttribute('data-on-listen')) { listen(d); close(); return; }
      if (act.hasAttribute('data-on-close')) { close(); return; }
      act.setAttribute('data-busy', '');
      const r = await fetch('/api/sessions/' + encodeURIComponent(hosting), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', userId: d.handle }) }).catch(() => null);
      act.removeAttribute('data-busy');
      if (r?.ok) { close(); toast('Invited ' + d.name); } else toast(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The invitation didn’t go through.', true);
      return;
    }
    const b = t.closest<HTMLElement>('[data-on-person]');
    if (b) openCard(b);
  };
  roots.forEach((r) => r.addEventListener('click', onClick));
  pop.addEventListener('click', onClick); sheet.addEventListener('click', onClick);

  /* ---------- the row: its ends and its arrows ---------- */
  const edges = () => {
    if (!list) return;
    const l = list.scrollLeft > 4, r = list.scrollLeft < list.scrollWidth - list.clientWidth - 4;
    list.parentElement!.dataset.more = [l && 'l', r && 'r'].filter(Boolean).join(' ');
  };
  let touched = 0;
  const touch = () => { touched = Date.now(); };
  // Pressing a face at the edge brings it into view: the card goes with it. Any later scroll puts the card away.
  list?.addEventListener('scroll', () => { edges(); touch(); if (!pop.matches(':popover-open') || phone.matches) return; if (opener && Date.now() - openedAt < 400) place(opener); else close(); }, { passive: true });
  (['pointerdown', 'pointermove', 'keydown'] as const).forEach((k) => list?.addEventListener(k, touch, { passive: true }));
  if (list) new ResizeObserver(edges).observe(list);
  // The arrows move by what is in view, less one person, so nobody is skipped.
  row?.querySelectorAll<HTMLElement>('[data-online-go]').forEach((b) => b.addEventListener('click', () => {
    if (!list) return;
    const step = list.clientWidth - (list.firstElementChild?.clientWidth ?? 0);
    list.scrollBy({ left: b.dataset.onlineGo === 'l' ? -step : step, behavior: glide() });
  }));

  /** The member's own facts, handed to the one status sheet in the shell (status-sheet.ts). */
  const known = (m: Me) => { hosting = m.hosting ?? ''; window.dispatchEvent(new CustomEvent('opus:presence-me', { detail: m })); };

  /* ---------- people to meet ---------- */
  document.querySelectorAll<HTMLElement>('[data-online-meet]').forEach((m) => m.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-meet]');
    if (!b || b.disabled) return;
    if (!b.dataset.meet) { toast('This is an example person.'); return; }
    b.disabled = true; b.setAttribute('data-busy', '');
    const r = await fetch('/api/connections', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ to: b.dataset.meet, message: '' }) }).catch(() => null);
    b.removeAttribute('data-busy');
    if (r?.ok) { b.textContent = 'Requested'; return; }
    b.disabled = false; toast(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t go through. Try again.', true);
  }));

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
    if (!root?.isConnected || (!force && (document.hidden || pop!.matches(':popover-open') || sheet!.open))) return;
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
      const using = Date.now() - touched < 10_000 || list.scrollLeft > 4 || list.matches(':hover') || list.contains(document.activeElement);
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
  // Automatic status just changed (src/scripts/presence-beat.ts).
  window.addEventListener('opus:studio-said', () => { if (!pop!.matches(':popover-open') && !sheet!.open) void refresh(true); });
  const first = document.querySelector<HTMLElement>('[data-online-me]')?.dataset.onlineMe;
  if (first) known(JSON.parse(first) as Me);
  edges();
}
