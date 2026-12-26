/**
 * A post opened from a profile's grid (/p/<id>?from=<handle>) is a place in that person's posts, not a page of its own:
 * the one that was pressed stands at the top, the earlier ones follow, and the newer ones are put in above it without
 * anything on screen moving. The earlier ones are the ordinary feed's (src/scripts/feed.ts).
 */
export function initRun(): void {
  const list = document.querySelector<HTMLElement>('[data-run]'); if (!list || !list.dataset.newer) return;
  const root = list.closest<HTMLElement>('[data-feed]')!;
  let busy = false, tries = 0, touch = false, moved = 0;
  const calm = () => !touch && performance.now() - moved > 160;
  const still = async () => { while (!calm()) await new Promise((r) => setTimeout(r, 60)); };
  addEventListener('scroll', () => { moved = performance.now(); near(); }, { passive: true });
  addEventListener('touchstart', () => { touch = true; }, { passive: true });
  for (const k of ['touchend', 'touchcancel'] as const) addEventListener(k, () => { touch = false; moved = performance.now(); }, { passive: true });

  const pull = async () => {
    if (busy || !list.dataset.newer) return; busy = true;
    try {
      const r = await fetch(list.dataset.src + '&newer=' + encodeURIComponent(list.dataset.newer), { credentials: 'same-origin' }); if (!r.ok) throw new Error();
      const j = (await r.json()) as { html: string; next: string | null }, t = document.createElement('template'); t.innerHTML = j.html;
      const has = new Set([...list.querySelectorAll<HTMLElement>('[data-post]')].map((p) => p.dataset.post));
      t.content.querySelectorAll<HTMLElement>('[data-post]').forEach((p) => { if (has.has(p.dataset.post)) p.remove(); });
      // Put in while nothing moves: a page that is scrolled under a moving finger stops dead on an iPhone.
      await still(); if (!list.isConnected) return;
      const keep = [...list.children].find((c) => c.getBoundingClientRect().bottom > 80) ?? list.firstElementChild, was = keep?.getBoundingClientRect().top ?? 0;
      list.prepend(t.content);
      const by = keep ? keep.getBoundingClientRect().top - was : 0, room = document.documentElement.scrollHeight - innerHeight - scrollY;
      // The last post of all has nothing under it: the page is given the height that keeps it where it is.
      if (by > room) root.style.paddingBottom = parseFloat(getComputedStyle(root).paddingBottom) + by - room + 'px';
      scrollTo({ top: scrollY + by, behavior: 'instant' });
      if (j.next) list.dataset.newer = j.next; else delete list.dataset.newer;
      tries = 0; busy = false; near();
    } catch { busy = false; if (++tries < 3) setTimeout(near, 1500 * tries); }
  };
  const near = () => { if (list.isConnected && !busy && list.dataset.newer && list.getBoundingClientRect().top > -1400) void pull(); };
  // The page finishes arriving first: it is scrolled to its top, and the picture lands where it was pressed from.
  setTimeout(near, 380);
}
