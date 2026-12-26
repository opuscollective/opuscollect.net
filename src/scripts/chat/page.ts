/**
 * The Messages page: the inbox, the open conversation, and moving between them without leaving the page.
 *
 * - Every conversation has an address. Opening one is a history step, so Back, refresh and a shared link all work;
 *   the address is only a pointer, the server decides who may read it.
 * - Rows and messages are keyed: an update touches the rows that changed, and the reader's place never moves.
 * - A message is shown the moment it is sent, and stays with "Try again" if it could not be.
 * - Everything outside the page's own element is bound to `off`, so leaving the page leaves nothing behind.
 */
import { linkLine } from '@/scripts/interact/link';
import { swipe } from '@/scripts/interact/swipe';
import { glide } from '@/lib/motion';
import { MAX_PINS, REACTIONS, clockTime, dayLabel, inboxOrder, parsePlace, previewLine, shapes, stamp, threadKey, threadPath, type Counts, type Filter, type InboxRow, type Msg, type MsgCard, type Place, type ThreadRef, type Who } from '@/lib/chat';
import { IC, esc, msgHtml, nameHtml, personRow, pic, rowHtml, rowsSkeleton, stateHtml, threadSkeleton, type LiveMsg } from '@/lib/chat-html';
import { decorate, watchLive } from '@/scripts/live-status';
import { confirmSheet } from '@/scripts/confirm-sheet';
import { closeSheet, openSheet, toast } from '@/scripts/ui';
import { ApiError, chat, drafts as draftsOf, globalSeen, messageMember, newCid, type GMsg } from './store';
import { liveNet, sampleNet, type DmData, type InboxPage, type Net, type SampleData, type Share, type ThreadData } from './net';

export interface PageInit { place: Place; inbox: InboxPage | null; thread: ThreadData | null; missing: boolean; takes: boolean; here: Record<string, string>; hosting: string | null; global: GMsg[] | null; sample: SampleData | null }
interface List { rows: Map<string, InboxRow>; next: string | null; ready: boolean; busy: boolean; failed: boolean }
interface Open { ref: ThreadRef; key: string; data: ThreadData | null; msgs: LiveMsg[]; more: boolean; busy: boolean; state: 'loading' | 'ready' | 'missing' | 'failed'; newFrom: number; reply: LiveMsg | null }
interface Item { label: string; ic?: string; danger?: boolean; on?: boolean; line?: boolean; run: () => unknown }

const GLOBAL: ThreadRef = { kind: 'global', id: 'global' };
const GLOBAL_MAX = 500, DM_MAX = 2000;

export function mountMessages(root: HTMLElement): void {
  const drafts = draftsOf(root.dataset.uid ?? '');
  const init = JSON.parse(root.querySelector('[data-ms-init]')?.textContent || '{}') as PageInit;
  const $ = <T extends HTMLElement = HTMLElement>(s: string) => root.querySelector<T>(s)!;
  const store = chat();
  const net: Net = init.sample ? sampleNet(init.sample) : liveNet;
  const ctl = new AbortController(), off = { signal: ctl.signal };
  const phone = matchMedia('(max-width: 860px)'), touch = matchMedia('(hover: none)');
  const listEl = $('[data-ms-list]'), listState = $('[data-ms-liststate]'), scroller = $('[data-ms-scroll]'), findEl = $<HTMLInputElement>('[data-ms-find]'), found = $('[data-ms-found]');
  const th = $('[data-ms-thread]'), head = $('[data-ms-head]'), log = $('[data-ms-log]'), msgsEl = $('[data-ms-msgs]'), topEl = $('[data-ms-top]'), foot = $('[data-ms-foot]'), form = $<HTMLFormElement>('[data-ms-form]'), input = $<HTMLTextAreaElement>('[data-ms-input]'), sendBtn = $<HTMLButtonElement>('[data-ms-send]'), noteEl = $('[data-ms-note]'), quoteEl = $('[data-ms-quote]'), barEl = $('[data-ms-bar]'), downBtn = $<HTMLButtonElement>('[data-ms-down]'), info = $('[data-ms-info]'), emptyEl = $('[data-ms-empty]');
  const newDlg = $<HTMLDialogElement>('[data-ms-new]'), shareDlg = $<HTMLDialogElement>('[data-ms-share]');

  const lists: Record<Filter, List> = Object.fromEntries((['all', 'unread', 'requests', 'archived'] as Filter[]).map((f) => [f, { rows: new Map(), next: null, ready: false, busy: false, failed: false }])) as unknown as Record<Filter, List>;
  let filter: Filter = 'all', counts: Counts = init.inbox?.counts ?? { unread: 0, requests: 0 }, plus = init.inbox?.plus ?? false, takes = init.takes, here = init.here ?? {}, hosting = init.hosting;
  let cur: Open | null = null;
  const kept = new Map<string, ThreadData>();
  let stick = true, unseen = 0, inflight = 0, stale = false;

  const say = (t: string, bad = false) => toast(t, bad ? { error: true } : {});
  const guard = async <T>(f: () => Promise<T>): Promise<T | null> => { try { return await f(); } catch (e) { say((e as Error).message, true); return null; } };
  const visible = () => document.visibilityState === 'visible';

  /* ================= the inbox ================= */
  const fill = (f: Filter, p: InboxPage, fresh: boolean) => {
    const l = lists[f];
    if (fresh) {
      // The newest page replaces what it covers; older pages already loaded stay where they are.
      const oldest = Math.min(...p.rows.filter((r) => r.kind === 'dm' && !r.pinned && r.at).map((r) => r.at!), Infinity);
      const keep = l.ready && p.next && l.rows.size > p.rows.length;
      if (keep) { for (const [k, r] of l.rows) if (r.kind === 'grp' || r.pinned || (r.at ?? 0) >= oldest) l.rows.delete(k); }
      else { l.rows.clear(); l.next = p.next; }
      if (!l.ready) l.next = p.next;
    } else l.next = p.next;
    for (const r of p.rows) l.rows.set(r.key, r);
    // The conversation being read is read, whatever a slower answer says.
    if (cur?.state === 'ready' && visible()) { const r = l.rows.get(cur.key); if (r && (cur.data as DmData | null)?.request !== 'from-them') r.unread = false; }
    l.ready = true; l.failed = false; counts = p.counts; plus = p.plus;
  };
  async function load(f: Filter, fresh = true) {
    const l = lists[f];
    if (l.busy) return;
    l.busy = true;
    if (!l.ready) drawList();
    try { fill(f, await net.inbox(f, fresh ? null : l.next), fresh); }
    catch (e) { l.failed = !l.ready; if (l.ready && !fresh) say((e as Error).message, true); }
    finally { l.busy = false; }
    if (!ctl.signal.aborted) drawList();
  }

  // Example conversations come with an example room: the real one is never drawn beside them.
  const room = (): GMsg[] => (store.st.globalReady && !net.sample ? store.st.global : init.global ?? []);
  const lastGlobal = (): GMsg | undefined => room()[room().length - 1];
  const isMe = (h: string) => !!h && h === store.st.me.handle;
  function globalRow(): InboxRow {
    const m = lastGlobal(), mine = !!m && isMe(m.author.handle);
    return { key: 'global', kind: 'global', id: 'global', href: '/messages/global', name: 'Global', photo: null, handle: '', verified: false, tag: '', preview: m ? previewLine(m.body, mine, m.author.name) : 'Everyone on Opus, in one room', fromMe: mine, at: m?.at ?? null,
      unread: !!m && !mine && m.at > globalSeen.at() && cur?.key !== 'global', pinned: true, muted: globalSeen.muted(), archived: false };
  }
  function shown(): InboxRow[] {
    const l = lists[filter], all = [...l.rows.values()];
    // Groups come all at once; one older than the last loaded conversation waits for its place in the order.
    const oldest = l.next ? Math.min(...all.filter((r) => r.kind === 'dm' && !r.pinned && r.at).map((r) => r.at!)) : 0;
    const rows = all.filter((r) => r.kind !== 'grp' || r.pinned || !l.next || (r.at ?? 0) >= oldest).sort(inboxOrder);
    return filter === 'all' ? [globalRow(), ...rows] : rows;
  }
  /** Reuses each row's element and writes only what changed, so a new message never redraws (or scrolls) the list. */
  function keyed(box: HTMLElement, items: { key: string; html: string; cls?: string }[], tag: string, attr: string) {
    const had = new Map([...box.children].map((c) => [(c as HTMLElement).dataset[attr] ?? '', c as HTMLElement & { __h?: string }]));
    let at: Element | null = box.firstElementChild;
    for (const it of items) {
      let el = had.get(it.key);
      if (!el) { el = document.createElement(tag); el.dataset[attr] = it.key; }
      had.delete(it.key);
      if (it.cls !== undefined && el.className !== it.cls) el.className = it.cls;
      if (el.__h !== it.html) {
        const f = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).className : '';
        el.innerHTML = it.html; el.__h = it.html;
        if (f) (el.getElementsByClassName(f)[0] as HTMLElement | undefined)?.focus({ preventScroll: true });
      }
      if (el === at) at = at.nextElementSibling; else box.insertBefore(el, at);
    }
    for (const el of had.values()) el.remove();
  }
  function drawList() {
    const l = lists[filter], t = Date.now(), rows = l.ready || filter === 'all' ? shown() : [];
    keyed(listEl, rows.map((r) => {
      const d = r.kind !== 'global' && cur?.key !== r.key && filter !== 'requests' ? drafts.get(draftKey(r)).trim() : '';
      return { key: r.key, cls: 'ms-li', html: rowHtml(d ? { ...r, preview: 'Draft: ' + d.replace(/\s+/g, ' ').slice(0, 120) } : r, t, { selected: cur?.key === r.key }) };
    }), 'li', 'k');
    const real = l.ready ? l.rows.size : -1;
    listState.innerHTML = !l.ready && !l.failed ? '<ul class="ms-list">' + rowsSkeleton() + '</ul>'
      : l.failed ? stateHtml({ title: 'Your messages didn’t load', text: 'Check your connection.', act: '<button class="btn-app btn-app--ghost btn-app--sm" type="button" data-ms-reload>Try again</button>' })
      : real > 0 ? (l.next ? '<div class="ms-more" data-ms-older></div>' : '')
      : filter === 'unread' ? stateHtml({ title: 'You’re all caught up', text: 'New messages show up here.' })
      : filter === 'requests' ? stateHtml({ title: 'No message requests', text: plus ? 'When someone you’re not connected with writes to you, it waits here first.' : 'Only your connections can message you, so nothing waits here.' })
      : filter === 'archived' ? stateHtml({ title: 'Nothing archived', text: 'Archived conversations come back when there’s a new message.' })
      : stateHtml({ title: 'No conversations yet', text: 'Write to a connection, or say hello in Global.', act: '<button class="btn-app btn-app--sm" type="button" data-ms-compose>New message</button>' });
    const older = listState.querySelector('[data-ms-older]');
    if (older) seeOlder.observe(older);
    root.querySelectorAll<HTMLElement>('[data-ms-tab]').forEach((b) => {
      const on = b.dataset.msTab === filter;
      // Archived has no tab of its own: All is then the way in for the keyboard.
      b.setAttribute('aria-selected', String(on)); b.tabIndex = on || (filter === 'archived' && b.dataset.msTab === 'all') ? 0 : -1;
      const n = b.dataset.msTab === 'unread' ? counts.unread : b.dataset.msTab === 'requests' ? counts.requests : 0, c = b.querySelector<HTMLElement>('[data-n]');
      if (c) { c.hidden = !n; c.textContent = n > 99 ? '99+' : String(n); }
    });
    root.dataset.filter = filter;
    if (watching) decorate(root);
  }
  const seeOlder = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting) && lists[filter].next) void load(filter, false); }, { root: scroller, rootMargin: '400px' });
  function setFilter(f: Filter) { filter = f; scroller.scrollTop = 0; drawList(); if (!lists[f].ready || f !== 'all') void load(f); }
  const refresh = () => { for (const f of ['all', filter] as Filter[]) if (f === 'all' ? lists.all.ready || filter === 'all' : f === filter && f !== 'unread') void load(f); };
  const rowOf = (key: string): InboxRow | undefined => (key === 'global' ? globalRow() : lists[filter].rows.get(key) ?? lists.all.rows.get(key) ?? foundRows.get(key));
  function touchRow(key: string, change: Partial<InboxRow>) { for (const l of Object.values(lists)) { const r = l.rows.get(key); if (r) Object.assign(r, change); } }

  /* ---------- search ---------- */
  const foundRows = new Map<string, InboxRow>();
  let asked = 0, wait = 0;
  async function search(q: string) {
    const n = ++asked;
    root.toggleAttribute('data-finding', !!q);
    $('[data-ms-clear]').hidden = !q;
    if (!q) { found.replaceChildren(); return; }
    if (!found.childElementCount) found.innerHTML = '<ul class="ms-list">' + rowsSkeleton(4) + '</ul>';
    try {
      const r = await net.find(q);
      if (n !== asked) return;
      foundRows.clear(); r.rows.forEach((x) => foundRows.set(x.key, x));
      const t = Date.now(), any = r.rows.length + r.people.length;
      found.innerHTML = !any ? stateHtml({ title: 'No one by that name', text: 'Try a name, a @username or a group.' })
        : (r.rows.length ? '<h2 class="ms-sec">Conversations</h2><ul class="ms-list">' + r.rows.map((x) => '<li class="ms-li">' + rowHtml(x, t, { selected: cur?.key === x.key }) + '</li>').join('') + '</ul>' : '') +
          (r.people.length ? '<h2 class="ms-sec">People</h2><ul class="ms-list">' + r.people.map((p) => '<li class="ms-li">' + personRow(p) + '</li>').join('') + '</ul>' : '');
      $('[data-ms-say]').textContent = any + (any === 1 ? ' result' : ' results');
    } catch { if (n === asked) found.innerHTML = stateHtml({ title: 'Search didn’t work', text: 'Check your connection.', act: '<button class="btn-app btn-app--ghost btn-app--sm" type="button" data-ms-again>Try again</button>' }); }
  }
  findEl.addEventListener('input', () => { clearTimeout(wait); wait = window.setTimeout(() => void search(findEl.value.trim()), findEl.value.trim() ? 180 : 0); });
  findEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && findEl.value) { e.preventDefault(); e.stopPropagation(); findEl.value = ''; void search(''); }
    if (e.key === 'ArrowDown') { const f = root.querySelector<HTMLElement>(root.hasAttribute('data-finding') ? '[data-ms-found] .ms-row' : '[data-ms-list] .ms-row'); if (f) { e.preventDefault(); f.focus(); } }
  });

  /* ================= moving around ================= */
  const titleOf = () => (!cur ? 'Messages' : cur.ref.kind === 'global' ? 'Global' : cur.data?.kind === 'grp' ? cur.data.room.name : (cur.data as DmData | null)?.with.name ?? 'Messages');
  const setTitle = () => { document.title = titleOf() === 'Messages' ? 'Messages | Opus Collective' : titleOf() + ' | Messages'; };
  function go(href: string, how: 'push' | 'replace' = 'push') {
    const p = parsePlace(new URL(href, location.href).pathname);
    if (!p) return false;
    const to = new URL(href, location.href).pathname + (net.sample ? location.search : '');
    if (to !== location.pathname + (net.sample ? location.search : '')) history[how === 'push' ? 'pushState' : 'replaceState']({ ...(how === 'replace' ? history.state : {}), ms: how === 'push' && !cur ? 'inbox' : how === 'replace' ? history.state?.ms : 'thread' }, '', to);
    show(p);
    return true;
  }
  /** Draws an address. `still` = no slide (Back made by the phone's own edge swipe already moved the screen). */
  function show(p: Place, still = false) {
    closeMenu(false);
    root.toggleAttribute('data-still', still);
    if (still) requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute('data-still')));
    if (p.view === 'thread') { openThread(p.ref); return; }
    leaveThread();
    root.dataset.view = p.view === 'requests' ? 'inbox' : p.view;
    if (p.view === 'requests' && filter !== 'requests') setFilter('requests');
    else if (p.view === 'inbox' && filter === 'requests') setFilter('all');
    else drawList();
    setTitle();
  }
  let pressed = false;
  function back() {
    pressed = true; setTimeout(() => { pressed = false; }, 400);
    const last = cur?.key;
    if (history.state?.ms === 'inbox') history.back(); else go(filter === 'requests' ? '/messages/requests' : '/messages', 'replace');
    if (last) requestAnimationFrame(() => (listEl.querySelector<HTMLElement>('[data-thread="' + CSS.escape(last) + '"]') ?? findEl).focus({ preventScroll: true }));
  }

  /* ================= a conversation ================= */
  const draftKey = (r: { kind: string; id: string }) => (r.kind === 'global' ? 'global' : r.kind === 'grp' ? 'grp.' + r.id : 'c:' + r.id);
  function leaveThread() {
    if (cur?.data) kept.set(cur.key, { ...cur.data, messages: cur.msgs.filter((m) => !m.state) });
    if (kept.size > 12) kept.delete(kept.keys().next().value!);
    cur = null; info.hidden = true; root.removeAttribute('data-info');
    th.dataset.state = 'none'; emptyEl.hidden = false;
  }
  function openThread(ref: ThreadRef) {
    const key = threadKey(ref);
    if (cur?.key === key && cur.state !== 'failed') { root.dataset.view = 'thread'; return; }
    leaveThread();
    const had = kept.get(key) ?? (init.thread?.key === key ? init.thread : null);
    cur = { ref, key, data: had, msgs: had ? had.messages.slice() : [], more: had?.more ?? false, busy: false, state: had ? 'ready' : 'loading', newFrom: 0, reply: null };
    if (init.missing) { cur.state = 'missing'; init.missing = false; }
    emptyEl.hidden = true;
    root.dataset.view = 'thread';
    stick = true; unseen = 0;
    msgsEl.replaceChildren();
    input.value = drafts.get(draftKey(ref));
    if (ref.kind === 'dm' && had === init.thread && init.thread) markNew(init.thread as DmData);
    if (ref.kind === 'global') { if (store.st.globalReady || net.sample) syncGlobal(); else store.loadGlobal().then(syncGlobal, () => { if (cur?.key === key) { cur.state = 'failed'; drawThread(); } }); }
    drawThread(); setTitle(); size();
    if (ref.kind !== 'global' && cur.state !== 'missing' && !(had && had === init.thread)) void pull(true);
    init.thread = null;
    touchRow(key, (had as DmData | null)?.request === 'from-them' ? {} : { unread: false });
    drawList();
    if (!touch.matches && !phone.matches) input.focus({ preventScroll: true });
    else if (phone.matches) head.querySelector<HTMLElement>('[data-ms-back]')?.focus({ preventScroll: true });
  }
  function markNew(d: DmData) {
    if (!cur || cur.newFrom) return;
    const m = d.messages.find((x) => !x.mine && x.at > d.readAt);
    // The line is for "what did I miss", not for a conversation that has only just begun.
    if (m && d.readAt > 0) cur.newFrom = m.id;
  }
  /** Asks for the newest page and lays it over what is shown: same ids are updated, taken-back ones go, mine on their way stay. */
  async function pull(first = false) {
    const c = cur;
    if (!c || c.ref.kind === 'global') return;
    if (inflight) { stale = true; return; }
    try {
      const d = await net.thread(c.ref);
      if (cur !== c) { return; }
      if (inflight) { stale = true; return; }
      const was = c.msgs.filter((m) => m.id && !m.state), lastWas = was[was.length - 1]?.id ?? 0;
      const from = d.messages[0]?.id ?? Infinity, waiting = c.msgs.filter((m) => m.state);
      const older = was.filter((m) => m.id < from), joined = older.length > 0 && was.some((m) => m.id >= from);
      if (d.kind === 'dm' && (first || !visible())) markNew(d);
      c.msgs = [...(joined ? older : []), ...d.messages, ...waiting];
      if (!joined) c.more = d.more;
      const got = d.messages.filter((m) => m.id > lastWas && !m.mine).length;
      c.data = d; c.state = 'ready';
      if (!first && got) arrived(got, d.messages[d.messages.length - 1]);
      drawThread();
      const r = rowOf(c.key);
      if (r && r.unread && !(d.kind === 'dm' && d.request === 'from-them')) { touchRow(c.key, { unread: false }); drawList(); }
      store.refreshCounts();
    } catch (e) {
      if (cur !== c) return;
      const s = (e as ApiError).status;
      if (s === 404 || s === 403) { c.state = 'missing'; drawThread(); } else if (c.state !== 'ready') { c.state = 'failed'; drawThread(); }
    }
  }
  function arrived(n: number, last?: Msg) {
    if (!atEnd()) unseen += n;
    if (last && !last.mine) $('[data-ms-say]').textContent = (last.by?.name ?? titleOf()) + ': ' + (previewLine(last.body, false) || 'New message');
  }
  async function older() {
    const c = cur;
    if (!c || c.busy || !c.more || c.state !== 'ready') return;
    c.busy = true; topEl.innerHTML = '<span class="ms-spin" role="status" aria-label="Loading older messages"></span>';
    try {
      if (c.ref.kind === 'global') { await store.olderGlobal(); if (cur === c) syncGlobal(); }
      else {
        const d = await net.thread(c.ref, c.msgs.find((m) => m.id)?.id);
        if (cur !== c) return;
        const ids = new Set(c.msgs.map((m) => m.id));
        c.msgs = [...d.messages.filter((m) => !ids.has(m.id)), ...c.msgs]; c.more = d.more;
      }
    } catch { if (cur === c) topEl.innerHTML = '<button class="ms-link" type="button" data-ms-top-retry>Couldn’t load older messages. Try again</button>'; c.busy = false; return; }
    c.busy = false;
    if (cur === c) drawThread();
  }
  function syncGlobal() {
    if (cur?.key !== 'global') return;
    const had = cur.msgs.length ? cur.msgs[cur.msgs.length - 1].id : 0;
    cur.msgs = room().map((m) => ({ id: m.id, body: m.body, at: m.at, mine: isMe(m.author.handle), by: m.author }));
    cur.more = !net.sample && store.st.globalMore; cur.state = 'ready';
    const last = cur.msgs[cur.msgs.length - 1];
    if (last && had && last.id > had && !last.mine) arrived(cur.msgs.filter((m) => m.id > had).length, last);
    if (last && visible()) globalSeen.mark(last.at);
    drawThread(); drawList();
  }

  const atEnd = () => log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  const toEnd = (smooth = false) => { log.scrollTo({ top: log.scrollHeight, behavior: smooth ? glide() : 'auto' }); stick = true; unseen = 0; paintDown(); };
  const paintDown = () => { const far = log.scrollHeight - log.scrollTop - log.clientHeight > 500; downBtn.hidden = !(far || unseen) || cur?.state !== 'ready'; downBtn.querySelector('span')!.textContent = unseen ? unseen + ' new' : ''; downBtn.classList.toggle('is-new', !!unseen); };

  /* ---------- drawing ---------- */
  const canPlus = () => cur?.ref.kind === 'dm' && !!(cur.data as DmData | null)?.plus && !!cur.data?.canSend && !(cur.data as DmData).request;
  function drawHead() {
    const d = cur?.data ?? null, k = cur?.ref.kind;
    let face = '<span class="ms-pic skel"></span>', name = '<span class="skel ms-sk" style="width:120px"></span>', sub = '', href = '';
    if (k === 'global') { face = '<span class="ms-pic ms-pic--globe">' + IC.globe + '</span>'; name = nameHtml({ name: 'Global' }); sub = 'Everyone on Opus'; }
    else if (d?.kind === 'grp') { face = pic(d.room, 'ms-pic--sq'); name = nameHtml(d.room); sub = d.room.members + (d.room.members === 1 ? ' member' : ' members'); href = '/c/' + d.room.handle; }
    else if (d?.kind === 'dm') { face = pic(d.with); name = nameHtml(d.with); sub = here[d.with.handle] || (d.with.handle ? '@' + d.with.handle : ''); href = d.with.handle ? '/' + d.with.handle : ''; }
    else if (cur?.state !== 'loading') { face = ''; name = nameHtml({ name: 'Messages' }); }
    const dm = d?.kind === 'dm' && d.canSend && !d.request && d.connected;
    head.innerHTML = '<button class="ms-ib ms-back" type="button" data-ms-back aria-label="Back to messages">' + IC.back + '</button>' +
      (href ? '<a class="ms-who" href="' + esc(href) + '">' : '<span class="ms-who">') + face + '<span class="ms-who__w"><span class="ms-row__t">' + name + '</span>' + (sub ? '<span class="ms-who__s">' + esc(sub) + '</span>' : '') + '</span>' + (href ? '</a>' : '</span>') +
      '<span class="ms-head__a">' + (dm ? '<button class="ms-ib" type="button" data-ms-session aria-haspopup="menu" aria-expanded="false" aria-label="Start or share a Session" data-tip="Session">' + IC.session + '</button>' : '') +
      (cur?.state === 'ready' ? '<button class="ms-ib" type="button" data-ms-infobtn aria-expanded="' + !info.hidden + '" aria-label="Conversation details" data-tip="Details">' + IC.info + '</button>' : '') + '</span>';
  }
  const statusOf = (m: LiveMsg, i: number): string => {
    if (!cur || cur.ref.kind === 'global' || !m.mine || m.state === 'failed') return '';
    if (m.state === 'sending') return i === cur.msgs.length - 1 ? 'Sending' : '';
    if (cur.data?.kind !== 'dm' || cur.msgs.slice(i + 1).some((x) => x.mine && !x.state)) return '';
    return i === cur.msgs.length - 1 || !cur.msgs[i + 1].mine ? (cur.data.theirReadAt >= m.at ? 'Seen' : i === cur.msgs.length - 1 ? 'Sent' : '') : '';
  };
  function drawThread() {
    if (!cur) return;
    const c = cur, d = c.data;
    th.dataset.state = c.state; th.dataset.kind = c.ref.kind;
    drawHead();
    if (c.state !== 'ready') {
      topEl.replaceChildren(); foot.hidden = true; barEl.hidden = true; downBtn.hidden = true;
      msgsEl.innerHTML = c.state === 'loading' ? threadSkeleton()
        : c.state === 'missing' ? stateHtml({ title: 'This conversation isn’t available', text: 'It may have been removed, or it belongs to someone else.', act: '<button class="btn-app btn-app--ghost btn-app--sm" type="button" data-ms-back>Back to messages</button>' })
        : stateHtml({ title: 'This conversation didn’t load', text: 'Check your connection.', act: '<button class="btn-app btn-app--ghost btn-app--sm" type="button" data-ms-retry>Try again</button>' });
      return;
    }
    if (msgsEl.querySelector('.ms-sklog, .ms-state')) msgsEl.replaceChildren();
    const wasH = log.scrollHeight, wasTop = log.scrollTop, end = stick, firstKey = (msgsEl.firstElementChild as HTMLElement | null)?.dataset.k;
    const s = shapes(c.msgs), t = Date.now(), named = c.ref.kind !== 'dm';
    if (!c.msgs.length) msgsEl.innerHTML = c.ref.kind === 'dm' && d?.kind === 'dm' ? '<div class="ms-hello">' + pic(d.with, 'ms-pic--xl') + '<p class="ms-row__t">' + nameHtml(d.with) + '</p><p class="ms-state__s">' + (d.connected ? 'You’re connected. Say something.' : 'Your first message goes to their requests. You can write more once they accept.') + '</p></div>'
      : stateHtml({ title: c.ref.kind === 'grp' ? 'Start the group’s conversation' : 'Nothing here yet', text: c.ref.kind === 'grp' ? 'Only its members see it.' : 'Say hello to everyone on Opus.' });
    else {
      const items = c.msgs.map((m, i) => ({ key: m.cid ?? String(m.id), html: msgHtml(m, s[i], { t, named, who: d?.kind === 'dm' ? d.with.name.split(' ')[0] : '', tools: !!m.id, status: statusOf(m, i), fresh: !!c.newFrom && m.id === c.newFrom }), cls: m.state === 'sending' ? 'ms-i is-in' : 'ms-i' }));
      if (msgsEl.querySelector('.ms-hello, .ms-state')) msgsEl.replaceChildren();
      keyed(msgsEl, items, 'div', 'k');
    }
    if (!c.busy) topEl.innerHTML = c.more ? '' : c.msgs.length && c.ref.kind === 'dm' && d?.kind === 'dm' ? '<div class="ms-hello ms-hello--top">' + pic(d.with, 'ms-pic--xl') + '<p class="ms-row__t">' + nameHtml(d.with) + '</p>' + (d.with.handle ? '<a class="ms-link" href="/' + esc(d.with.handle) + '">View profile</a>' : '') + '</div>' : '';
    if (end) toEnd();
    else if (firstKey && firstKey !== (msgsEl.firstElementChild as HTMLElement | null)?.dataset.k) log.scrollTop = wasTop + (log.scrollHeight - wasH);
    paintDown(); drawFoot(); paintSound();
    if (!info.hidden) drawInfo();
    if (watching) decorate(root);
  }
  let barSaid = '';
  function drawFoot() {
    const c = cur!, d = c.data, req = d?.kind === 'dm' ? d.request : null;
    let closed = d?.closed && !d.canSend ? d.closed : '', act = '';
    if (c.ref.kind === 'global') {
      const me = store.st.me, r = me.restriction;
      if (me.blocker === 'verify') { closed = 'Confirm your email to write in Global.'; act = '<a class="ms-link" href="/account">Go to Settings</a>'; }
      else if (me.blocker === 'profile') { closed = 'Publish your profile to write in Global.'; act = '<a class="ms-link" href="/start">Finish your profile</a>'; }
      else if (r) closed = r.kind === 'ban' ? 'You can’t write in Global any more.' : 'You can write in Global again ' + (r.until ? 'at ' + clockTime(r.until) + (new Date(r.until).toDateString() === new Date().toDateString() ? '' : ', ' + dayLabel(r.until)) : 'later') + '.';
    }
    if (d?.kind === 'dm' && req === 'from-them') {
      const who = d.with.name.split(' ')[0];
      // Accept and Decline are about the conversation only. Everything else about this person waits behind the "···";
      // a connection request they also sent is named, because it is a second thing they are waiting on.
      const html = '<p><b>' + esc(d.with.name) + '</b> wants to message you. They won’t know you’ve seen this until you accept.</p>'
        + (d.rel?.conn === 'received' ? '<p class="ms-bar__also">They also asked to connect. <button class="ms-link" type="button" data-ms-conn>Accept connection</button></p>' : '')
        + '<div><button class="btn-app btn-app--ghost btn-app--sm ms-bar__more" type="button" data-ms-reqmore aria-haspopup="menu" aria-expanded="false" aria-label="More about ' + esc(who) + '">' + IC.more + '</button><button class="btn-app btn-app--ghost btn-app--sm" type="button" data-ms-decline>Decline</button><button class="btn-app btn-app--sm" type="button" data-ms-accept aria-label="Accept ' + esc(who) + '’s message request">Accept</button></div>';
      // The same bar again is left alone (its menu may be open); a changed one keeps a keyboard inside it.
      if (barSaid !== html) {
        const held = barEl.contains(document.activeElement) || (!menu.hidden && barEl.contains(menuBtn));
        if (barEl.contains(menuBtn)) closeMenu(false);
        barEl.innerHTML = html; barSaid = html;
        if (held) barEl.querySelector<HTMLElement>('[data-ms-reqmore]')?.focus({ preventScroll: true });
      }
      barEl.hidden = false; foot.hidden = true; return;
    }
    barEl.hidden = !closed; barSaid = '';
    if (closed) barEl.innerHTML = '<p>' + esc(closed) + ' ' + act + '</p>';
    foot.hidden = !!closed;
    input.placeholder = c.ref.kind === 'global' ? 'Message everyone' : c.ref.kind === 'grp' ? 'Message the group' : 'Message ' + titleOf().split(' ')[0];
    input.setAttribute('aria-label', input.placeholder);
    $('[data-ms-plus]').hidden = c.ref.kind === 'global' || (d?.kind === 'dm' && !d.connected);
    quoteEl.hidden = !c.reply;
    if (c.reply) quoteEl.innerHTML = '<span><b>Replying to ' + esc(c.reply.mine ? 'yourself' : titleOf()) + '</b>' + esc(previewLine(c.reply.body, false)) + '</span><button class="ms-ib" type="button" data-ms-unquote aria-label="Cancel reply">' + IC.close + '</button>';
    paintSend();
  }
  function paintSend() {
    if (!cur) return;
    const left = cur.ref.kind === 'global' ? Math.ceil((store.st.cooldownUntil - Date.now()) / 1000) : 0;
    const n = input.value.trim().length, max = cur.ref.kind === 'global' ? GLOBAL_MAX : DM_MAX;
    sendBtn.disabled = !n || n > max || left > 0;
    sendBtn.classList.toggle('is-wait', left > 0);
    sendBtn.innerHTML = left > 0 ? '<span aria-hidden="true">' + left + '</span>' : IC.send;
    sendBtn.setAttribute('aria-label', left > 0 ? 'You can send again in ' + left + ' seconds' : 'Send');
    noteEl.textContent = n > max * 0.9 ? max - n + (n > max ? ' too long' : ' left') : '';
    noteEl.classList.toggle('is-bad', n > max);
  }
  function size() { input.style.height = ''; if (input.scrollHeight > 41) input.style.height = Math.min(input.scrollHeight, 168) + 'px'; if (cur) paintSend(); }

  /* ---------- sending ---------- */
  async function send() {
    const c = cur, body = input.value.trim();
    if (!c || !body || sendBtn.disabled || (c.ref.kind === 'dm' && !c.data)) return;
    if (c.ref.kind === 'global') {
      if (net.sample) { say('This is an example, so nothing was sent.'); return; }
      sendBtn.disabled = true;
      try { await store.sendGlobal(body); if (input.value.trim() === body) { input.value = ''; drafts.set('global', ''); } stick = true; }
      catch (e) { if ((e as ApiError).status !== 429) say((e as Error).message, true); }
      size(); return;
    }
    const m: LiveMsg = { id: 0, cid: newCid(), body, at: Date.now(), mine: true, state: 'sending' };
    if (c.reply) m.reply = { id: c.reply.id, body: previewLine(c.reply.body, false), mine: c.reply.mine };
    c.msgs.push(m); c.reply = null; c.newFrom = 0;
    input.value = ''; drafts.set(draftKey(c.ref), ''); size();
    stick = true; drawThread();
    await deliver(c, m);
  }
  async function deliver(c: Open, m: LiveMsg) {
    m.state = 'sending'; m.error = undefined; inflight++;
    try {
      const { message } = await net.send(c.ref, m.body, m.cid!, m.reply?.id);
      const i = c.msgs.indexOf(m);
      if (i > -1) { c.msgs.splice(i, 1); if (!c.msgs.some((x) => x.id === message.id)) c.msgs.push({ ...message, cid: m.cid }); c.msgs.sort((a, b) => (a.id || Infinity) - (b.id || Infinity)); }
      bump(c, message);
    } catch (e) { m.state = 'failed'; m.error = (e as Error).message; }
    finally { inflight--; }
    if (cur === c) drawThread();
    if (!inflight && (stale || (c.data?.kind === 'dm' && !c.data.connected))) { stale = false; void pull(); }
  }
  /** My message moves its conversation to the top of the inbox at once. */
  function bump(c: Open, m: Msg) {
    if (c.ref.kind === 'global') return;
    const d = c.data!, r = lists.all.rows.get(c.key), change = { preview: previewLine(m.body, true), at: m.at, fromMe: true, unread: false, archived: false };
    if (r) Object.assign(r, change);
    else lists.all.rows.set(c.key, { key: c.key, kind: c.ref.kind, id: c.ref.id, href: threadPath(c.ref), name: titleOf(), photo: d.kind === 'grp' ? d.room.photo : d.with.photo, pid: d.kind === 'dm' ? d.with.pid : undefined, handle: d.kind === 'grp' ? d.room.handle : d.with.handle, verified: d.kind === 'dm' && d.with.verified, tag: d.kind === 'grp' ? 'Group' : '', pinned: false, muted: false, ...change });
    drawList();
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); void send(); });
  input.addEventListener('input', () => { if (cur) drafts.set(draftKey(cur.ref), input.value); size(); });
  input.addEventListener('keydown', (e) => {
    // Enter sends with a keyboard; on a phone it is a new line. Never while an input method is still composing.
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !touch.matches) { e.preventDefault(); void send(); }
    if (e.key === 'Escape' && cur?.reply) { e.preventDefault(); cur.reply = null; drawFoot(); }
  });

  /* ================= menus ================= */
  const menu = $('[data-ms-menu]');
  let menuBtn: HTMLElement | null = null;
  function closeMenu(refocus = true) { if (menu.hidden) return; menu.hidden = true; menuBtn?.setAttribute('aria-expanded', 'false'); if (refocus) menuBtn?.focus({ preventScroll: true }); menuBtn = null; }
  function openMenu(at: HTMLElement | { x: number; y: number }, items: (Item | false | null | undefined | '' | 0)[], top = '', btn: HTMLElement | null = at instanceof HTMLElement ? at : null) {
    if (btn && menuBtn === btn && !menu.hidden && !top) { closeMenu(); return; }
    menuBtn?.setAttribute('aria-expanded', 'false');
    const list = items.filter(Boolean) as Item[];
    menu.innerHTML = top + list.map((i, n) => (i.line ? '<hr />' : '') + '<button type="button" role="' + (i.on === undefined ? 'menuitem' : 'menuitemcheckbox') + '"' + (i.on === undefined ? '' : ' aria-checked="' + i.on + '"') + (i.danger ? ' class="is-bad"' : '') + ' data-n="' + n + '">' + esc(i.label) + (i.on ? IC.check : '') + '</button>').join('');
    menu.onclick = (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-n]'); if (!b) return; const i = list[Number(b.dataset.n)]; closeMenu(); void i.run(); };
    menu.hidden = false; menuBtn = btn; btn?.setAttribute('aria-expanded', 'true');
    const r = at instanceof HTMLElement ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y }, w = menu.offsetWidth, h = menu.offsetHeight, vh = window.visualViewport?.height ?? innerHeight;
    const x = Math.max(10, Math.min(innerWidth - w - 10, at instanceof HTMLElement ? r.right - w : r.left)), y = r.bottom + 6 + h > vh - 10 ? Math.max(10, r.top - h - 6) : r.bottom + 6;
    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    menu.style.transformOrigin = (at instanceof HTMLElement ? '100%' : '0') + ' ' + (y < r.top ? '100%' : '0');
    menu.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }
  menu.addEventListener('keydown', (e) => {
    const b = [...menu.querySelectorAll<HTMLElement>('button')], i = b.indexOf(document.activeElement as HTMLElement);
    const to = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? (i + 1) % b.length : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? (i - 1 + b.length) % b.length : e.key === 'Home' ? 0 : e.key === 'End' ? b.length - 1 : -1;
    if (to > -1) { e.preventDefault(); b[to].focus(); }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(); }
    if (e.key === 'Tab') closeMenu();
  });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !menu.contains(e.target as Node) && !menuBtn?.contains(e.target as Node)) closeMenu(false); }, { ...off, capture: true });

  const refOf = (r: InboxRow): ThreadRef => ({ kind: r.kind, id: r.id });
  async function arrange(r: InboxRow, action: string, change: Partial<InboxRow>, said = '') {
    const undo = { ...r };
    touchRow(r.key, change); drawList();
    if (await guard(() => net.arrange(refOf(r), action)) === null) { touchRow(r.key, undo); drawList(); return false; }
    if (cur?.key === r.key && cur.data) { if (change.muted !== undefined) cur.data.muted = change.muted; if (change.pinned !== undefined) cur.data.pinned = change.pinned; if (!info.hidden) drawInfo(); }
    if (said) say(said);
    store.refreshCounts(); void load(filter); if (filter !== 'all') void load('all');
    return true;
  }
  // A row pulled to the left is archived; its menu does the same (interact/swipe.ts).
  const rowAt = (li: HTMLElement) => { const k = li.querySelector<HTMLElement>('[data-thread]')?.dataset.thread; return k ? shown().find((r) => r.key === k) : undefined; };
  swipe(listEl, { row: '.ms-li', front: '.ms-row', label: () => 'Archive',
    can: (li) => { const r = rowAt(li); return !!r && plus && r.kind !== 'global' && !r.archived && filter !== 'requests' && matchMedia('(max-width: 960px)').matches; },
    run: async (li) => { const r = rowAt(li); if (!r || !(await arrange(r, 'archive', { archived: true }, 'Archived'))) return false; if (filter === 'all' || filter === 'unread') gone(r.key); return true; } });
  function gone(key: string) { kept.delete(key); for (const l of Object.values(lists)) l.rows.delete(key); if (cur?.key === key) { cur.data = null; go(filter === 'requests' ? '/messages/requests' : '/messages', 'replace'); } else drawList(); }
  async function removeRow(r: InboxRow) {
    if (!await confirmSheet({ title: 'Delete this conversation?', text: 'It goes from your messages only. ' + r.name + ' keeps their copy, and a new message starts it again.', yes: 'Delete' })) return;
    if (await guard(() => net.arrange(refOf(r), 'clear')) !== null) { gone(r.key); store.refreshCounts(); }
  }
  async function blockPerson(handle: string, name: string, key?: string) {
    if (!await confirmSheet({ title: 'Block ' + name + '?', text: 'They can’t message you, see you or connect with you. Any connection between you ends. They aren’t told.', yes: 'Block' })) return;
    if (await guard(() => net.post('/api/connections/block', { handle, on: true })) === null) return;
    say(name + ' is blocked'); void store.loadMe(); if (key) gone(key); store.refreshCounts();
  }
  function rowMenu(r: InboxRow, at: HTMLElement | { x: number; y: number }, btn: HTMLElement | null) {
    if (r.kind === 'global') { openMenu(at, [{ label: 'Open Global', run: () => go(r.href) }, { label: 'Mute', on: r.muted, run: () => { globalSeen.mute(!r.muted); drawList(); } }], '', btn); return; }
    if (filter === 'requests') { openMenu(at, [{ label: 'View request', run: () => go(r.href) }, r.handle && { label: 'View profile', run: () => leave('/' + r.handle) }, r.handle && { label: 'Block', danger: true, line: true, run: () => blockPerson(r.handle, r.name, r.key) }], '', btn); return; }
    const pins = [...lists.all.rows.values()].filter((x) => x.pinned).length;
    openMenu(at, [
      !r.fromMe && !r.unread && r.at && { label: 'Mark as unread', run: () => { if (cur?.key === r.key) back(); return arrange(r, 'unread', { unread: true }); } },
      r.unread && { label: 'Mark as read', run: async () => { await guard(() => net.act(refOf(r), 'read')); touchRow(r.key, { unread: false }); drawList(); store.refreshCounts(); } },
      plus && { label: 'Pin', on: r.pinned, run: () => (!r.pinned && pins >= MAX_PINS ? say('You can pin up to ' + MAX_PINS + ' conversations.', true) : arrange(r, r.pinned ? 'unpin' : 'pin', { pinned: !r.pinned })) },
      plus && { label: 'Mute', on: r.muted, run: () => arrange(r, r.muted ? 'unmute' : 'mute', { muted: !r.muted }) },
      plus && { label: r.archived ? 'Move back to messages' : 'Archive', run: async () => { if (await arrange(r, r.archived ? 'unarchive' : 'archive', { archived: !r.archived }, r.archived ? 'Moved back' : 'Archived')) gone(r.key); } },
      r.handle && { label: r.kind === 'grp' ? 'View group' : 'View profile', line: true, run: () => leave((r.kind === 'grp' ? '/c/' : '/') + r.handle) },
      r.kind === 'dm' && r.handle && { label: 'Block', danger: true, run: () => blockPerson(r.handle, r.name, r.key) },
      plus && r.kind === 'dm' && { label: 'Delete', danger: true, run: () => removeRow(r) },
    ], '', btn);
  }
  let relating = false;
  /* Messaging, connecting and following are three separate things: each of these does its own one and nothing else. */
  async function relate(c: Open, what: 'accept' | 'connect' | 'withdraw' | 'follow') {
    const d = c.data as DmData, r = d.rel, first = d.with.name.split(' ')[0];
    if (!r || relating) return;
    relating = true;
    const on = !r.following;
    const res = await guard(() => what === 'follow' ? net.post('/api/follow', { handle: d.with.handle, on }) : what === 'connect' ? net.post('/api/connections', { to: d.with.handle, message: '' }) : net.post('/api/connections/' + r.connId, { action: what }));
    relating = false;
    if (res !== null) {
      if (what === 'follow') { r.following = on; say(on ? 'Following ' + first : 'Not following ' + first); }
      // They had asked at the same moment: the server connects two people who both asked.
      else if (what === 'accept' || res.connected) { r.conn = 'connected'; say('Connected with ' + first); }
      else if (what === 'connect') { r.conn = 'sent'; r.connId = String(res.id ?? ''); say('Connection request sent'); }
      else { r.conn = 'none'; say('Request withdrawn'); }
      store.refreshCounts();
    }
    // Refused (answered or withdrawn elsewhere) or done: either way the page then shows what is true.
    if (cur === c) { drawFoot(); if (!info.hidden) drawInfo(); void pull(); }
  }
  const relActs = (d: DmData): { label: string; what: 'accept' | 'connect' | 'withdraw' | 'follow'; on?: boolean }[] => {
    const r = d.rel;
    if (!r || !d.with.handle) return [];
    return [
      ...(r.conn === 'received' ? [{ label: 'Accept connection request', what: 'accept' as const }] : r.conn === 'none' ? [{ label: 'Send connection request', what: 'connect' as const }] : r.conn === 'sent' ? [{ label: 'Withdraw connection request', what: 'withdraw' as const }] : []),
      ...(r.following === null ? [] : [{ label: r.following ? 'Unfollow' : r.followsYou ? 'Follow back' : 'Follow', what: 'follow' as const }]),
    ];
  };
  const report = (w: DmData['with']) => { const b = document.createElement('button'); b.dataset.reportKind = 'profile'; b.dataset.reportId = w.pid; b.dataset.reportName = w.name; b.hidden = true; root.append(b); b.click(); b.remove(); };
  function reqMenu(c: Open, d: DmData, btn: HTMLElement) {
    const w = d.with;
    openMenu(btn, [
      ...relActs(d).map((a) => ({ label: a.label, run: () => relate(c, a.what) })),
      w.handle && { label: 'View profile', run: () => leave('/' + w.handle) },
      w.pid && { label: 'Report', line: true, run: () => report(w) },
      w.handle && { label: 'Block', danger: true, line: !w.pid, run: () => blockPerson(w.handle, w.name, c.key) },
    ], '', btn);
  }
  const leave = (href: string) => { if (!window.opusGo?.(href)) location.href = href; };

  const REASONS: [string, string][] = [['spam', 'Spam'], ['promo', 'Promotion'], ['harassment', 'Harassment'], ['hate', 'Hate'], ['other', 'Something else']];
  function reportMenu(m: LiveMsg, at: { x: number; y: number }, btn: HTMLElement | null) {
    openMenu(at, REASONS.map(([v, label]) => ({ label, run: async () => {
      const ok = await guard(() => net.post(cur?.ref.kind === 'global' ? '/api/chat/report' : '/api/messages/report', { messageId: m.id, reason: v }));
      if (ok !== null) say('Reported. Thank you.');
    } })), '<p class="ms-menu__h">Why are you reporting this?</p>', btn);
  }
  function msgMenu(m: LiveMsg, el: HTMLElement, at: HTMLElement | { x: number; y: number }, btn: HTMLElement | null) {
    const c = cur!, k = c.ref.kind, mod = k === 'global' && !!store.st.me.mod, box = el.getBoundingClientRect(), p = { x: Math.min(box.left + 12, innerWidth - 240), y: Math.min(box.bottom, innerHeight - 80) };
    const top = canPlus() ? '<div class="ms-menu__re" role="group" aria-label="React">' + REACTIONS.map((e) => '<button type="button" data-re="' + e + '" aria-pressed="' + !!m.reactions?.some((r) => r.mine && r.emoji === e) + '" aria-label="React with ' + e + '">' + e + '</button>').join('') + '</div>' : '';
    const moderate = (action: string, minutes?: number) => async () => { if (await guard(() => net.post('/api/chat/moderate', { action, messageId: m.id, minutes })) !== null) say('Done'); };
    openMenu(at, [
      canPlus() && { label: 'Reply', run: () => { c.reply = m; drawFoot(); input.focus(); } },
      !!m.body && { label: 'Copy', run: async () => { try { await navigator.clipboard.writeText(m.body); say('Copied'); } catch { say('Couldn’t copy that.', true); } } },
      k !== 'dm' && !m.mine && !!m.by?.handle && { label: 'View profile', run: () => leave('/' + m.by!.handle) },
      m.mine && k === 'dm' && !!(c.data as DmData).plus && { label: 'Unsend', danger: true, line: true, run: async () => { if (await guard(() => net.act(c.ref, 'unsend', { messageId: m.id })) !== null) { Object.assign(m, { removed: true, body: '', card: null, reactions: undefined, reply: null }); if (cur === c) drawThread(); void load('all'); } } },
      k === 'grp' && (m.mine || (c.data?.kind === 'grp' && c.data.admin)) && { label: 'Remove for everyone', danger: true, line: true, run: async () => { if (await guard(() => net.act(c.ref, 'remove', { messageId: m.id })) !== null) { c.msgs = c.msgs.filter((x) => x !== m); if (cur === c) drawThread(); void load('all'); } } },
      !m.mine && k !== 'grp' && { label: 'Report', danger: true, line: true, run: () => reportMenu(m, p, btn) },
      !m.mine && k === 'global' && !!m.by?.handle && { label: 'Block ' + m.by.name.split(' ')[0], danger: true, run: () => blockPerson(m.by!.handle, m.by!.name) },
      mod && { label: 'Remove message', danger: true, line: true, run: moderate('remove') },
      mod && !m.mine && { label: 'Time out for 10 minutes', danger: true, run: moderate('timeout', 10) },
      mod && !m.mine && { label: 'Time out for an hour', danger: true, run: moderate('timeout', 60) },
      mod && !m.mine && { label: 'Time out for a day', danger: true, run: moderate('timeout', 1440) },
      mod && !m.mine && { label: 'Remove from Global', danger: true, run: async () => { if (await confirmSheet({ title: 'Remove them from Global?', text: 'They won’t be able to write there again unless a moderator lets them back.', yes: 'Remove' })) await moderate('ban')(); } },
    ], top, btn);
    menu.querySelectorAll<HTMLElement>('[data-re]').forEach((b) => b.addEventListener('click', () => { closeMenu(); void reactTo(m, b.dataset.re!); }));
  }
  async function reactTo(m: LiveMsg, emoji: string) {
    const c = cur!, r = await guard(() => net.act(c.ref, 'react', { messageId: m.id, emoji }));
    if (r?.message) { m.reactions = r.message.reactions; if (cur === c) drawThread(); }
  }

  /* ================= details ================= */
  function drawInfo() {
    const c = cur, d = c?.data;
    if (!c) return;
    const sw = (key: string, label: string, on: boolean, sub = '') => '<label class="ms-sw"><span>' + esc(label) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</span><span class="sw"><input type="checkbox" role="switch" data-ms-sw="' + key + '"' + (on ? ' checked' : '') + ' /><i aria-hidden="true"></i></span></label>';
    const cards = c.msgs.map((m) => m.card).filter((x): x is MsgCard => !!x && !x.gone), seen = new Set<string>();
    const shared = cards.reverse().filter((x) => !seen.has(x.href) && seen.add(x.href)).slice(0, 12);
    const share = shared.length ? '<h3>Shared here</h3><ul class="ms-shared">' + shared.map((x) => '<li><a href="' + esc(x.href) + '"><span class="ms-card__pic' + (x.kind === 'profile' ? ' is-round' : '') + (x.cover || x.kind === 'session' ? '' : ' st-blank') + '">' + (x.kind === 'session' ? IC.session : x.cover ? '<img src="' + esc(x.cover) + '" alt="" loading="lazy" />' : '') + '</span><span class="ms-card__w"><b class="ms-card__t">' + esc(x.title) + '</b><span class="ms-card__s">' + esc(x.sub) + '</span></span></a></li>').join('') + '</ul>' : '';
    let body = '';
    if (c.ref.kind === 'global') body = '<div class="ms-info__who"><span class="ms-pic ms-pic--xl ms-pic--globe">' + IC.globe + '</span><p class="ms-row__t">' + nameHtml({ name: 'Global' }) + '</p><p class="ms-state__s">One room for everyone on Opus. No promo. Just conversation.</p></div><div class="ms-group">' + sw('gmute', 'Mute', globalSeen.muted(), 'On this device') + '</div>' + (store.st.me.mod ? '<a class="ms-act" href="/account/moderation">Moderation</a>' : '');
    else if (d?.kind === 'grp') body = '<div class="ms-info__who">' + pic(d.room, 'ms-pic--xl ms-pic--sq') + '<p class="ms-row__t">' + nameHtml(d.room) + '</p><p class="ms-state__s">' + d.room.members + (d.room.members === 1 ? ' member' : ' members') + '</p><a class="btn-app btn-app--ghost btn-app--sm" href="/c/' + esc(d.room.handle) + '">View group</a></div>' + (d.plus ? '<div class="ms-group">' + sw('mute', 'Mute', d.muted) + sw('pin', 'Pin to the top', d.pinned) + '</div>' : '') + share;
    else if (d?.kind === 'dm') {
      const w = d.with;
      body = '<div class="ms-info__who">' + pic(w, 'ms-pic--xl') + '<p class="ms-row__t">' + nameHtml(w) + '</p>' + (w.handle ? '<p class="ms-state__s">@' + esc(w.handle) + (w.city ? ' · ' + esc(w.city) : '') + '</p><a class="btn-app btn-app--ghost btn-app--sm" href="/' + esc(w.handle) + '">View profile</a>' : '') + '</div>' +
        (relActs(d).length ? '<div class="ms-group">' + relActs(d).map((a) => '<button class="ms-act" type="button" data-ms-rel="' + a.what + '">' + a.label + '</button>').join('') + '</div>' : '') +
        (d.plus && !d.request ? '<div class="ms-group">' + sw('mute', 'Mute', d.muted) + sw('pin', 'Pin to the top', d.pinned) + '</div>' : '') + share +
        '<h3>Safety</h3>' + (w.pid ? '<button class="ms-act" type="button" data-report-kind="profile" data-report-id="' + esc(w.pid) + '" data-report-name="' + esc(w.name) + '">Report ' + esc(w.name.split(' ')[0]) + '</button>' : '') + (w.handle ? '<button class="ms-act is-bad" type="button" data-ms-block>Block</button>' : '') + (d.plus ? '<button class="ms-act is-bad" type="button" data-ms-delete>Delete conversation</button>' : '');
    }
    info.innerHTML = '<header><h2 tabindex="-1">Details</h2><button class="ms-ib" type="button" data-ms-infobtn aria-label="Close details">' + IC.close + '</button></header><div class="ms-info__b">' + body + '</div>';
  }
  function toggleInfo(open = info.hidden) { info.hidden = !open; root.toggleAttribute('data-info', open); if (open) { drawInfo(); info.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true }); } drawHead(); if (!open) head.querySelector<HTMLElement>('[data-ms-infobtn]')?.focus({ preventScroll: true }); if (stick) toEnd(); }
  const curRow = (): InboxRow => rowOf(cur!.key) ?? { key: cur!.key, kind: cur!.ref.kind, id: cur!.ref.id, href: '', name: titleOf(), photo: null, handle: '', verified: false, tag: '', preview: '', fromMe: false, at: null, unread: false, pinned: false, muted: false, archived: false };
  info.addEventListener('change', (e) => {
    const s = e.target as HTMLInputElement, k = s.dataset.msSw;
    if (k === 'gmute') { globalSeen.mute(s.checked); drawList(); }
    if (k === 'mute') void arrange(curRow(), s.checked ? 'mute' : 'unmute', { muted: s.checked });
    if (k === 'pin') void arrange(curRow(), s.checked ? 'pin' : 'unpin', { pinned: s.checked }).then((ok) => { if (!ok) s.checked = !s.checked; });
  });

  /* ================= writing to someone new, and sharing ================= */
  const newIn = newDlg.querySelector<HTMLInputElement>('input')!, newOut = newDlg.querySelector<HTMLElement>('[data-ms-people]')!;
  let nAsk = 0, nWait = 0;
  async function people(q: string) {
    const n = ++nAsk;
    if (!newOut.childElementCount) newOut.innerHTML = '<ul class="ms-list">' + rowsSkeleton(5) + '</ul>';
    try {
      const r = await net.find(q);
      if (n !== nAsk) return;
      const list = [...r.rows.filter((x) => x.kind === 'dm' && x.handle).map((x) => ({ handle: x.handle, name: x.name, photo: x.photo, pid: x.pid, city: null, verified: x.verified, connected: true })), ...r.people];
      newOut.innerHTML = list.length ? (q ? '' : '<h3 class="ms-sec">Your connections</h3>') + '<ul class="ms-list">' + list.map((p) => '<li class="ms-li">' + personRow(p) + '</li>').join('') + '</ul>'
        : q ? stateHtml({ title: 'No one by that name', text: 'Try their @username.' }) : stateHtml({ title: 'No connections yet', text: 'Connect with someone and you can write to each other.', act: '<a class="btn-app btn-app--ghost btn-app--sm" href="/network">Find people</a>' });
    } catch { if (n === nAsk) newOut.innerHTML = stateHtml({ title: 'That didn’t load', text: 'Check your connection and try again.' }); }
  }
  newIn.addEventListener('input', () => { clearTimeout(nWait); nWait = window.setTimeout(() => void people(newIn.value.trim()), 180); });
  const compose = () => { newIn.value = ''; newOut.replaceChildren(); openSheet(newDlg); newIn.focus(); void people(''); };
  async function writeTo(handle: string, btn: HTMLElement) {
    btn.setAttribute('data-busy', '');
    const r = await guard(() => net.open(handle));
    btn.removeAttribute('data-busy');
    if (!r) return;
    closeSheet(newDlg);
    if (findEl.value) { findEl.value = ''; void search(''); }
    go('/messages/' + encodeURIComponent(r.id));
  }

  async function openShare() {
    const c = cur; if (!c || c.ref.kind === 'global') return;
    const box = shareDlg.querySelector<HTMLElement>('[data-ms-shares]')!;
    box.innerHTML = '<ul class="ms-list">' + rowsSkeleton(4) + '</ul>';
    openSheet(shareDlg);
    try {
      const s = await net.shares(c.ref);
      const part = (h: string, list: Share[]) => (list.length ? '<h3 class="ms-sec">' + h + '</h3><ul class="ms-list">' + list.map((x) => '<li class="ms-li"><button class="ms-row ms-row--share" type="button" data-share="' + esc(x.kind + ':' + x.id) + '"' + (x.closed ? ' disabled title="' + esc(x.closed) + '"' : '') + '><span class="ms-card__pic' + (x.cover || x.kind === 'session' ? '' : ' st-blank') + '">' + (x.kind === 'session' ? IC.session : x.cover ? '<img src="' + esc(x.cover) + '" alt="" loading="lazy" />' : '') + '</span><span class="ms-row__w"><span class="ms-row__t"><b class="ms-name">' + esc(x.title) + '</b></span><span class="ms-row__p">' + esc(x.sub) + '</span></span></button></li>').join('') + '</ul>' : '');
      box.innerHTML = part('Sessions', s.sessions) + part('Sounds', s.sounds) + part('Releases', s.releases) || stateHtml({ title: 'Nothing to share yet', text: 'Your sounds, releases and open Sessions show up here.', act: '<a class="btn-app btn-app--ghost btn-app--sm" href="/sounds/new">Upload a sound</a>' });
      box.onclick = (e) => {
        const b = (e.target as Element).closest<HTMLButtonElement>('[data-share]');
        if (!b || b.disabled) return;
        const x = [...s.sessions, ...s.sounds, ...s.releases].find((y) => y.kind + ':' + y.id === b.dataset.share)!;
        closeSheet(shareDlg); void shareItem(c, x);
      };
    } catch (e) { box.innerHTML = stateHtml({ title: 'That didn’t load', text: (e as Error).message }); }
  }
  async function shareItem(c: Open, x: Share) {
    if (x.kind === 'session') { await invite(c, x.id); return; }
    const m: LiveMsg = { id: 0, cid: newCid(), body: location.origin + x.href, at: Date.now(), mine: true, state: 'sending', card: { kind: x.kind, href: x.href, title: x.title, sub: x.sub, cover: x.cover } };
    c.msgs.push(m); stick = true; if (cur === c) drawThread();
    await deliver(c, m);
  }
  /** Into a Session through the Session system: its own invitation, and its card in the conversation. */
  async function invite(c: Open, sessionId: string) {
    const r = await guard(() => (c.ref.kind === 'grp' ? net.post('/api/group-chat/' + encodeURIComponent(c.ref.id), { sessionId, cid: newCid() }) : net.act(c.ref, 'invite', { sessionId, cid: newCid() })));
    if (r) { stick = true; void pull(); void load('all'); }
  }
  async function sessionMenu(btn: HTMLElement) {
    const c = cur!, d = c.data as DmData, first = d.with.name.split(' ')[0];
    btn.setAttribute('data-busy', '');
    const s = await net.shares(c.ref).catch(() => null);
    btn.removeAttribute('data-busy');
    if (cur !== c) return;
    openMenu(btn, [...(s?.sessions ?? []).slice(0, 4).map((x) => ({ label: 'Invite to ' + x.title + (x.sub === 'Live now' ? ' (live)' : ''), run: () => invite(c, x.id) })),
      { label: 'Start a Session with ' + first, run: () => leave('/sessions/new?with=' + encodeURIComponent(d.with.handle) + '&thread=' + encodeURIComponent(d.id)) },]);
  }

  /* ================= sound ================= */
  type Track = { src: string; title: string; by: string; cover: string; href: string; ms: number };
  type State = { src: string; playing: boolean; loading: boolean; t: number; d: number };
  const player = () => (window as unknown as { opusPlayer?: { toggle(t: Track): void; play(t: Track): void; seek(f: number): void; state(): State } }).opusPlayer;
  const trackOf = (el: HTMLElement): Track => ({ src: el.dataset.snd!, title: el.dataset.title ?? '', by: el.dataset.by ?? '', cover: el.dataset.cover ?? '', href: el.dataset.href ?? '', ms: Number(el.dataset.ms) || 0 });
  const mmss = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  function paintSound(s = player()?.state()) {
    msgsEl.querySelectorAll<HTMLElement>('[data-snd]').forEach((el) => {
      const mine = !!s?.src && s.src === el.dataset.snd, f = mine && s!.d ? Math.min(1, s!.t / s!.d) : 0;
      el.dataset.state = mine ? (s!.playing ? 'playing' : 'paused') : 'idle';
      const on = el.querySelector<HTMLElement>('.ms-wave__on'), tm = el.querySelector<HTMLElement>('[data-snd-time]');
      if (on) on.style.clipPath = 'inset(0 ' + (100 - f * 100).toFixed(2) + '% 0 0)';
      if (tm) tm.textContent = mmss(mine && s!.t > 0 ? s!.t : (Number(el.dataset.ms) || 0) / 1000);
      el.querySelector('[data-snd-play]')?.setAttribute('aria-label', (mine && s!.playing ? 'Pause ' : 'Play ') + el.dataset.title);
    });
  }
  window.addEventListener('opus:player', (e) => paintSound((e as CustomEvent<State>).detail), off);

  /* ================= one place for every press ================= */
  const msgOf = (el: Element | null) => { const k = el?.closest<HTMLElement>('.ms-i')?.dataset.k; return cur?.msgs.find((m) => (m.cid ?? String(m.id)) === k); };
  root.addEventListener('click', (e) => {
    const t = e.target as Element, hit = <T extends HTMLElement>(s: string) => t.closest<T>(s);
    let b: HTMLElement | null;
    if ((b = hit('[data-row-menu]'))) { const r = rowOf(b.dataset.rowMenu!); if (r) rowMenu(r, b, b); return; }
    if ((b = hit('[data-message-handle]'))) { e.preventDefault(); e.stopPropagation(); void writeTo(b.dataset.messageHandle!, b); return; }
    const a = hit<HTMLAnchorElement>('a[href]');
    if (a && !e.defaultPrevented && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0 && a.origin === location.origin && parsePlace(a.pathname) && !a.target) { e.preventDefault(); go(a.pathname); return; }
    if (hit('[data-ms-back]')) return back();
    if (hit('[data-ms-compose]')) return compose();
    if ((b = hit('[data-ms-opts]'))) { const btn = b; openMenu(btn, [
      { label: filter === 'archived' ? 'Back to messages' : 'Archived', run: () => setFilter(filter === 'archived' ? 'all' : 'archived') },
      plus && { label: 'Take message requests', on: takes, run: async () => { if (await guard(() => net.post('/api/messages', { requests: !takes })) !== null) { takes = !takes; say(takes ? 'People you’re not connected with can write to you once' : 'Only your connections can write to you'); } } },
      { label: 'Connections', line: true, run: () => leave('/network') },
    ].filter((x) => x && (plus || x.label !== 'Archived'))); return; }
    if ((b = hit('[data-ms-tab], [data-ms-all]'))) { const f = (b.dataset.msTab ?? 'all') as Filter; if (f === filter) { scroller.scrollTo({ top: 0, behavior: glide() }); return; } if (!cur) history.replaceState(history.state, '', (f === 'requests' ? '/messages/requests' : '/messages') + (net.sample ? location.search : '')); setFilter(f); return; }
    if (hit('[data-ms-reload]')) { lists[filter].failed = false; void load(filter); return; }
    if (hit('[data-ms-again]')) { void search(findEl.value.trim()); return; }
    if (hit('[data-ms-clear]')) { findEl.value = ''; void search(''); findEl.focus(); return; }
    if (hit('[data-ms-retry]') && cur) { cur.state = 'loading'; drawThread(); if (cur.key === 'global') store.loadGlobal().then(syncGlobal, () => { if (cur) { cur.state = 'failed'; drawThread(); } }); else void pull(true); return; }
    if (hit('[data-ms-top-retry]')) { void older(); return; }
    if (hit('[data-ms-out]')) { document.querySelector<HTMLElement>('[data-mtop-back]')?.click(); return; }
    if (hit('[data-ms-down]')) { toEnd(true); return; }
    if (hit('[data-ms-infobtn]')) { toggleInfo(); return; }
    if ((b = hit('[data-ms-session]'))) { void sessionMenu(b); return; }
    if (hit('[data-ms-plus]')) { void openShare(); return; }
    if (hit('[data-ms-unquote]') && cur) { cur.reply = null; drawFoot(); input.focus(); return; }
    const d = cur?.data?.kind === 'dm' ? cur.data : null;
    if ((b = hit('[data-ms-reqmore]')) && d && cur) { reqMenu(cur, d, b); return; }
    if (hit('[data-ms-conn]') && cur) { void relate(cur, 'accept'); return; }
    if ((b = hit('[data-ms-rel]')) && cur) { void relate(cur, b.dataset.msRel as 'follow'); return; }
    if (hit('[data-ms-block]') && d) { void blockPerson(d.with.handle, d.with.name, cur!.key); return; }
    if (hit('[data-ms-delete]') && cur) { void removeRow(curRow()); return; }
    if ((b = hit('[data-ms-accept], [data-ms-decline]')) && d && cur) {
      const c = cur, yes = b.hasAttribute('data-ms-accept'); b.setAttribute('data-busy', '');
      void guard(() => net.act(c.ref, yes ? 'accept' : 'decline')).then((r) => {
        b!.removeAttribute('data-busy');
        if (r === null) return;
        lists.requests.rows.delete(c.key); counts.requests = Math.max(0, counts.requests - 1); store.refreshCounts();
        if (yes) { d.request = null; d.canSend = true; filter = 'all'; void load('all'); void pull(); history.replaceState(history.state, '', threadPath(c.ref) + (net.sample ? location.search : '')); } else { say('Request declined'); gone(c.key); }
      });
      return;
    }
    // inside a message
    const m = msgOf(t);
    if (!m) return;
    if ((b = hit('[data-msg-menu]'))) { msgMenu(m, b.closest<HTMLElement>('.ms-m')!, b, b); return; }
    if ((b = hit('[data-react]'))) { if (canPlus()) void reactTo(m, b.dataset.react!); return; }
    if (hit('[data-retry]') && cur) { const c = cur; m.state = 'sending'; drawThread(); void deliver(c, m); return; }
    if (hit('[data-drop]') && cur) { cur.msgs = cur.msgs.filter((x) => x !== m); drawThread(); return; }
    if ((b = hit('[data-jump]'))) { const to = msgsEl.querySelector<HTMLElement>('[data-k="' + CSS.escape(b.dataset.jump!) + '"]') ?? [...msgsEl.children].find((x) => cur?.msgs.find((y) => y.id === Number(b!.dataset.jump))?.cid === (x as HTMLElement).dataset.k) as HTMLElement | undefined; if (to) { to.scrollIntoView({ block: 'center', behavior: glide() }); to.classList.add('is-hit'); setTimeout(() => to.classList.remove('is-hit'), 1200); } else say('That message is further back.'); return; }
    if ((b = hit('[data-rsvp]')) && cur && m.ask) { const c = cur, v = m.ask.my === b.dataset.rsvp ? null : b.dataset.rsvp; void guard(() => net.act(c.ref, 'rsvp', { messageId: m.id, status: v })).then((r) => { const x = r as { going?: number; myRsvp?: 'going' | 'no' | null } | null; if (x && m.ask) { m.ask.going = x.going ?? m.ask.going; m.ask.my = x.myRsvp ?? null; if (cur === c) drawThread(); } }); return; }
    const snd = hit('[data-snd]');
    if (snd && hit('[data-snd-play]')) { player()?.toggle(trackOf(snd)); return; }
    if (snd && (b = hit('[data-snd-seek]'))) { const r = b.getBoundingClientRect(), f = (e.clientX - r.left) / r.width, p = player(); if (!p) return; if (p.state().src !== snd.dataset.snd) p.play(trackOf(snd)); const s = () => p.seek(f); if (p.state().d) s(); else setTimeout(s, 400); }
  });
  // Right-click with a mouse, press and hold with a finger: the same menus as the "···" buttons.
  const contextAt = (t: Element, x: number, y: number): boolean => {
    if (t.closest('a:not(.ms-row), textarea, input, [data-snd]')) return false;
    const li = t.closest<HTMLElement>('.ms-li')?.querySelector<HTMLElement>('[data-row-menu]'), r = li && rowOf(li.dataset.rowMenu!);
    if (r) { rowMenu(r, { x, y }, li!); return true; }
    const m = msgOf(t), el = t.closest<HTMLElement>('.ms-m');
    if (m && el && m.id && !m.removed && !m.state && t.closest('.ms-m__s')) { msgMenu(m, el, { x, y }, el.querySelector<HTMLElement>('[data-msg-menu]')); return true; }
    return false;
  };
  root.addEventListener('contextmenu', (e) => { if (!touch.matches && !getSelection()?.toString() && contextAt(e.target as Element, e.clientX, e.clientY)) e.preventDefault(); else if (touch.matches && (e.target as Element).closest('.ms-li, .ms-m__s')) e.preventDefault(); });
  let hold = 0, held = false, hx = 0, hy = 0;
  root.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; held = false; hx = e.clientX; hy = e.clientY; clearTimeout(hold); hold = window.setTimeout(() => { held = contextAt(e.target as Element, hx, hy); }, 420); });
  root.addEventListener('pointermove', (e) => { if (Math.abs(e.clientX - hx) + Math.abs(e.clientY - hy) > 10) clearTimeout(hold); });
  for (const n of ['pointerup', 'pointercancel'] as const) root.addEventListener(n, () => clearTimeout(hold));
  root.addEventListener('click', (e) => { if (held) { held = false; e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  root.addEventListener('keydown', (e) => {
    const row = (e.target as Element).closest<HTMLElement>('.ms-row');
    if (row && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      const all = [...root.querySelectorAll<HTMLElement>(root.hasAttribute('data-finding') ? '[data-ms-found] .ms-row' : '[data-ms-list] .ms-row')], to = all[all.indexOf(row) + (e.key === 'ArrowDown' ? 1 : -1)];
      e.preventDefault(); (to ?? (e.key === 'ArrowUp' ? findEl : row)).focus();
    }
    if ((e.target as Element).closest('[data-snd-seek]') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      const snd = (e.target as Element).closest<HTMLElement>('[data-snd]'), p = player(), s = p?.state();
      if (snd && p && s && s.src === snd.dataset.snd && s.d) { e.preventDefault(); p.seek(Math.max(0, Math.min(1, (s.t + (e.key === 'ArrowRight' ? 5 : -5)) / s.d))); }
      return;
    }
    const tab = (e.target as Element).closest<HTMLElement>('[data-ms-tab]');
    if (tab && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) { const all = [...root.querySelectorAll<HTMLElement>('[data-ms-tab]')], n = all[(all.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length]; n.click(); n.focus(); }
    if (e.key === 'Escape' && !info.hidden && !e.defaultPrevented) { e.preventDefault(); toggleInfo(false); }
  });

  /* ================= keeping up ================= */
  let queue = 0;
  const lineOf = linkLine($('[data-ms-offline]'), ctl.signal);
  const soonRefresh = () => { clearTimeout(queue); queue = window.setTimeout(refresh, 200); };
  if (!net.sample) {
    const subs = [
      store.on('dm', ({ id }) => { if (!visible()) { stale = true; return; } if (cur?.ref.kind === 'dm' && (!id || id === cur.ref.id) && cur.state === 'ready') void pull(); soonRefresh(); }),
      store.on('grp', ({ id }) => { if (!visible()) { stale = true; return; } if (cur?.ref.kind === 'grp' && (!id || id === cur.ref.id) && cur.state === 'ready') void pull(); soonRefresh(); }),
      store.on('global', () => { if (cur?.key === 'global') syncGlobal(); else drawList(); }),
      store.on('me', () => { if (cur?.key === 'global') syncGlobal(); }),
      store.on('link', (l) => { if (l.up || wasUp) lineOf(l); wasUp ||= l.up; }),
    ];
    ctl.signal.addEventListener('abort', () => subs.forEach((f) => f()));
    if (!store.st.globalReady) void store.loadGlobal().catch(() => undefined);
  }
  let wasUp = store.st.up;
  document.addEventListener('visibilitychange', () => { if (visible() && stale && !net.sample) { stale = false; if (cur) void pull(); soonRefresh(); if (cur?.key === 'global') syncGlobal(); } }, off);
  const unTick = store.on('tick', () => paintSend());
  const second = window.setInterval(() => { if (cur?.key === 'global' && sendBtn.classList.contains('is-wait')) paintSend(); }, 500);
  const minute = window.setInterval(() => { const t = Date.now(); root.querySelectorAll<HTMLElement>('.ms-row time[data-at]').forEach((x) => { const v = stamp(Number(x.dataset.at), t); if (x.textContent !== v) x.textContent = v; }); }, 30_000);
  async function presence() {
    if (net.sample || !visible()) return;
    try {
      const r = await fetch('/api/presence?chat=1', { credentials: 'same-origin' }).then((x) => (x.ok ? x.json() : null)) as { chat?: string; here?: Record<string, string>; me?: { hosting: string | null } } | null;
      if (!r || ctl.signal.aborted) return;
      here = r.here ?? {}; hosting = r.me?.hosting ?? null; void hosting;
      const box = $('[data-ms-online]'), ul = box.querySelector('ul')!;
      if (ul.innerHTML !== r.chat) ul.innerHTML = r.chat ?? '';
      box.hidden = !r.chat;
      if (cur?.data) drawHead();
    } catch { /* the next minute will do */ }
  }
  const everyMinute = window.setInterval(presence, 60_000);

  log.addEventListener('scroll', () => { stick = atEnd(); if (stick) unseen = 0; paintDown(); if (log.scrollTop < 320) void older(); }, { passive: true });
  // A picture that loads, the keyboard, a taller composer: whoever was at the end stays at the end.
  const ro = new ResizeObserver(() => { if (stick && cur) log.scrollTop = log.scrollHeight; });
  ro.observe(log); ro.observe(msgsEl); ro.observe(foot);

  // The phone's keyboard shrinks what is visible, not the page: the screen is given the visible height.
  const vv = window.visualViewport;
  const fit = () => { if (!vv || !phone.matches) { root.style.removeProperty('--ms-h'); root.style.removeProperty('--ms-y'); return; } const kb = innerHeight - vv.height > 120; root.toggleAttribute('data-kb', kb); if (kb) { root.style.setProperty('--ms-h', vv.height + 'px'); root.style.setProperty('--ms-y', vv.offsetTop + 'px'); } else { root.style.removeProperty('--ms-h'); root.style.removeProperty('--ms-y'); } };
  vv?.addEventListener('resize', fit, off); vv?.addEventListener('scroll', fit, off); phone.addEventListener('change', fit, off);

  window.addEventListener('popstate', () => { const p = parsePlace(location.pathname); if (p && root.isConnected) show(p, phone.matches && !pressed); }, off);
  // A door to Messages outside this page's own element (the side bar) moves within it, not to a fresh copy.
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="/messages"]');
    if (!a || root.contains(a) || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (go(a.getAttribute('href')!)) e.preventDefault();
  }, off);
  store.route = (href) => (root.isConnected ? go(href) : false);
  window.addEventListener('opus:going', () => { ctl.abort(); unTick(); store.route = null; clearInterval(second); clearInterval(minute); clearInterval(everyMinute); ro.disconnect(); seeOlder.disconnect(); }, { once: true });

  /* ================= start ================= */
  let watching = false;
  // A notification or an email about a person can lead straight to them (`?to=<handle>`).
  const to = new URLSearchParams(location.search).get('to');
  if (to && !init.sample) { history.replaceState(history.state, '', location.pathname); void messageMember(to); }
  watchLive(() => { watching = true; if (root.isConnected) decorate(root); });
  if (init.inbox) fill(init.place.view === 'requests' ? 'requests' : 'all', init.inbox, true);
  if (init.place.view === 'requests') filter = 'requests';
  show(init.place, true);
  if (!init.inbox || init.sample) void load(filter);
}
export type { Who };
