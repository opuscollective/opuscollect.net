/**
 * Live now on Home (src/lib/live-row.ts), kept true while the page is being looked at: counts change in place, a Session
 * that ended leaves, a new one arrives at its place in the order. Whatever changes, the post being read stays where it is.
 */
import { motion } from '@/lib/motion';
import { leave } from './interact/leave';

const w = window as Window & { opusToast?: (t: string, o?: { error?: boolean }) => void };
const EVERY = 30_000;
const current = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-live-for]:not([hidden])');
/** Changes the page and puts what was being read back under the eye. */
export function still(root: HTMLElement, change: () => void) {
  const see = [...root.querySelectorAll<HTMLElement>('[data-feed-list]:not([hidden]) > *')].find((c) => c.getBoundingClientRect().bottom > 80), y = see?.getBoundingClientRect().top;
  change();
  if (see?.isConnected && y !== undefined && y < 80) { const d = see.getBoundingClientRect().top - y; if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' }); }
}
/** A section that appears or goes while it can be seen opens or folds, so the page never jumps. */
function fold(el: HTMLElement, open: boolean) {
  const r = el.getBoundingClientRect(), d = { duration: 260, easing: 'cubic-bezier(.2,.75,.25,1)' };
  if (motion() !== 'fluid' || r.bottom < 0 || r.top > innerHeight) return Promise.resolve();
  const a = { height: '0px', opacity: 0, paddingBlock: '0px', overflow: 'clip' }, b = { height: r.height + 'px', opacity: 1, overflow: 'clip' };
  return el.animate(open ? [a, b] : [b, a], d).finished.then(() => undefined, () => undefined);
}
function put(root: HTMLElement, at: HTMLElement, html: string) {
  const old = at.querySelector<HTMLElement>('[data-live-row]:not([data-going])');
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const row = tpl.content.firstElementChild as HTMLElement | null;
  at.toggleAttribute('data-none', !row);
  if (!row) { if (old) { old.dataset.going = ''; void fold(old, false).then(() => still(root, () => old.remove())); } return; }
  if (!old) { still(root, () => at.prepend(row)); void fold(row, true); return; }
  const ul = old.querySelector('ul')!, have = new Map([...ul.querySelectorAll<HTMLElement>('[data-live]:not([data-going])')].map((c) => [c.dataset.live, c])), want = [...row.querySelectorAll<HTMLElement>('[data-live]')];
  const ids = new Set(want.map((c) => c.dataset.live)), gone = [...have].filter(([id]) => !ids.has(id)).map(([, c]) => c);
  const settle = () => still(root, () => { old.dataset.n = row.dataset.n; const h = old.querySelector('.lvn__head'), n = row.querySelector('.lvn__head'); if (h && n && h.innerHTML !== n.innerHTML) h.replaceWith(n); });
  for (const c of gone) c.dataset.going = '';
  if (gone.length) void leave(gone).then(settle); else settle();
  want.forEach((c) => {
    const o = have.get(c.dataset.live);
    // Under a finger, focus or a request on its way, a card is left as it is until the next look.
    if (o) { if (o.innerHTML !== c.innerHTML && !o.contains(document.activeElement) && !o.querySelector('[data-busy]')) o.innerHTML = c.innerHTML; } else ul.append(c);
  });
}
export function initLiveRow() {
  const root = document.querySelector<HTMLElement>('[data-feed]');
  if (!root || !current(root) || root.dataset.roomsOn) return;
  root.dataset.roomsOn = '1';
  let busy = false, last = Date.now();
  const look = async () => {
    const list = current(root);
    if (busy || !list || document.hidden || !root.isConnected) return;
    busy = true; last = Date.now();
    const r = await fetch('/api/sessions/live' + (list.dataset.liveFor === 'following' ? '?near' : ''), { credentials: 'same-origin' }).catch(() => null);
    const html = r?.ok ? ((await r.json().catch(() => null)) as { html: string } | null)?.html : undefined;
    // Not being able to look is not the same as nobody being live: what is there stays.
    if (html !== undefined && list === current(root)) put(root, list, html);
    busy = false;
  };
  const soon = () => window.setTimeout(() => void look(), 800);
  window.setInterval(() => void look(), EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 10_000) void look(); });
  window.addEventListener('opus:session-changed', soon);
  window.addEventListener('opus:alert', (e) => { if (['session', 'invite'].includes((e as CustomEvent<{ type: string }>).detail?.type)) soon(); });
  root.addEventListener('opus:feed-shown', () => void look());
  root.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-live-ask]');
    if (!b || b.hasAttribute('data-busy')) return;
    const href = '/sessions/' + encodeURIComponent(b.dataset.liveAsk!);
    b.setAttribute('data-busy', '');
    const r = await fetch('/api' + href, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'join' }) }).catch(() => null);
    const x = (await r?.json().catch(() => null)) as { error?: string; field?: string } | null;
    b.removeAttribute('data-busy');
    if (r?.ok) {
      const a = document.createElement('a'); a.className = 'btn-app btn-app--sm btn-app--soft lvn__go'; a.href = href; a.dataset.quiet = ''; a.textContent = 'Asked to join';
      const had = document.activeElement === b; b.replaceWith(a); if (had) a.focus();
      window.dispatchEvent(new Event('opus:session-changed'));
    } else if (x?.field === 'discord') location.href = '/sessions/connect?next=' + encodeURIComponent(href);
    else { w.opusToast?.(x?.error ?? 'Your request didn’t go through. Try again.', { error: true }); b.blur(); void look(); }
  });
}
