/**
 * Where a sound was left, so Home can offer to go on from there. Kept on this device only, under the member's own id, for
 * two weeks; cleared at sign-out (recent.ts clears `opus.last.`). Nobody else, and no server, is told what was played.
 */
export interface Last { src: string; title: string; by: string; cover: string; href: string; ms: number; /** Seconds in, and the whole. */ t: number; d: number; at: number }
type Track = Pick<Last, 'src' | 'title' | 'by' | 'cover' | 'href' | 'ms'>;
const KEEP = 14 * 86_400_000, EARLY = 5, END = 5;
const name = (uid: string) => 'opus.last.v1.' + uid;
const uidHere = () => document.querySelector<HTMLElement>('[data-uid]')?.dataset.uid ?? '';
export function lastPlayed(uid: string): Last | null {
  try { const v = JSON.parse(localStorage.getItem(name(uid)) || 'null') as Last | null; return v && typeof v.src === 'string' && v.src.startsWith('/') && Date.now() - v.at < KEEP ? v : null; } catch { return null; }
}
export function forgetLast(uid: string) { try { localStorage.removeItem(name(uid)); } catch { /* private window */ } }
/** The shell's player says where it is: every five seconds, and when it stops. A sound heard to its end is not unfinished. */
export function keepPlace(el: HTMLAudioElement, track: () => Track | null) {
  let last = 0;
  const save = () => {
    const c = track(), uid = uidHere(), t = el.currentTime, d = Number.isFinite(el.duration) && el.duration > 0 ? el.duration : (c?.ms ?? 0) / 1000;
    if (!c || !uid || !c.src.startsWith('/') || t < EARLY || !d) return;
    last = Date.now();
    if (t > d - END) { forgetLast(uid); return; }
    try { localStorage.setItem(name(uid), JSON.stringify({ src: c.src, title: c.title, by: c.by, cover: c.cover.length > 4000 ? '' : c.cover, href: c.href, ms: c.ms, t: Math.round(t), d: Math.round(d), at: Date.now() } satisfies Last)); } catch { /* private window */ }
  };
  el.addEventListener('timeupdate', () => { if (Date.now() - last > 5000) save(); });
  el.addEventListener('pause', save);
  addEventListener('pagehide', save);
}
