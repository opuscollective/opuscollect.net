/**
 * The people behind the numbers on a profile, in one sheet. On somebody else's profile: the list, and who you both
 * know. On your own, Connections is where they are managed: the list, requests received and sent, search, and every
 * action, whether or not the number is shown to others (Bogo 2026-12-24: connections are managed from the profile).
 * `/<handle>#connections` and `#requests` open it. The rules are the server's: /api/connections and /api/profile/people.
 */
import { esc } from '@/lib/html';
import { personHtml } from '@/lib/person';
import { confirmSheet } from '@/scripts/confirm-sheet';

interface Listed { handle: string; name: string; photo: string | null; verified: boolean; line: string; mutual: boolean; me: boolean }
interface Conn { id: string; message: string; other: { handle: string | null; name: string; specialty: string | null; place: string; photoKey: string | null; verified: boolean } }
interface Mine { incoming: Conn[]; outgoing: Conn[]; connected: Conn[] }
type View = 'connections' | 'followers' | 'following' | 'mutuals' | 'requests' | 'sent';

const LABEL: Record<View, string> = { connections: 'All', followers: 'Followers', following: 'Following', mutuals: 'Mutual', requests: 'Requests', sent: 'Sent' };
const NONE: Record<View, string> = { connections: 'No connections yet.', followers: 'No followers yet.', following: 'Not following anyone yet.', mutuals: 'Nobody in common yet.', requests: 'No requests waiting.', sent: 'No requests sent.' };
const PAGE = 60, ROOM = 8;
const CHAT = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 4a8 8 0 1 1-3.7 15.1L4 20l1-4.1A8 8 0 0 1 12 4Z"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>';

export function initProfilePeople(): void {
  const op = document.querySelector<HTMLElement>('.op'), dlg = document.querySelector<HTMLDialogElement>('[data-people-dlg]');
  if (!op || !dlg) return;
  const $ = <T extends HTMLElement>(s: string) => dlg.querySelector<T>(s)!;
  const title = $('[data-ppl-t]'), tabs = $('[data-ppl-tabs]'), find = $<HTMLInputElement>('[data-ppl-q]'), list = $('[data-ppl-l]'), say = $('[data-ppl-s]'), next = $<HTMLButtonElement>('[data-ppl-m]'), all = $('[data-ppl-all]');
  let of = '', view: View = 'connections', views: View[] = [], own = false, cursor: string | null = null, run = 0, shown = PAGE, mine: Mine | null = null, wait = 0;

  const rowsOf = (v: View): Conn[] => (mine ? (v === 'requests' ? mine.incoming : v === 'sent' ? mine.outgoing : mine.connected) : []);
  const words = () => find.value.trim();
  const none = () => { say.innerHTML = '<div class="state state--plain"><p>' + (words() ? 'Nobody matches.' : NONE[view]) + '</p></div>'; };
  const waiting = () => { list.innerHTML = '<li class="ppl__sk"><i class="skel"></i><i class="skel"></i></li>'.repeat(5); say.innerHTML = ''; next.hidden = true; };
  const failed = (text: string, again: () => void) => {
    const s = document.createElement('div'); s.className = 'state state--plain';
    const p = document.createElement('p'); p.textContent = text;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-app btn-app--sm'; b.textContent = 'Try again'; b.onclick = () => { say.innerHTML = ''; again(); };
    s.append(p, b); say.replaceChildren(s);
  };

  // ----- your own: read once, drawn and searched here -----
  const btn = (act: string, text: string, quiet = false) => `<button type="button" class="btn-app btn-app--sm${quiet ? ' btn-app--ghost' : ''}" data-ppl-act="${act}">${text}</button>`;
  const draw = () => {
    const w = words().toLowerCase();
    const rows = rowsOf(view).filter((c) => !w || `${c.other.name} ${c.other.handle ?? ''} ${c.other.specialty ?? ''} ${c.other.place}`.toLowerCase().includes(w));
    say.innerHTML = '';
    list.innerHTML = rows.slice(0, shown).map((c) => {
      const o = c.other;
      const acts = view === 'requests' ? btn('accept', 'Accept') + btn('decline', 'Decline', true) : view === 'sent' ? btn('withdraw', 'Cancel', true)
        : (o.handle ? `<button type="button" class="icon-btn" data-ppl-act="message" aria-label="Message ${esc(o.name)}" title="Message">${CHAT}</button>` : '') + `<button type="button" class="icon-btn" data-ppl-act="remove" aria-label="Remove ${esc(o.name)}" title="Remove">${DOTS}</button>`;
      return `<li data-id="${esc(c.id)}" class="ppl__${view}">` + personHtml({ name: o.name, href: o.handle ? '/' + o.handle : null, photo: o.photoKey ? '/media/' + o.photoKey : null, verified: o.verified, line: [o.specialty, o.place.split(',')[0]].filter(Boolean).join(' · ') })
        + `<span class="ppl__acts">${acts}</span>` + (view === 'requests' && c.message ? `<p class="ppl__msg">${esc(c.message)}</p>` : '') + '</li>';
    }).join('');
    next.hidden = rows.length <= shown;
    find.hidden = !w && rowsOf(view).length < ROOM;
    if (!rows.length) none();
    paintTabs();
  };
  const readMine = async () => {
    const at = ++run; waiting();
    try {
      const r = await fetch('/api/connections', { credentials: 'same-origin' });
      const j = (await r.json().catch(() => ({}))) as Partial<Mine> & { error?: string };
      if (at !== run) return;
      if (!r.ok || !j.connected) throw new Error(j.error || 'That didn’t load.');
      mine = j as Mine; draw();
    } catch (e) { if (at === run) { list.innerHTML = ''; failed((e as Error).message || 'That didn’t load.', () => void readMine()); } }
  };

  // ----- somebody's list, for this viewer: read a page at a time, searched on the server -----
  const load = async (first: boolean) => {
    const at = ++run;
    if (first) { cursor = null; waiting(); } else next.dataset.busy = '';
    try {
      const u = new URLSearchParams({ handle: of, list: view }); if (words()) u.set('q', words()); if (!first && cursor) u.set('cursor', cursor);
      const r = await fetch('/api/profile/people?' + u, { credentials: 'same-origin' });
      const j = (await r.json().catch(() => ({}))) as { people?: Listed[]; next?: string | null; error?: string };
      if (at !== run) return;
      if (!r.ok || !j.people) throw new Error(j.error || 'That didn’t load.');
      if (first) list.innerHTML = '';
      list.insertAdjacentHTML('beforeend', j.people.map((p) => '<li>' + personHtml({ name: p.name, href: '/' + p.handle, photo: p.photo, verified: p.verified, line: p.me ? 'You' : p.line }) + (p.mutual && !p.me && view !== 'mutuals' ? '<small>You know them</small>' : '') + '</li>').join(''));
      cursor = j.next ?? null; next.hidden = !cursor;
      if (!words()) find.hidden = !cursor && list.children.length < ROOM;
      if (!list.children.length && !cursor) none();
    } catch (e) {
      if (at !== run) return;
      if (first) list.innerHTML = '';
      failed((e as Error).message || 'That didn’t load.', () => void load(first));
    } finally { if (at === run) delete next.dataset.busy; }
  };

  const paintTabs = () => {
    tabs.hidden = views.length < 2;
    const had = tabs.contains(document.activeElement);
    tabs.innerHTML = views.map((v) => { const n = v === 'requests' ? mine?.incoming.length ?? 0 : 0; return `<button type="button" role="tab" class="tabs__tab" data-ppl-v="${v}" aria-selected="${v === view}" tabindex="${v === view ? 0 : -1}">${LABEL[v]}${n ? `<span class="tabs__n">${n > 99 ? '99+' : n}</span>` : ''}</button>`; }).join('');
    if (had) tabs.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
  };
  const show = (v: View) => {
    view = v; shown = PAGE; find.value = ''; find.hidden = true; paintTabs();
    if (!own) void load(true); else if (mine) draw(); else void readMine();
  };
  const open = (v: View, b: HTMLElement) => {
    of = b.dataset.of!; const follow = v === 'followers' || v === 'following'; own = b.dataset.own !== undefined && !follow && v !== 'mutuals'; mine = null;
    // Following is one-way and connecting is mutual: two lists that never mix (Bogo 2026-12-26).
    views = follow ? ['followers', 'following'] : own ? ['connections', 'requests', 'sent'] : b.dataset.nomut !== undefined ? ['connections'] : ['connections', 'mutuals'];
    title.textContent = follow ? 'Followers and following' : 'Connections';
    all.hidden = !own;
    dlg.showModal(); show(v);
  };

  tabs.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-ppl-v]'); if (b && b.dataset.pplV !== view) show(b.dataset.pplV as View); });
  tabs.addEventListener('keydown', (e) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!step) return;
    e.preventDefault(); show(views[(views.indexOf(view) + step + views.length) % views.length]!);
  });
  find.addEventListener('input', () => { if (own) { shown = PAGE; draw(); return; } clearTimeout(wait); wait = window.setTimeout(() => void load(true), 250); });
  next.addEventListener('click', () => { if (own) { shown += PAGE; draw(); } else void load(false); });

  // ----- actions: shown only once the server has said yes -----
  const count = (by: number) => {
    const b = op.querySelector<HTMLElement>('.pf-hd__conn [data-people="connections"]'); if (!b) return;
    const n = Math.max(0, Number(b.dataset.n) + by), word = n === 1 ? 'Connection' : 'Connections'; b.dataset.n = String(n);
    b.querySelector('b')!.textContent = n.toLocaleString('en-US'); b.querySelector('[data-word]')!.textContent = word;
    b.setAttribute('aria-label', `${n} ${word}${b.querySelector('.pf-hd__lock') ? ', only you see this' : ''}. See who`);
  };
  /** The sheet gives its history step back before what follows takes one of its own. */
  const after = (then: () => void) => {
    dlg.addEventListener('close', () => { let done = false; const go = () => { if (done) return; done = true; then(); }; window.addEventListener('popstate', () => setTimeout(go, 0), { once: true }); setTimeout(go, 250); }, { once: true });
    dlg.close();
  };
  const act = async (b: HTMLButtonElement, c: Conn, what: string) => {
    const li = b.closest('li')!, name = c.other.name;
    if (what === 'message') {
      after(() => { const m = document.createElement('button'); m.type = 'button'; m.hidden = true; m.dataset.messageHandle = c.other.handle!; document.body.append(m); m.click(); m.remove(); });
      return;
    }
    if (what === 'remove' && !(await confirmSheet({ title: `Remove ${name}?`, text: 'You’ll stop being connected. They aren’t told.', yes: 'Remove' }))) return;
    const all = [...li.querySelectorAll<HTMLButtonElement>('button')];
    all.forEach((x) => (x.disabled = true)); b.dataset.busy = '';
    let ok = false, status = 0, text = '';
    try {
      const r = await fetch('/api/connections/' + encodeURIComponent(c.id), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: what }) });
      ok = r.ok; status = r.status; if (!ok) text = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? '';
    } catch { /* said below */ }
    delete b.dataset.busy;
    if (!ok) {
      all.forEach((x) => (x.disabled = false));
      window.opusToast?.(text || 'That didn’t go through. Try again.', { error: true });
      // Answered, cancelled or removed somewhere else: show how it stands now.
      if (status === 400 || status === 404 || status === 409) void readMine();
      return;
    }
    if (!mine) return;
    const out = (a: Conn[]) => a.filter((x) => x.id !== c.id);
    mine = { incoming: out(mine.incoming), outgoing: out(mine.outgoing), connected: what === 'accept' ? [c, ...mine.connected] : out(mine.connected) };
    if (c.other.handle) { if (what === 'accept') count(1); if (what === 'remove') count(-1); }
    const from = [...list.children].indexOf(li);
    draw();
    ((list.children[Math.min(from, list.children.length - 1)] as HTMLElement | undefined)?.querySelector<HTMLElement>('[data-ppl-act]') ?? tabs.querySelector<HTMLElement>('[aria-selected="true"]'))?.focus({ preventScroll: true });
    window.opusToast?.(what === 'accept' ? `You’re connected with ${name}` : what === 'decline' ? 'Request declined' : what === 'withdraw' ? 'Request cancelled' : `${name} removed`);
    window.dispatchEvent(new Event('opus:me-refresh'));
  };
  list.addEventListener('click', (e) => {
    const t = e.target as Element, b = t.closest<HTMLButtonElement>('[data-ppl-act]');
    if (b) { const c = rowsOf(view).find((x) => x.id === b.closest<HTMLElement>('li')!.dataset.id); if (c) void act(b, c, b.dataset.pplAct!); return; }
    if (t.closest('a')) dlg.close(); // a person was chosen: the sheet gives its history step back before the page changes
  });
  all.addEventListener('click', () => dlg.close());

  op.querySelectorAll<HTMLElement>('[data-people]').forEach((b) => b.addEventListener('click', () => open(b.dataset.people as View, b)));

  // ----- a link that means "my connections" -----
  const asked = location.hash.slice(1), door = op.querySelector<HTMLElement>('.pf-hd__conn [data-people="connections"]');
  if (door && (asked === 'connections' || (asked === 'requests' && door.dataset.own !== undefined))) {
    history.replaceState(history.state, '', location.pathname + location.search);
    open(asked as View, door);
  }
}
