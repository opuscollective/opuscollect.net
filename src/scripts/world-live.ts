/**
 * Live Sessions in World, as people (Bogo 2027-01-01: "a more human, actionable experience"). One swipe row under the
 * search: who is hosting, what they are making, who they are looking for, and the one thing this member can do about it.
 * The city being looked at comes first. Real Sessions only, from the same two answers the Sessions panel reads; with
 * nothing live, nothing is drawn. Joining is asked from here, and the host still decides.
 */
import { setFace } from '@/lib/face';
import type { HapRow } from '@/server/happening';
import { faceStack } from '@/scripts/hap-card';

const SHOWN = 12;
type Row = HapRow & { example?: boolean };
const el = (tag: string, cls: string, text = '') => { const e = document.createElement(tag); e.className = cls; if (text) e.textContent = text; return e; };
const toast = (t: string, error = false) => (window as unknown as { opusToast?: (t: string, o?: { error: boolean }) => void }).opusToast?.(t, error ? { error: true } : undefined);

/** What this member can do, in words. Null in `ask` = the card simply opens. */
export function liveAction(r: Pick<Row, 'role' | 'src' | 'locked' | 'priv' | 'taken' | 'spots'>): { label: string; ask?: true } {
  if (r.src === 'discord') return { label: 'Open in Discord' };
  if (r.role === 'host' || r.role === 'going') return { label: 'Return to Session' };
  if (r.role === 'invited') return { label: 'Answer invite' };
  if (r.role === 'asked') return { label: 'Asked to join' };
  if (r.locked || r.priv || (r.spots && (r.taken ?? 0) >= r.spots)) return { label: 'View Session' };
  return { label: 'Request to join', ask: true };
}

export function mountLiveStrip(before: Element | null, seeAll: () => void) {
  const box = el('section', 'wls') as HTMLElement; box.hidden = true; box.setAttribute('aria-labelledby', 'wls-h');
  const head = el('div', 'wls__h'), h = el('h3', '', 'Live Sessions'), all = el('button', 'see-all', 'See all') as HTMLButtonElement;
  h.id = 'wls-h'; h.prepend(el('i', 'live-dot')); all.type = 'button'; all.addEventListener('click', seeAll);
  head.append(h, all);
  const list = el('ul', 'wls__l'); list.setAttribute('role', 'list');
  box.append(head, list);
  before?.before(box);

  let rows: Row[] = [], city = '', drawn = '', turn = 0;
  const signedIn = () => document.documentElement.classList.contains('is-signed-in');

  async function ask(r: Row, b: HTMLButtonElement) {
    if (r.example) { toast('This one is an example.'); return; }
    if (!signedIn()) { location.href = '/sign-in?next=' + encodeURIComponent(r.href); return; }
    b.setAttribute('data-busy', '');
    try {
      const res = await fetch('/api/sessions/' + r.key.replace('osession:', ''), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'join' }) });
      const d = (await res.json().catch(() => ({}))) as { error?: string; field?: string };
      if (d.field === 'discord') { location.href = '/sessions/connect?next=' + encodeURIComponent(r.href); return; }
      if (!res.ok) throw new Error(d.error || 'That didn’t go through. Try again.');
      r.role = 'asked'; draw(true);
      list.querySelector<HTMLElement>(`[data-key="${CSS.escape(r.key)}"] .wls__go`)?.focus({ preventScroll: true });
      window.dispatchEvent(new Event('opus:session-changed'));
    } catch (e) { toast((e as Error).message, true); b.removeAttribute('data-busy'); }
  }

  function card(r: Row) {
    const li = el('li', 'wls__c'); li.dataset.key = r.key;
    const a = el('a', 'wls__a') as HTMLAnchorElement; a.href = r.href;
    if (r.example) a.addEventListener('click', (e) => { e.preventDefault(); toast('This one is an example.'); });
    const pic = el('span', 'wls__pic' + (r.image ? '' : r.src ? ' is-dc' : ' st-blank'));
    if (r.image) pic.style.backgroundImage = `url("${r.image.replace(/"/g, '%22')}")`; else if (r.src) pic.append(el('i', 'dc-mark'));
    if (!r.src && r.host) setFace(pic, r.host, r.image);
    const body = el('span', 'wls__b');
    body.append(el('b', '', r.title), el('small', '', [r.host, r.city].filter(Boolean).join(' · ') || r.sub));
    if (r.need) body.append(el('small', '', 'Looking for ' + r.need));
    a.append(pic, body);
    const foot = el('div', 'wls__f'), inn = el('span', 'wls__in');
    if (r.faces?.length) inn.append(faceStack(r.faces));
    const n = r.src ? (r.voice ? `${r.voice} in voice` : '') : r.spots ? `${r.taken ?? 0} of ${r.spots}` : '';
    if (n) inn.append(el('span', '', n));
    const act = liveAction(r);
    const go = el(act.ask ? 'button' : 'a', 'btn-app btn-app--sm btn-app--soft wls__go', act.label);
    if (go instanceof HTMLButtonElement) { go.type = 'button'; go.addEventListener('click', () => void ask(r, go)); } else (go as HTMLAnchorElement).href = r.href;
    go.setAttribute('aria-label', `${act.label}: ${r.title}`);
    if (r.src) for (const x of [a, go as HTMLAnchorElement]) { x.target = '_blank'; x.rel = 'noopener'; }
    foot.append(inn, go); li.append(a, foot);
    return li;
  }

  function draw(force = false) {
    const rank = (r: Row) => (r.role === 'invited' ? 0 : r.role === 'host' || r.role === 'going' ? 1 : city && r.city === city ? 2 : 3);
    const show = rows.map((r, i) => ({ r, i })).sort((a, b) => rank(a.r) - rank(b.r) || a.i - b.i).slice(0, SHOWN).map((x) => x.r);
    box.hidden = !show.length;
    const key = JSON.stringify(show);
    if (key === drawn && !force) return; // nothing changed: the row keeps its place under the finger
    const order = show.map((r) => r.key).join(), same = order === list.dataset.order, left = list.scrollLeft;
    drawn = key; list.dataset.order = order;
    list.classList.toggle('is-one', show.length === 1);
    list.replaceChildren(...show.map(card));
    list.scrollLeft = same ? left : 0;
  }

  window.addEventListener('opus:world-scope', (e) => { const next = (e as CustomEvent<string>).detail; if (next !== city) { city = next; draw(); } });

  return {
    /** Called with how many are live: nothing more is asked for while that is none. */
    async refresh(total: number) {
      const sample = new URLSearchParams(location.search).get('people') ?? '', mine = ++turn;
      if (!total && !sample) { rows = []; draw(); return; }
      const get = async (q: string) => { const r = await fetch('/api/live?' + q, { credentials: 'same-origin' }); if (!r.ok) throw new Error(String(r.status)); return ((await r.json()) as { rows: Row[] }).rows; };
      try {
        const [open, own] = await Promise.all([get('sessions=1' + (sample ? '&people=' + encodeURIComponent(sample) : '')), signedIn() ? get('mine=1') : Promise.resolve([] as Row[])]);
        if (mine !== turn) return;
        const ids = new Set(own.map((r) => r.key));
        rows = [...own, ...open.filter((r) => !ids.has(r.key))].filter((r) => r.live && !r.ended);
        draw();
      } catch { /* keep what we had */ }
    },
  };
}
