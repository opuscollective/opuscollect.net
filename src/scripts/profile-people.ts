/**
 * The people behind the numbers on a profile, in one sheet of three lists: Followers, Following, Connections. The lists
 * stand side by side in a row the browser itself scrolls and snaps, so a finger, a trackpad and the tabs all move the
 * same thing. Each list keeps its own search, place and paging, and is read the first time it is looked at.
 * On your own profile, Connections is where they are managed: the list, requests received and sent, search, and every
 * action, whether or not the number is shown to others (Bogo 2026-12-24: connections are managed from the profile).
 * Following is one-way and connecting is mutual: the lists stand beside each other and never mix (Bogo 2026-12-26).
 * `/<handle>#followers`, `#following`, `#connections` and `#requests` open it. The rules are the server's:
 * /api/connections and /api/profile/people.
 */
import { glide } from '@/lib/motion';
import { esc } from '@/lib/html';
import { personHtml } from '@/lib/person';
import { short } from '@/lib/profile-header';
import { confirmSheet } from '@/scripts/confirm-sheet';

interface Listed { handle: string; name: string; photo: string | null; verified: boolean; line: string; mutual: boolean; me: boolean }
interface Conn { id: string; message: string; other: { handle: string | null; name: string; specialty: string | null; place: string; photoKey: string | null; verified: boolean } }
interface Mine { incoming: Conn[]; outgoing: Conn[]; connected: Conn[] }
type Tab = 'followers' | 'following' | 'connections';
type View = Tab | 'mutuals' | 'requests' | 'sent';

const NONE: Record<View, string> = { connections: 'No connections yet.', followers: 'No followers yet.', following: 'Not following anyone yet.', mutuals: 'Nobody in common yet.', requests: 'No requests waiting.', sent: 'No requests sent.' };
const PAGE = 60, ROOM = 8;
const CHAT = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M12 4a8 8 0 1 1-3.7 15.1L4 20l1-4.1A8 8 0 0 1 12 4Z"/></svg>';
const DOTS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18.5" cy="12" r="1.6"/></svg>';

interface Pane { tab: Tab; el: HTMLElement; view: View; cursor: string | null; run: number; shown: number; read: boolean; wait: number; find: HTMLInputElement; list: HTMLElement; say: HTMLElement; next: HTMLButtonElement }

export function initProfilePeople(): void {
  const op = document.querySelector<HTMLElement>('.op'), dlg = document.querySelector<HTMLDialogElement>('[data-people-dlg]');
  if (!op || !dlg) return;
  const of = dlg.dataset.of!, own = dlg.dataset.own !== undefined;
  const pager = dlg.querySelector<HTMLElement>('[data-ppl-pager]')!, tabs = [...dlg.querySelectorAll<HTMLButtonElement>('[data-ppl-t]')];
  let mine: Mine | null = null, at = 0, going = 0;

  const panes: Pane[] = [...pager.querySelectorAll<HTMLElement>('[data-ppl-p]')].map((el) => {
    const $ = <T extends HTMLElement>(s: string) => el.querySelector<T>(s)!, tab = el.dataset.pplP as Tab;
    return { tab, el, view: tab, cursor: null, run: 0, shown: PAGE, read: false, wait: 0, find: $<HTMLInputElement>('[data-ppl-q]'), list: $('[data-ppl-l]'), say: $('[data-ppl-s]'), next: $<HTMLButtonElement>('[data-ppl-m]') };
  });
  /** Your own connections are read once, then drawn and searched here; every other list is the server's, a page at a time. */
  const managed = (p: Pane) => own && p.tab === 'connections';
  const home = panes.find((p) => p.tab === 'connections');

  const rowsOf = (v: View): Conn[] => (mine ? (v === 'requests' ? mine.incoming : v === 'sent' ? mine.outgoing : mine.connected) : []);
  const words = (p: Pane) => p.find.value.trim();
  const none = (p: Pane) => { p.say.innerHTML = '<div class="state state--plain"><p>' + (words(p) ? 'Nobody matches.' : NONE[p.view]) + '</p></div>'; };
  const waiting = (p: Pane) => { p.list.innerHTML = '<li class="ppl__sk"><i class="skel"></i><i class="skel"></i></li>'.repeat(5); p.say.innerHTML = ''; p.next.hidden = true; };
  const failed = (p: Pane, text: string, again: () => void) => {
    const s = document.createElement('div'); s.className = 'state state--plain';
    const t = document.createElement('p'); t.textContent = text;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-app btn-app--sm'; b.textContent = 'Try again'; b.onclick = () => { p.say.innerHTML = ''; again(); };
    s.append(t, b); p.say.replaceChildren(s);
  };

  // ----- your own connections -----
  const btn = (act: string, text: string, quiet = false) => `<button type="button" class="btn-app btn-app--sm${quiet ? ' btn-app--ghost' : ''}" data-ppl-act="${act}">${text}</button>`;
  const draw = () => {
    const p = home!, view = p.view, w = words(p).toLowerCase();
    const rows = rowsOf(view).filter((c) => !w || `${c.other.name} ${c.other.handle ?? ''} ${c.other.specialty ?? ''} ${c.other.place}`.toLowerCase().includes(w));
    p.say.innerHTML = '';
    p.list.innerHTML = rows.slice(0, p.shown).map((c) => {
      const o = c.other;
      const acts = view === 'requests' ? btn('accept', 'Accept') + btn('decline', 'Decline', true) : view === 'sent' ? btn('withdraw', 'Cancel', true)
        : (o.handle ? `<button type="button" class="icon-btn" data-ppl-act="message" aria-label="Message ${esc(o.name)}" title="Message">${CHAT}</button>` : '') + `<button type="button" class="icon-btn" data-ppl-act="remove" aria-label="Remove ${esc(o.name)}" title="Remove">${DOTS}</button>`;
      return `<li data-id="${esc(c.id)}" class="ppl__${view}">` + personHtml({ name: o.name, href: o.handle ? '/' + o.handle : null, photo: o.photoKey ? '/media/' + o.photoKey : null, verified: o.verified, line: [o.specialty, o.place.split(',')[0]].filter(Boolean).join(' · ') })
        + `<span class="ppl__acts">${acts}</span>` + (view === 'requests' && c.message ? `<p class="ppl__msg">${esc(c.message)}</p>` : '') + '</li>';
    }).join('');
    p.next.hidden = rows.length <= p.shown;
    p.find.hidden = !w && rowsOf(view).length < ROOM;
    if (!rows.length) none(p);
    const n = mine?.incoming.length ?? 0, mark = p.el.querySelector<HTMLElement>('[data-ppl-w]');
    if (mark) { mark.hidden = !n; mark.textContent = n > 99 ? '99+' : String(n); }
  };
  const readMine = async () => {
    const p = home!, now = ++p.run; waiting(p);
    try {
      const r = await fetch('/api/connections', { credentials: 'same-origin' });
      const j = (await r.json().catch(() => ({}))) as Partial<Mine> & { error?: string };
      if (now !== p.run) return;
      if (!r.ok || !j.connected) throw new Error(j.error || 'That didn’t load.');
      mine = j as Mine; draw();
    } catch (e) { if (now === p.run) { p.list.innerHTML = ''; failed(p, (e as Error).message || 'That didn’t load.', () => void readMine()); } }
  };

  // ----- any other list, for this viewer: read a page at a time, searched on the server -----
  const load = async (p: Pane, first: boolean) => {
    const now = ++p.run;
    if (first) { p.cursor = null; waiting(p); } else p.next.dataset.busy = '';
    try {
      const u = new URLSearchParams({ handle: of, list: p.view }); if (words(p)) u.set('q', words(p)); if (!first && p.cursor) u.set('cursor', p.cursor);
      const r = await fetch('/api/profile/people?' + u, { credentials: 'same-origin' });
      const j = (await r.json().catch(() => ({}))) as { people?: Listed[]; next?: string | null; error?: string };
      if (now !== p.run) return;
      if (!r.ok || !j.people) throw new Error(j.error || 'That didn’t load.');
      if (first) p.list.innerHTML = '';
      p.list.insertAdjacentHTML('beforeend', j.people.map((x) => '<li>' + personHtml({ name: x.name, href: '/' + x.handle, photo: x.photo, verified: x.verified, line: x.me ? 'You' : x.line }) + (x.mutual && !x.me && p.view !== 'mutuals' ? '<small>You know them</small>' : '') + '</li>').join(''));
      p.cursor = j.next ?? null; p.next.hidden = !p.cursor;
      if (!words(p)) p.find.hidden = !p.cursor && p.list.children.length < ROOM;
      if (!p.list.children.length && !p.cursor) none(p);
    } catch (e) {
      if (now !== p.run) return;
      if (first) p.list.innerHTML = '';
      failed(p, (e as Error).message || 'That didn’t load.', () => void load(p, first));
    } finally { if (now === p.run) delete p.next.dataset.busy; }
  };

  const read = (p: Pane) => { p.read = true; if (!managed(p)) void load(p, true); else if (mine) draw(); else void readMine(); };
  /** One list inside Connections: all of them, who you both know, requests, or what you sent. */
  const choose = (p: Pane, v: View) => {
    p.view = v; p.shown = PAGE; p.find.value = ''; p.find.hidden = true; p.el.scrollTop = 0;
    p.el.querySelectorAll<HTMLElement>('[data-ppl-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pplV === v)));
    read(p);
  };

  // ----- moving between the three -----
  const paint = (i: number) => {
    at = i;
    tabs.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1; });
    if (!panes[i]!.read) read(panes[i]!);
  };
  /** At rest only the list on screen can be reached with the keyboard. */
  const rest = () => { going = 0; panes.forEach((p, k) => (p.el.inert = k !== at)); };
  const go = (i: number, slide = true) => {
    paint(i); panes.forEach((p) => (p.el.inert = false));
    const left = panes[i]!.el.offsetLeft - pager.offsetLeft, smooth = slide && document.documentElement.dataset.motion === 'fluid';
    if (Math.abs(pager.scrollLeft - left) < 2 || !smooth) { pager.scrollTo({ left, behavior: 'instant' }); rest(); return; }
    clearTimeout(going); going = window.setTimeout(rest, 700);
    pager.scrollTo({ left, behavior: glide() });
  };
  let calm = 0;
  pager.addEventListener('scroll', () => {
    clearTimeout(calm); calm = window.setTimeout(rest, 140);
    if (going) return; // a tab was pressed: it already says where this is heading
    const i = Math.max(0, Math.min(panes.length - 1, Math.round(pager.scrollLeft / Math.max(1, pager.clientWidth))));
    if (i !== at) paint(i);
  }, { passive: true });
  pager.addEventListener('pointerdown', () => { clearTimeout(going); going = 0; panes.forEach((p) => (p.el.inert = false)); });
  addEventListener('resize', () => { if (dlg.open) go(at, false); });
  tabs.forEach((b, i) => {
    b.addEventListener('click', () => { if (i !== at) go(i); else panes[i]!.el.scrollTo({ top: 0, behavior: glide() }); });
    b.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!step) return;
      e.preventDefault(); const k = (i + step + tabs.length) % tabs.length; go(k); tabs[k]!.focus({ preventScroll: true });
    });
  });

  const open = (v: View) => {
    const tab: Tab = v === 'followers' || v === 'following' ? v : 'connections', i = panes.findIndex((p) => p.tab === tab); if (i < 0) return;
    // Opened again, everything is asked again: who follows whom may have changed since.
    mine = null; panes.forEach((p) => { p.run++; p.read = false; p.view = p.tab; p.find.value = ''; p.find.hidden = true; p.shown = PAGE; p.list.innerHTML = p.say.innerHTML = ''; p.el.querySelectorAll<HTMLElement>('[data-ppl-v]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.pplV === p.view))); });
    dlg.showModal();
    if (tab === 'connections') { panes[i]!.read = true; choose(panes[i]!, v); }
    go(i, false);
  };

  panes.forEach((p) => {
    p.el.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-ppl-v]'); if (b && b.dataset.pplV !== p.view) choose(p, b.dataset.pplV as View); });
    p.find.addEventListener('input', () => { if (managed(p)) { p.shown = PAGE; draw(); return; } clearTimeout(p.wait); p.wait = window.setTimeout(() => void load(p, true), 250); });
    p.next.addEventListener('click', () => { if (managed(p)) { p.shown += PAGE; draw(); } else void load(p, false); });
  });

  // ----- actions: shown only once the server has said yes -----
  const count = (by: number) => {
    const b = op.querySelector<HTMLElement>('.pf-hd__conn [data-people="connections"]'); if (!b) return;
    const n = Math.max(0, Number(b.dataset.n) + by), word = n === 1 ? 'Connection' : 'Connections'; b.dataset.n = String(n);
    b.querySelector('b')!.textContent = short(n); dlg.querySelector('[data-ppl-t="connections"] [data-ppl-n]')!.textContent = short(n); b.querySelector('[data-word]')!.textContent = word;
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
    const list = home!.list, from = [...list.children].indexOf(li);
    draw();
    ((list.children[Math.min(from, list.children.length - 1)] as HTMLElement | undefined)?.querySelector<HTMLElement>('[data-ppl-act]') ?? home!.el.querySelector<HTMLElement>('[data-ppl-v][aria-pressed="true"]'))?.focus({ preventScroll: true });
    window.opusToast?.(what === 'accept' ? `You’re connected with ${name}` : what === 'decline' ? 'Request declined' : what === 'withdraw' ? 'Request cancelled' : `${name} removed`);
    window.dispatchEvent(new Event('opus:me-refresh'));
  };
  pager.addEventListener('click', (e) => {
    const t = e.target as Element, b = t.closest<HTMLButtonElement>('[data-ppl-act]');
    if (b) { const c = rowsOf(home!.view).find((x) => x.id === b.closest<HTMLElement>('li')!.dataset.id); if (c) void act(b, c, b.dataset.pplAct!); return; }
    if (t.closest('a')) dlg.close(); // somewhere else was chosen: the sheet gives its history step back before the page changes
  });

  op.querySelectorAll<HTMLElement>('[data-people]').forEach((b) => b.addEventListener('click', () => open(b.dataset.people as View)));

  // ----- a link that means "my connections" -----
  const asked = location.hash.slice(1);
  if ((['followers', 'following', 'connections'].includes(asked) && panes.some((p) => p.tab === asked)) || (asked === 'requests' && own && home)) {
    history.replaceState(history.state, '', location.pathname + location.search);
    open(asked as View);
  }
}
