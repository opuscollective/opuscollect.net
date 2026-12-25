/**
 * Words a member has written and not sent yet. Kept on this device under their own account id, so two people sharing a
 * browser never see each other's; cleared when it is sent, when they sign out (recent.ts clears `opus.draft.`), or after
 * thirty days. Text only: never a password, a code, a file, or anything typed on a sign-in page.
 */
const KEEP = 30 * 86_400_000;
const name = (uid: string, what: string) => 'opus.draft.v1.' + uid + '.' + what;
export const draft = {
  get(uid: string | undefined, what: string): string {
    if (!uid) return '';
    try { const v = JSON.parse(localStorage.getItem(name(uid, what)) || 'null') as { t: string; at: number } | null; return v && Date.now() - v.at < KEEP ? String(v.t) : ''; } catch { return ''; }
  },
  set(uid: string | undefined, what: string, text: string): void {
    if (!uid) return;
    try { if (text.trim()) localStorage.setItem(name(uid, what), JSON.stringify({ t: text.slice(0, 5000), at: Date.now() })); else localStorage.removeItem(name(uid, what)); } catch { /* private window */ }
  },
};
/** Keeps a form's written fields (`names`) as a draft and puts them back when it opens again. Returns `clear`, for when it is sent. */
export function keepForm(form: HTMLFormElement, uid: string | undefined, what: string, names: string[]): () => void {
  const f = (n: string) => form.querySelector<HTMLInputElement | HTMLTextAreaElement>(`[name="${n}"]`);
  let sent = false, t = 0;
  const back: (HTMLInputElement | HTMLTextAreaElement)[] = [];
  try {
    const had = JSON.parse(draft.get(uid, what) || '{}') as Record<string, string>;
    for (const n of names) { const el = f(n); if (el && typeof had[n] === 'string' && el.value === el.defaultValue && el.type !== 'password') { el.value = had[n]!; back.push(el); el.dispatchEvent(new Event('input', { bubbles: true })); } }
  } catch { /* an older shape */ }
  // Words that come back are always announced, and nothing restored stays folded away where it could be sent unseen.
  if (back.length) {
    const p = document.createElement('p'), b = document.createElement('button');
    p.className = 'fnew__kept'; p.setAttribute('role', 'status'); b.type = 'button'; b.textContent = 'Discard'; p.append('Your draft from earlier. ', b); form.prepend(p);
    for (const el of back) { const d = el.closest('details'); if (d) d.open = true; }
    b.addEventListener('click', () => { for (const el of back) { el.value = el.defaultValue; el.dispatchEvent(new Event('input', { bubbles: true })); } clearTimeout(t); draft.set(uid, what, ''); p.remove(); back[0]!.focus(); });
  }
  form.addEventListener('input', () => { clearTimeout(t); t = window.setTimeout(() => { if (sent) return; const v: Record<string, string> = {}; for (const n of names) { const el = f(n); if (el && el.value !== el.defaultValue && el.type !== 'password') v[n] = el.value; } draft.set(uid, what, Object.keys(v).length ? JSON.stringify(v) : ''); }, 300); });
  return () => { sent = true; clearTimeout(t); draft.set(uid, what, ''); };
}
