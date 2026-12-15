/**
 * Recently opened, for Home's "Jump back in". Kept in this browser only (localStorage), under the member's own id, so
 * Opus's servers hold no record of what a member opens and a second account on the same device starts clean.
 * A page that is worth coming back to (a profile, a studio, a Demo, a session) carries
 * `<script type="application/json" id="opus-recent">{ uid, kind, href, title, sub, img }</script>`, drawn only for a
 * signed-in member; `noteRecent()` (called from src/scripts/ui.ts on every page) files it. Images are Opus's own paths.
 */
export interface Recent { kind: 'profile' | 'studio' | 'demo' | 'session'; href: string; title: string; sub: string; img: string | null; id?: string; handle?: string; at: number }
const MAX = 12;
const key = (uid: string) => 'opus.recent.v1.' + uid;
const local = (s: unknown): s is string => typeof s === 'string' && s.startsWith('/') && !s.startsWith('//');

export function readRecent(uid: string): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) || '[]');
    return Array.isArray(v) ? v.filter((r) => r && local(r.href) && typeof r.title === 'string' && (r.img === null || local(r.img))).slice(0, MAX) : [];
  } catch { return []; }
}
export function forgetRecent(uid: string, href: string) {
  try { localStorage.setItem(key(uid), JSON.stringify(readRecent(uid).filter((r) => r.href !== href))); } catch { /* private mode */ }
}
export function noteRecent() {
  const el = document.getElementById('opus-recent');
  if (!el) return;
  try {
    const d = JSON.parse(el.textContent || '{}');
    if (typeof d.uid !== 'string' || !d.uid || !local(d.href) || typeof d.title !== 'string') return;
    const row: Recent = { kind: d.kind, href: d.href, title: d.title.slice(0, 80), sub: String(d.sub ?? '').slice(0, 60), img: local(d.img) ? d.img : null, id: typeof d.id === 'string' ? d.id : undefined, handle: typeof d.handle === 'string' ? d.handle : undefined, at: Date.now() };
    const list = [row, ...readRecent(d.uid).filter((r) => r.href !== row.href)].slice(0, MAX);
    localStorage.setItem(key(d.uid), JSON.stringify(list));
  } catch { /* nothing to file */ }
}
