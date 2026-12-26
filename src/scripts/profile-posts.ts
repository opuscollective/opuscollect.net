/**
 * The two ways to read a member's posts on their profile: the grid (always how it opens), and the same posts whole,
 * newest first. The second is the ordinary feed (src/scripts/feed.ts) pointed at one person; it is read the first time
 * it is asked for, and both start at the same height, so changing between them moves nothing else.
 */
interface Feed extends HTMLElement { syncFeed?: () => void }

export function initPostsView(): void {
  const op = document.querySelector<HTMLElement>('.op[data-who]'), box = op?.querySelector<Feed>('[data-pfeed]'); if (!op || !box) return;
  const list = box.querySelector<HTMLElement>('[data-feed-list]')!, say = box.querySelector<HTMLElement>('[data-pfeed-say]')!;
  let run = 0;
  const read = async () => {
    const at = ++run;
    say.innerHTML = '<i class="skel"></i><i class="skel"></i>'; say.hidden = false;
    try {
      const r = await fetch(list.dataset.src!, { credentials: 'same-origin' }); if (!r.ok) throw new Error();
      const j = (await r.json()) as { html: string; next: string | null };
      if (at !== run || !box.isConnected) return;
      list.innerHTML = j.html; list.dataset.read = '';
      if (j.next) list.dataset.next = j.next; else delete list.dataset.next;
      say.hidden = true; box.syncFeed?.();
    } catch {
      if (at !== run) return;
      say.innerHTML = '<p>Posts didn’t load. <button type="button" class="btn-app btn-app--soft btn-app--sm">Try again</button></p>';
      say.querySelector('button')!.addEventListener('click', () => void read());
    }
  };
  op.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button[data-pv]'); if (!b) return;
    const v = b.dataset.pv!; postsView(op, v);
    if (v === 'feed' && list.dataset.read === undefined) void read();
  });
  addEventListener('opus:posted', () => { if (!box.isConnected) return; if (op.dataset.pv === 'feed') void read(); else delete list.dataset.read; });
}

/** Draws one of the two; also how Back puts a profile as it was (interact/profile-place.ts). */
export function postsView(op: HTMLElement, v: string): void {
  const feed = v === 'feed', box = op.querySelector<HTMLElement>('[data-pfeed]'), grid = op.querySelector<HTMLElement>('[data-grid]'); if (!box || !grid) return;
  if (feed) op.dataset.pv = 'feed'; else delete op.dataset.pv;
  // The list itself says whether it is in use, because the feed looks for the one that is showing.
  box.hidden = box.querySelector<HTMLElement>('[data-feed-list]')!.hidden = !feed; grid.hidden = feed;
  // One button that leads to the other of the two, and says which.
  const b = op.querySelector<HTMLElement>('button[data-pv]');
  if (b) { b.dataset.pv = feed ? 'grid' : 'feed'; b.title = feed ? 'Grid' : 'Full posts'; b.setAttribute('aria-label', feed ? 'Show the grid' : 'Show full posts'); }
  const arr = op.querySelector<HTMLButtonElement>('[data-pan="posts"] [data-arrange]');
  if (arr) { if (feed && arr.getAttribute('aria-pressed') === 'true') arr.click(); arr.hidden = feed; }
}
