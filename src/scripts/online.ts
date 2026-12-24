/**
 * Online in the browser (Bogo 2026-12-23): the row on Home, the list in Connections, the card for one person, and the
 * member's own status. One card and one status sheet per page (OnlineRow.astro / OnlineKit). Pressing a face opens the
 * card where you are: nothing navigates, nothing scrolls, and whatever is playing keeps playing.
 * The row refreshes once a minute while it is in view (never hidden, never while the finger or the card is on it).
 */
import { esc } from '@/lib/html';
import { DURATIONS, REFRESH_MS, endsIn, isAuto, statusLabel, type StatusDoc } from '@/lib/online';
import type { CardData } from '@/lib/online-html';
import { SEAL_SVG } from '@/lib/person';
import { SHARE_KEY, STATUS_KEY, STUDIO_KEY } from './presence-beat';

type W = Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; opusPlayer?: { play(t: NonNullable<CardData['listen']>): void } };
const w = window as W;
const toast = (t: string, error = false) => w.opusToast?.(t, error ? { error: true } : undefined);
const keep = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };
interface Me { status: StatusDoc | null; invisible: boolean; shareListening: boolean; hosting: string | null; studio?: 'off' | 'on' | 'app' | null }
interface Answer { total: number; row: string; list?: string; me: Me }
const cssUrl = (u: string) => u.replace(/["\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16));
const say = async (body: unknown) => {
  const r = await fetch('/api/presence', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return true;
  toast(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t save. Try again.', true);
  return false;
};

function cardHtml(d: CardData): string {
  const ex = d.sample ? ' data-on-example' : '';
  const btn = (a: string, cls: string): string => {
    if (d.sample) return `<button class="btn-app ${cls}" type="button"${ex}>${a === 'join' ? 'Join session' : a === 'listen' ? 'Listen' : a === 'message' ? 'Message' : a === 'invite' ? 'Invite to session' : 'View profile'}</button>`;
    if (a === 'join') return `<a class="btn-app ${cls}" href="/sessions/${esc(d.session)}">Join session</a>`;
    if (a === 'listen') return `<button class="btn-app ${cls}" type="button" data-on-listen>Listen</button>`;
    if (a === 'message') return `<button class="btn-app ${cls}" type="button" data-message-handle="${esc(d.handle)}" data-on-close>Message</button>`;
    if (a === 'invite') return `<button class="btn-app ${cls}" type="button" data-on-invite>Invite to session</button>`;
    return `<a class="btn-app ${cls}" href="/${esc(d.handle)}">View profile</a>`;
  };
  // One filled action: what they are doing (join, listen), else Message. The rest stand under it as equals.
  const [first, ...rest] = d.acts;
  return `<div class="on-card__top"><span class="on-card__pic" data-state="${esc(d.state)}"><span class="person__pic${d.photo ? '' : ' st-blank'}"${d.photo ? ` style="background-image:url(&quot;${esc(cssUrl(d.photo))}&quot;)"` : ''}></span></span>` +
    `<span class="on-card__t"><b><span>${esc(d.name)}</span>${d.verified ? SEAL_SVG : ''}</b><small>${esc(d.line)}</small>${d.sub ? `<small>${esc(d.sub)}</small>` : ''}</span></div>` +
    `<div class="on-card__acts">${btn(first!, 'btn-app--block')}<div class="on-card__row">${rest.map((a) => btn(a, 'btn-app--ghost')).join('')}</div></div>`;
}

export function initOnline() {
  const roots = document.querySelectorAll<HTMLElement>('[data-online], [data-online-people]');
  const pop = document.querySelector<HTMLElement>('[data-online-pop]'), sheet = document.querySelector<HTMLDialogElement>('#on-card'), body = document.querySelector<HTMLElement>('[data-online-card]');
  if (!roots.length || !pop || !sheet || !body) return;
  const row = document.querySelector<HTMLElement>('[data-online]'), list = row?.querySelector<HTMLElement>('[data-online-list]') ?? null;
  const people = document.querySelector<HTMLElement>('[data-online-people]');
  const example = [...roots].some((r) => r.hasAttribute('data-example'));
  const phone = window.matchMedia('(max-width: 960px)');
  let card: CardData | null = null, opener: HTMLElement | null = null, hosting = row?.dataset.hosting ?? people?.dataset.hosting ?? '';

  /* ---------- the card ---------- */
  const close = () => { if (sheet.open) sheet.querySelector<HTMLElement>('[data-sheet-close]')?.click(); if (pop.matches(':popover-open')) pop.hidePopover(); };
  const openCard = (b: HTMLElement) => {
    card = JSON.parse(b.dataset.onPerson!) as CardData; opener = b;
    if (phone.matches) { body.innerHTML = cardHtml(card); sheet.setAttribute('aria-label', card.name); sheet.showModal(); return; }
    pop.innerHTML = cardHtml(card); pop.setAttribute('aria-label', card.name);
    pop.showPopover();
    const f = (b.querySelector('.on-p__pic') ?? b).getBoundingClientRect(), width = pop.offsetWidth, height = pop.offsetHeight;
    const left = Math.max(12, Math.min(innerWidth - width - 12, f.left + f.width / 2 - width / 2));
    const under = b.getBoundingClientRect().bottom + 8, top = under + height > innerHeight - 12 ? Math.max(12, f.top - height - 10) : under;
    pop.style.left = left + 'px'; pop.style.top = top + 'px';
    pop.style.setProperty('--on-ox', (f.left + f.width / 2 - left) + 'px');
    pop.querySelector<HTMLElement>('a, button')?.focus({ preventScroll: true });
  };
  // Leaving the card gives the focus back to the face it came from, unless the press went somewhere else.
  pop.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState === 'closed' && pop.contains(document.activeElement)) opener?.focus({ preventScroll: true });
  });
  const listen = (d: CardData) => { if (d.listen?.src) w.opusPlayer?.play(d.listen); };
  const onClick = async (e: Event) => {
    const t = e.target as HTMLElement;
    if (t.closest('[data-sheet-open="on-status"]')) { fill(); return; }
    const act = t.closest<HTMLElement>('[data-on-example], [data-on-listen], [data-on-invite], [data-on-close]');
    if (act) {
      if (act.hasAttribute('data-on-example')) { toast('This is an example person.'); return; }
      const d = act.closest('.on-li') ? (JSON.parse(act.closest('.on-li')!.querySelector<HTMLElement>('[data-on-person]')!.dataset.onPerson!) as CardData) : card;
      if (!d) return;
      if (act.hasAttribute('data-on-listen')) { listen(d); close(); return; }
      if (act.hasAttribute('data-on-close')) { close(); return; }
      act.setAttribute('data-busy', '');
      const r = await fetch('/api/sessions/' + encodeURIComponent(hosting), { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'invite', userId: d.handle }) }).catch(() => null);
      act.removeAttribute('data-busy');
      if (r?.ok) { close(); toast('Invited ' + d.name); } else toast(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'The invitation didn’t go through.', true);
      return;
    }
    const b = t.closest<HTMLElement>('[data-on-person]');
    if (b) openCard(b);
  };
  roots.forEach((r) => r.addEventListener('click', onClick));
  pop.addEventListener('click', onClick); sheet.addEventListener('click', onClick);

  /* ---------- the row: its ends and its arrows ---------- */
  const edges = () => {
    if (!list) return;
    const l = list.scrollLeft > 4, r = list.scrollLeft < list.scrollWidth - list.clientWidth - 4;
    list.parentElement!.dataset.more = [l && 'l', r && 'r'].filter(Boolean).join(' ');
  };
  list?.addEventListener('scroll', edges, { passive: true });
  if (list) new ResizeObserver(edges).observe(list);
  // The arrows move by what is in view, less one person, so nobody is skipped.
  row?.querySelectorAll<HTMLElement>('[data-online-go]').forEach((b) => b.addEventListener('click', () => {
    if (!list) return;
    const still = document.documentElement.dataset.motion === 'off' || document.documentElement.dataset.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
    const step = list.clientWidth - (list.firstElementChild?.clientWidth ?? 0);
    list.scrollBy({ left: b.dataset.onlineGo === 'l' ? -step : step, behavior: still ? 'auto' : 'smooth' });
  }));

  /* ---------- your status ---------- */
  const st = document.querySelector<HTMLDialogElement>('#on-status'), form = st?.querySelector<HTMLFormElement>('[data-online-form]');
  let me: Me | null = null;
  const known = (m: Me) => {
    me = m; hosting = m.hosting ?? '';
    // An automatic status is kept alive by its own check, never by the page pretending a chosen one is running.
    keep(STATUS_KEY, m.status && !isAuto(m.status) && !m.invisible ? String(m.status.until) : ''); keep(SHARE_KEY, m.shareListening ? '1' : '');
    if (m.studio !== undefined) keep(STUDIO_KEY, m.studio === 'on' || m.studio === 'app' ? '1' : '');
  };
  const field = <T extends HTMLElement>(s: string) => st?.querySelector<T>(s) ?? null;
  const kind = () => (form?.elements.namedItem('kind') as RadioNodeList | null)?.value ?? '';
  const shape = () => {
    const k = kind(), custom = field('[data-online-custom]'), dur = field('[data-online-for]'), save = field<HTMLButtonElement>('[data-online-save]');
    if (custom) custom.hidden = k !== 'custom';
    if (dur) dur.hidden = !k;
    if (save) save.disabled = !k;
  };
  const fill = () => {
    if (!form || !me) return;
    const auto = isAuto(me.status);
    form.querySelectorAll<HTMLInputElement>('[name="kind"]').forEach((r) => { r.checked = r.value === me!.status?.k; });
    const text = form.elements.namedItem('text') as HTMLInputElement | null; if (text) text.value = auto ? '' : me.status?.t ?? '';
    const stu = form.elements.namedItem('studio') as HTMLInputElement | null, app = form.elements.namedItem('studioApp') as HTMLInputElement | null;
    if (stu && me.studio) { stu.checked = me.studio !== 'off'; if (app) app.checked = me.studio === 'app'; const li = field('[data-online-studio-app]'); if (li) li.hidden = me.studio === 'off'; }
    const inv = form.elements.namedItem('invisible') as HTMLInputElement | null; if (inv) inv.checked = me.invisible;
    const share = form.elements.namedItem('shareListening') as HTMLInputElement | null; if (share) share.checked = me.shareListening;
    const cur = field('[data-online-current]'), clear = field('[data-online-clear]');
    if (cur) { cur.hidden = !me.status; cur.textContent = !me.status ? '' : auto ? statusLabel(me.status) + ', set by Opus. Pick anything above to say something else.' : statusLabel(me.status) + ' clears in ' + endsIn(me.status.until, Date.now()) + '.'; }
    if (clear) clear.hidden = !me.status || auto;
    shape();
  };
  const shut = () => field('[data-sheet-close]')?.click();
  form?.addEventListener('submit', (e) => { e.preventDefault(); field<HTMLButtonElement>('[data-online-save]')?.click(); });
  form?.addEventListener('change', async (e) => {
    const i = e.target as HTMLInputElement;
    if (i.name === 'studio' || i.name === 'studioApp') {
      const on = (form.elements.namedItem('studio') as HTMLInputElement).checked, app = form.elements.namedItem('studioApp') as HTMLInputElement | null;
      const want = !on ? 'off' : app?.checked ? 'app' : 'on';
      const ok = await say({ studio: want });
      if (!ok) { i.checked = !i.checked; return; }
      if (me) me.studio = want;
      if (app && want !== 'app') app.checked = false;
      const li = field('[data-online-studio-app]'); if (li) li.hidden = want === 'off';
      keep(STUDIO_KEY, want === 'off' ? '' : '1');
      // Ask Discord now, then show what came back.
      window.dispatchEvent(new Event('opus:studio'));
      await refresh(true);
      return;
    }
    if (i.name === 'invisible' || i.name === 'shareListening') {
      // A switch acts at once; if the server refuses, it goes back to what is true.
      const ok = await say({ [i.name]: i.checked });
      if (!ok) i.checked = !i.checked; else await refresh(true);
      return;
    }
    shape();
    if (i.name === 'kind' && i.value === 'custom') (form.elements.namedItem('text') as HTMLInputElement).focus();
  });
  field('[data-online-save]')?.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLElement, k = kind();
    if (!form || !k) return;
    const d = DURATIONS.find((x) => x.key === (form.elements.namedItem('mins') as RadioNodeList).value)!;
    const mid = new Date(); mid.setHours(24, 0, 0, 0);
    b.setAttribute('data-busy', '');
    const ok = await say({ status: { kind: k, text: (form.elements.namedItem('text') as HTMLInputElement).value, mins: d.mins || Math.ceil((mid.getTime() - Date.now()) / 60_000) } });
    b.removeAttribute('data-busy');
    if (ok) { shut(); await refresh(true); }
  });
  field('[data-online-clear]')?.addEventListener('click', async () => { if (await say({ status: null })) { shut(); await refresh(true); } });

  /* ---------- staying true ---------- */
  let last = '', at = Date.now();
  async function refresh(force = false) {
    const root = row ?? people;
    if (!root?.isConnected || (!force && (document.hidden || pop!.matches(':popover-open') || sheet!.open || st?.open))) return;
    const r = await fetch('/api/presence' + (people ? '?list' : ''), { credentials: 'same-origin' }).catch(() => null);
    if (!r?.ok || !root.isConnected) return;
    const a = (await r.json()) as Answer;
    at = Date.now(); known(a.me); if (!st?.open) fill();
    // The preview's example people stay; only the member's own picture is real there.
    const mine = document.createElement('ul'); mine.innerHTML = a.row;
    if (example) { if (list && mine.firstElementChild) list.firstElementChild?.replaceWith(mine.firstElementChild); return; }
    if (list && a.row !== last) {
      const x = list.scrollLeft, had = list.contains(document.activeElement);
      const i = had ? [...list.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
      list.innerHTML = a.row; list.scrollLeft = x; last = a.row; edges();
      if (i >= 0) list.querySelectorAll<HTMLElement>('button')[i]?.focus({ preventScroll: true });
    }
    const n = row?.querySelector<HTMLElement>('[data-online-n]'), all = row?.querySelector<HTMLElement>('[data-online-all]');
    if (n) { n.textContent = String(a.total); n.hidden = !a.total; }
    if (all) all.hidden = !a.total;
    if (people) window.dispatchEvent(new CustomEvent('opus:online-list', { detail: { html: a.list ?? '', total: a.total } }));
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - at > REFRESH_MS) void refresh(); });
  setInterval(() => void refresh(), REFRESH_MS);
  // Automatic status just changed (src/scripts/presence-beat.ts).
  window.addEventListener('opus:studio-said', () => { if (!pop!.matches(':popover-open') && !sheet!.open) void refresh(true); });
  const first = document.querySelector<HTMLElement>('[data-online-me]')?.dataset.onlineMe;
  if (first) { known(JSON.parse(first) as Me); fill(); }
  shape(); edges();
}
