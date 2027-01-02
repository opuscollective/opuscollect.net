/**
 * Recently opened, for Home's "Jump back in". Kept in this browser only (localStorage), under the member's own id, so
 * Opus's servers hold no record of what a member opens and a second account on the same device starts clean.
 * A page that is worth coming back to (a profile, a studio, a Demo, a session) carries
 * `<script type="application/json" id="opus-recent">{ uid, kind, href, title, sub, img }</script>`, drawn only for a
 * signed-in member; `noteRecent()` (called from src/scripts/ui.ts on every page) files it. Images are Opus's own paths.
 */
import { dropFile } from './hand-off';

export interface Recent { kind: 'profile' | 'studio' | 'demo' | 'session'; href: string; title: string; sub: string; img: string | null; id?: string; handle?: string; at: number }
const MAX = 12;
/** A place not opened for 30 days leaves the row by itself. */
const KEEP_MS = 30 * 86_400_000;
const KINDS = new Set(['profile', 'studio', 'demo', 'session']);
const key = (uid: string) => 'opus.recent.v1.' + uid;
// An address on Opus itself: one leading slash, no backslash (browsers read "/\\host" as another site), no control characters.
const local = (s: unknown): s is string => typeof s === 'string' && /^\/[^/\\]/.test(s) && !/[\\\u0000-\u001f]/.test(s);

export function readRecent(uid: string): Recent[] {
  try {
    const v = JSON.parse(localStorage.getItem(key(uid)) || '[]');
    const t = Date.now();
    return Array.isArray(v) ? v.filter((r) => r && KINDS.has(r.kind) && local(r.href) && typeof r.title === 'string' && (r.img === null || local(r.img)) && typeof r.at === 'number' && t - r.at < KEEP_MS).slice(0, MAX) : [];
  } catch { return []; }
}
export function forgetRecent(uid: string, href: string) {
  try { localStorage.setItem(key(uid), JSON.stringify(readRecent(uid).filter((r) => r.href !== href))); } catch { /* private mode */ }
}
/** Message drafts from before they were kept per account (2026-12-25) belong to nobody in particular. */
export function dropOldDrafts() {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && /^opus\.msg\.draft\.(global$|grp\.|c:)/.test(k)) localStorage.removeItem(k); } } catch { /* private mode */ }
}
/** Signing out clears every member's row on this device, and what the heartbeat kept about their presence. */
export function clearRecent() {
  try { for (let i = localStorage.length - 1; i >= 0; i--) { const k = localStorage.key(i); if (k && (k.startsWith('opus.recent.v1.') || k.startsWith('opus.presence.') || k.startsWith('opus.alerts.') || k.startsWith('opus.msg.draft.') || k.startsWith('opus.draft.') || k.startsWith('opus.last.') || k.startsWith('opus.cont.') || k.startsWith('opus.qa.') || k.startsWith('opus.world.open') || k.startsWith('opus.world.towns.') || k.startsWith('opus.world.from.'))) localStorage.removeItem(k); } sessionStorage.removeItem('opus.world.back.v1'); } catch { /* private mode */ }
  try { for (let i = sessionStorage.length - 1; i >= 0; i--) { const k = sessionStorage.key(i); if (k?.startsWith('opus.start.')) sessionStorage.removeItem(k); } } catch { /* private mode */ }
  void dropFile(); // and audio on its way to the upload page
}
export function noteRecent() {
  const el = document.getElementById('opus-recent');
  if (!el) return;
  try {
    const d = JSON.parse(el.textContent || '{}');
    if (typeof d.uid !== 'string' || !d.uid || !KINDS.has(d.kind) || !local(d.href) || typeof d.title !== 'string') return;
    const row: Recent = { kind: d.kind, href: d.href, title: d.title.slice(0, 80), sub: String(d.sub ?? '').slice(0, 60), img: local(d.img) ? d.img : null, id: typeof d.id === 'string' ? d.id : undefined, handle: typeof d.handle === 'string' ? d.handle : undefined, at: Date.now() };
    const list = [row, ...readRecent(d.uid).filter((r) => r.href !== row.href)].slice(0, MAX);
    localStorage.setItem(key(d.uid), JSON.stringify(list));
  } catch { /* nothing to file */ }
}
