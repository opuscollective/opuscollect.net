/**
 * Signed in: the form lets go, the planet comes closer, and the next page is already being asked for while it does. The
 * movement never waits for itself: it fills the time the next page takes to answer, and carries over into it as one
 * picture (BaseLayout reads the mark before its first paint; `is-entering` in styles/global.css draws the rest).
 * Called only once the server has said yes. Motion reduced or off, or outside the place (the popup): nothing happens.
 */
export const ENTER_KEY = 'opus.arrive';
export function enter(from: Element) {
  const place = from.closest<HTMLElement>('.au--world');
  if (!place) return;
  place.classList.add('is-leaving'); // always: the form is never carried over the page that follows
  addEventListener('pageshow', (e) => { if (e.persisted) place.classList.remove('is-leaving'); }, { once: true });
  if (document.documentElement.dataset.motion !== 'fluid') return;
  try { sessionStorage.setItem(ENTER_KEY, String(Date.now())); } catch { return; }
  // Phones don't take a picture of every page change (BaseLayout); this one is worth it, so both pages opt in for it.
  const s = document.createElement('style'); s.textContent = '@view-transition { navigation: auto; }'; document.head.append(s);
  addEventListener('pageshow', (e) => { if (e.persisted) s.remove(); }, { once: true });
}
