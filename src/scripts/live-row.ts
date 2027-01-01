/**
 * The Live Sessions row in the feed (src/lib/live-row.ts), kept true while the page is being looked at: counts change in
 * place, a Session that ended leaves, a new one arrives at its place in the order. Whatever changes, the post being read
 * stays exactly where it is, and a row never pushes in above or inside what is on screen.
 */
import { AFTER } from '@/lib/live-row';
import { leave } from './interact/leave';

const w = window as Window & { opusToast?: (t: string, o?: { error?: boolean }) => void };
const EVERY = 30_000;
const current = (root: HTMLElement) => root.querySelector<HTMLElement>('[data-feed-list][data-own]:not([hidden])');
/** Changes the page and puts what was being read back under the eye. */
function still(list: HTMLElement, change: () => void) {
  const see = [...list.children].find((c) => !c.matches('[data-live-row]') && c.getBoundingClientRect().bottom > 80) as HTMLElement | undefined, y = see?.getBoundingClientRect().top;
  change();
  if (see?.isConnected && y !== undefined && y < 80) { const d = see.getBoundingClientRect().top - y; if (Math.abs(d) > 1) window.scrollBy({ top: d, behavior: 'instant' }); }
}
function put(list: HTMLElement, html: string, fresh: boolean) {
  const old = list.querySelector<HTMLElement>('[data-live-row]');
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const row = tpl.content.firstElementChild as HTMLElement | null;
  if (!row) { if (old) still(list, () => old.remove()); return; }
  if (!old) {
    const posts = [...list.children].filter((c) => c.matches('[data-post]')), before = posts[AFTER] ?? null, last = posts.at(-1);
    // Already past that place, or looking at it: it can wait for the next visit. In a short feed it goes at the end, where
    // it pushes nothing that is being read, so somebody going live is seen at once.
    if (!fresh && before && before.getBoundingClientRect().top < innerHeight) return;
    if (before) before.before(row); else if (last) last.after(row); else list.prepend(row);
    return;
  }
  const ul = old.querySelector('ul')!, have = new Map([...ul.querySelectorAll<HTMLElement>('[data-live]:not([data-going])')].map((c) => [c.dataset.live, c])), want = [...row.querySelectorAll<HTMLElement>('[data-live]')];
  const ids = new Set(want.map((c) => c.dataset.live));
  for (const [id, c] of have) if (!ids.has(id)) { c.dataset.going = ''; void leave([c]); }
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
  const look = async (fresh = false) => {
    const list = current(root);
    if (busy || !list || document.hidden || !root.isConnected) return;
    busy = true; last = Date.now();
    const r = await fetch('/api/sessions/live' + (list.dataset.tab === 'following' ? '?near' : ''), { credentials: 'same-origin' }).catch(() => null);
    const html = r?.ok ? ((await r.json().catch(() => null)) as { html: string } | null)?.html : undefined;
    // Not being able to look is not the same as nobody being live: what is there stays.
    if (html !== undefined && list === current(root)) put(list, html, fresh);
    busy = false;
  };
  const soon = () => window.setTimeout(() => void look(), 800);
  window.setInterval(() => void look(), EVERY);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 10_000) void look(); });
  window.addEventListener('opus:session-changed', soon);
  window.addEventListener('opus:alert', (e) => { if (['session', 'invite'].includes((e as CustomEvent<{ type: string }>).detail?.type)) soon(); });
  root.addEventListener('opus:feed-shown', () => void look(true));
  root.addEventListener('click', async (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-live-ask]');
    if (!b || b.hasAttribute('data-busy')) return;
    const href = '/sessions/' + encodeURIComponent(b.dataset.liveAsk!);
    b.setAttribute('data-busy', '');
    const r = await fetch('/api' + href, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'join' }) }).catch(() => null);
    const x = (await r?.json().catch(() => null)) as { error?: string; field?: string } | null;
    b.removeAttribute('data-busy');
    if (r?.ok) {
      const a = document.createElement('a'); a.className = 'btn-app btn-app--sm btn-app--soft lvr__go'; a.href = href; a.dataset.quiet = ''; a.textContent = 'Asked to join';
      const had = document.activeElement === b; b.replaceWith(a); if (had) a.focus();
      window.dispatchEvent(new Event('opus:session-changed'));
    } else if (x?.field === 'discord') location.href = '/sessions/connect?next=' + encodeURIComponent(href);
    else { w.opusToast?.(x?.error ?? 'Your request didn’t go through. Try again.', { error: true }); b.blur(); void look(); }
  });
}
