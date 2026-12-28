/**
 * Answers a notification where it stands: Accept, Decline, Follow back, Join (the actions are chosen in src/lib/notice.ts
 * from what is true now, and every one goes through the feature's own route, which checks it again).
 * One press is one request. A row that turned out to be old (answered in another tab, withdrawn, ended) says so and the
 * list is read again, so nobody presses a button that no longer means anything.
 */
import { connected } from '@/scripts/motion/moments';

type W = Window & { opusToast?: (m: string, o?: { error?: boolean }) => void };
interface Where { /** Opens another place (the panel closes first). */ leave: (href: string) => void; /** Reads the list again. */ reload: () => void }
interface Answer { error?: string; field?: string }

const send = async (url: string, body: object) => {
  const r = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  return { ok: !!r?.ok, status: r?.status ?? 0, d: ((await r?.json().catch(() => null)) ?? {}) as Answer };
};
const settle = (acts: HTMLElement, word: string) => { const s = document.createElement('span'); s.className = 'nts__done'; s.setAttribute('role', 'status'); s.textContent = word; acts.replaceWith(s); };

export async function answerNotice(b: HTMLButtonElement, at: Where) {
  const row = b.closest<HTMLElement>('li'), acts = b.closest<HTMLElement>('[data-nt-acts]'), what = b.dataset.ntDo, on = encodeURIComponent(b.dataset.on ?? '');
  if (!row || !acts || acts.dataset.busy !== undefined) return;
  acts.dataset.busy = ''; b.dataset.busy = '';
  const buttons = [...acts.querySelectorAll<HTMLButtonElement>('button')];
  buttons.forEach((x) => { x.disabled = true; });
  // The row's own link takes the focus, for whoever was on the button by keyboard when it goes.
  const held = acts.contains(document.activeElement);
  const r = what === 'follow' ? await send('/api/follow', { handle: b.dataset.on, on: true })
    : what === 'join' ? await send('/api/sessions/' + on, { action: 'accept-invite' })
      : await send('/api/connections/' + on, { action: what });
  if (r.ok) {
    row.classList.remove('is-new');
    if (what === 'accept') connected(row, acts, row.querySelector('b')?.textContent?.trim() || 'them');
    else settle(acts, what === 'decline' ? 'Declined' : what === 'follow' ? 'Following' : 'You’re in');
    if (held) row.querySelector<HTMLElement>('a')?.focus({ preventScroll: true });
    if (what === 'follow') await send('/api/notifications', { action: 'read', id: b.dataset.id });
    window.dispatchEvent(new Event('opus:me-refresh'));
    // A Session that is already running opens straight into its call; one still ahead is simply agreed.
    if (what === 'join') { window.dispatchEvent(new Event('opus:session-changed')); if (b.textContent === 'Join now') at.leave('/sessions/' + on + '?call=1'); }
    return;
  }
  // Sessions held in the Opus Discord need it connected first; that page comes back to the Session.
  if (what === 'join' && r.d.field === 'discord') { at.leave('/sessions/connect?next=' + encodeURIComponent('/sessions/' + on)); return; }
  // A full Session still has its invitation, so Join stays; the rest of these mean the thing is over.
  const old = r.status === 404 || (what !== 'join' && (r.status === 400 || r.status === 409)) || (what === 'join' && /closed/.test(r.d.error ?? ''));
  delete acts.dataset.busy; delete b.dataset.busy; buttons.forEach((x) => { x.disabled = false; });
  if (held) b.focus({ preventScroll: true });
  (window as W).opusToast?.(r.d.error || (r.status ? 'That didn’t work. Try again.' : 'Couldn’t reach Opus. Try again.'), { error: true });
  if (old) { if (row.closest('[data-notes-sheet]')) at.reload(); else settle(acts, 'No longer waiting'); window.dispatchEvent(new Event('opus:me-refresh')); }
}
