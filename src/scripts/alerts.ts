/**
 * Alerts on screen (Bogo 2027-01-01): one small pane of glass at a time. Who may be told what was decided on the server
 * (src/server/alerts.ts) before anything arrived here; this file only decides the moment. Started once per document.
 * - One pane, never a stack: what arrives together is one sentence, what arrives next waits its turn for a minute.
 * - Only in the tab being looked at, and once: tabs share the ids already shown.
 * - Never over a dialog or a tip, never while the phone's keyboard is up. Do Not Disturb is the server's: nothing is sent.
 * - It stays while the pointer or the focus is on it, and is put away by a press, a flick up, or by itself.
 */
import { faceAttrs } from '@/lib/face';
import { esc } from '@/lib/html';
import { SHOW_MS, STALE_MS, alertWords, enqueue, type AlertCard, type AlertEvent } from '@/lib/alerts';
import { DND_KEY } from './status-sheet';

type W = Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; opusSession?: { id: string; role: string } | null; __alerts?: boolean };
const w = window as W;
const SEEN = 'opus.alerts.seen';
const read = (k: string) => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } };
/** True for the first tab to ask. */
function first(id: string): boolean {
  const ids = read(SEEN).split(' ').filter(Boolean);
  if (ids.includes(id)) return false;
  try { localStorage.setItem(SEEN, [...ids, id].slice(-30).join(' ')); } catch { /* private mode: this tab alone */ }
  return true;
}
const face = (p: AlertEvent['who']) => `<span class="person__pic${p.photo ? '' : ' st-blank'}"${faceAttrs(p.name, p.photo)}${p.photo ? ` style="background-image:url(&quot;${esc(p.photo.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16)))}&quot;)"` : ''}></span>`;

export function alertHtml(c: AlertCard, hosting: string): string {
  const { line, sub } = alertWords(c), p = c.who[0]!, h = esc(p.handle), one = c.who.length === 1;
  const go = (href: string, label: string, strong = false) => `<a class="btn-app btn-app--sm${strong ? '' : ' btn-app--ghost'}" href="${esc(href)}" data-al-go>${label}</a>`;
  const message = `<button class="btn-app btn-app--sm btn-app--ghost" type="button" data-message-handle="${h}" data-al-go>Message</button>`;
  const acts = c.type === 'invite' ? go('/sessions/' + c.session!.id, 'Join session', true)
    // A public Session is joined by asking: the host lets each person in.
    : c.type === 'session' ? go('/sessions/' + c.session!.id, c.session!.capacity && c.session!.people >= c.session!.capacity ? 'View session' : 'Request to join', true)
    : !one ? go('/network?tab=online', 'See who’s here')
    : c.type === 'available' ? go('/' + p.handle, 'View profile') + message
    : message + (hosting ? `<button class="btn-app btn-app--sm btn-app--ghost" type="button" data-al-invite="${h}" data-name="${esc(p.name)}">Invite to session</button>` : '');
  return `<span class="al__faces" data-type="${c.type}">${c.who.slice(0, 2).map(face).join('')}</span><span class="al__t"><b>${esc(line)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>` +
    '<button class="al__x" type="button" data-al-x aria-label="Dismiss"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button>' +
    `<span class="al__acts">${acts}</span>`;
}

export function startAlerts() {
  const host = document.querySelector<HTMLElement>('[data-alerts]');
  if (!host || w.__alerts) return;
  w.__alerts = true;
  let waiting: AlertCard[] = [], on: { el: HTMLElement; card: AlertCard } | null = null, timer = 0, left = 0, since = 0;
  const free = () => !document.hidden && !document.querySelector('dialog[open], .spot') && !document.documentElement.classList.contains('kb-open');
  const hosting = () => (w.opusSession?.role === 'host' ? w.opusSession.id : '');

  const away = () => {
    if (!on) return;
    clearTimeout(timer);
    const el = on.el; on = null;
    el.classList.remove('is-in'); el.style.transform = '';
    let gone = false;
    const done = () => { if (gone) return; gone = true; el.remove(); window.setTimeout(next, 400); };
    el.addEventListener('transitionend', done); window.setTimeout(done, 320);
  };
  const run = () => { clearTimeout(timer); since = Date.now(); timer = window.setTimeout(away, left); };
  const hold = () => { clearTimeout(timer); left = Math.max(2_000, left - (Date.now() - since)); };
  function next() {
    const t = Date.now();
    waiting = waiting.filter((c) => t - c.at < STALE_MS);
    if (on || !waiting.length || !free()) return;
    const next0 = waiting.shift()!;
    // Said once, by whichever tab gets to show it: another tab may have said part of this already.
    const mine = next0.ids.map((id) => first(id)), card = { ...next0, who: next0.who.filter((_, i) => mine[i]) };
    if (!card.who.length) { next(); return; }
    const el = document.createElement('div');
    el.className = 'al glass glass--dense'; el.innerHTML = alertHtml(card, hosting());
    host!.append(el); on = { el, card };
    void el.offsetWidth; el.classList.add('is-in');
    left = SHOW_MS; run();
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hold(); }); el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !el.contains(document.activeElement)) run(); });
    el.addEventListener('focusin', hold); el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget as Node | null)) run(); });
    // A flick up puts it away; anything less goes back.
    let y0 = 0, dy = 0, id = -1;
    el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' || (e.target as HTMLElement).closest('a, button')) return; id = e.pointerId; y0 = e.clientY; dy = 0; hold(); el.setPointerCapture(id); el.classList.add('is-held'); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; dy = e.clientY - y0; el.style.transform = `translate3d(0, ${dy < 0 ? dy : dy / 5}px, 0)`; });
    const up = (e: PointerEvent) => { if (e.pointerId !== id) return; id = -1; el.classList.remove('is-held'); if (dy < -24) away(); else { el.style.transform = ''; run(); } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  host.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement, inv = t.closest<HTMLElement>('[data-al-invite]');
    if (t.closest('[data-al-x], [data-al-go]')) { away(); return; }
    if (!inv) return;
    const id = hosting(); if (!id) { away(); return; }
    hold(); inv.setAttribute('data-busy', '');
    const r = await fetch('/api/sessions/' + encodeURIComponent(id), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', userId: inv.dataset.alInvite }) }).catch(() => null);
    inv.removeAttribute('data-busy');
    if (r?.ok) { away(); w.opusToast?.('Invited ' + inv.dataset.name); } else { run(); w.opusToast?.(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The invitation didn’t go through.', { error: true }); }
  });
  host.addEventListener('keydown', (e) => { if (e.key === 'Escape') away(); });

  window.addEventListener('opus:alert', (ev) => {
    const e = (ev as CustomEvent<AlertEvent>).detail;
    if (!e?.id || !e.who) return;
    // Already looking at it.
    if (e.session && (location.pathname === '/sessions/' + e.session.id || w.opusSession?.id === e.session.id)) return;
    waiting = enqueue(waiting, e, Date.now()); next();
  });
  // A tab that was behind shows what is still fresh, unless another tab already did.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) window.setTimeout(next, 600); });
  window.setInterval(next, 3_000);
  window.addEventListener('opus:presence', () => { if (read(DND_KEY) === '1') { waiting = []; away(); } });
}
