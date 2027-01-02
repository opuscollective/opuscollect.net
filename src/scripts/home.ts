/**
 * Home after its first paint: Continue, people to meet, sounds looking for somebody, paid work, and whoever is waiting for
 * an answer. One request for all of it (/api/home/around). Anything that fails is simply not there; what is being read
 * never moves. Markup: src/lib/home-around.ts.
 */
import { continueHtml, fresh, meetRowHtml, offersHtml, pickContinue, soundsHtml, type AroundOffer, type AroundSound, type ContinueItem, type MeetPerson } from '@/lib/home-around';
import { draft } from './interact/drafts';
import { leave } from './interact/leave';
import { heldFile } from './hand-off';
import { forgetLast, lastPlayed } from './resume';
import { still } from './live-row';
import { toast } from './ui';

type Track = { src: string; title: string; by: string; cover: string; href: string; ms: number };
type W = Window & { opusPlayer?: { play(t: Track, at?: number): void; toggle(t?: Track): void; state(): { src: string; playing: boolean } }; opusGo?: (h: string) => boolean };
const w = window as W;
interface Around { ok: boolean; can: boolean; meet: MeetPerson[]; sounds: AroundSound[]; offers: AroundOffer[]; go: ContinueItem[] }
interface Ask { n: number; id: string; handle: string; name: string; photo: string | null; message: string }
const DAY = 86_400_000;
const get = async <T,>(u: string): Promise<T | null> => { const r = await fetch(u, { credentials: 'same-origin', signal: AbortSignal.timeout(12_000) }).catch(() => null); return r?.ok ? ((await r.json().catch(() => null)) as T | null) : null; };
const post = async (u: string, body: object) => { const r = await fetch(u, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null); const x = (await r?.json().catch(() => null)) as { error?: string } | null; if (!r?.ok) throw new Error(x?.error ?? 'That didn’t go through. Try again.'); };
const clock = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
/** Who was offered in this tab since it opened: a person is never suggested in two places or again after being asked. */
const asked = new Set<string>();

export function initHome() {
  const root = document.querySelector<HTMLElement>('[data-feed]'), uid = root?.dataset.uid;
  if (!root || !uid || root.dataset.homeOn) return;
  root.dataset.homeOn = '1';
  const here = () => root.isConnected;

  /* ---------- Continue ---------- */
  const conts = [...root.querySelectorAll<HTMLElement>('[data-continue]')], AWAY = 'opus.cont.away.' + uid, COUNT = 'opus.cont.n.' + uid;
  const away = (): string[] => { try { const v = JSON.parse(localStorage.getItem(AWAY) || '[]') as { k: string; at: number }[]; return v.filter((x) => Date.now() - x.at < 30 * DAY).map((x) => x.k); } catch { return []; } };
  let items: ContinueItem[] = [];
  const paintContinue = () => {
    const list = pickContinue(items, away());
    try { localStorage.setItem(COUNT, String(list.length)); } catch { /* private window */ }
    const html = continueHtml(list);
    still(root, () => conts.forEach((c) => { c.innerHTML = html; c.hidden = !list.length; delete c.dataset.hold; }));
    sound();
  };
  /** What only this device knows. */
  async function local(): Promise<ContinueItem[]> {
    const out: ContinueItem[] = [], l = lastPlayed(uid!);
    if (l) {
      // Offered only if this member may still hear it: a byte of it is asked for, never assumed.
      const r = await fetch(l.src, { credentials: 'same-origin', headers: { range: 'bytes=0-0' } }).catch(() => null);
      void r?.body?.cancel().catch(() => undefined);
      if (r?.ok) out.push({ key: 'listen:' + l.src, kind: 'listen', title: l.title, line: [l.by, clock(Math.max(0, l.d - l.t)) + ' left'].filter(Boolean).join(' · '), href: l.href || '/account/world', img: l.cover, at: l.at, f: l.d ? l.t / l.d : 0 });
      else if (r && (r.status === 404 || r.status === 403)) forgetLast(uid!);
    }
    const held = await heldFile(uid!).catch(() => null);
    if (held) out.push({ key: 'recording', kind: 'recording', title: held.name.replace(/\.[a-z0-9]+$/i, '') || 'Recording', line: 'Not uploaded yet', href: '/sounds/new', at: Date.now() });
    const words = draft.get(uid!, 'post').trim();
    if (words) out.push({ key: 'draft:post', kind: 'draft', title: words.slice(0, 80), line: 'Unfinished post', href: '/account/world?do=post', at: Date.now() });
    return out;
  }
  const sound = () => { const s = w.opusPlayer?.state(), l = lastPlayed(uid!); conts.forEach((c) => c.querySelectorAll<HTMLElement>('[data-cont-play]').forEach((a) => { a.dataset.state = s?.playing && l && s.src === l.src ? 'playing' : 'idle'; })); };

  /* ---------- between the posts ---------- */
  const list = () => root.querySelector<HTMLElement>('[data-feed-list][data-tab="for-you"]');
  /** After this many posts, or after the last; never above or inside what is on screen once the member has moved. */
  const between = (after: number, name: string, html: string) => {
    const l = list(); if (!l || !html || l.querySelector(`[data-around="${name}"]`)) return;
    const posts = [...l.children].filter((c) => c.matches('[data-post]')) as HTMLElement[];
    let i = Math.min(after, posts.length) - 1;
    while (i >= 0 && i < posts.length - 1 && !l.hidden && posts[i]!.getBoundingClientRect().bottom < innerHeight) i++;
    const s = document.createElement('section'); s.className = 'hm hm--feed'; s.dataset.around = name; s.innerHTML = html;
    s.setAttribute('aria-label', s.querySelector('h2')?.textContent ?? '');
    still(root, () => { if (posts[i]) posts[i]!.after(s); else l.append(s); });
  };
  const meets = [...root.querySelectorAll<HTMLElement>('[data-around-meet]')];

  async function look() {
    const [a, mine] = await Promise.all([get<Around>('/api/home/around'), local()]);
    if (!here()) return;
    items = [...mine, ...(a?.go ?? [])]; paintContinue();
    const people = a?.ok ? fresh(a.meet, (p) => p.handle, asked) : [];
    meets.forEach((m) => { delete m.dataset.wait; m.innerHTML = meetRowHtml(people.slice(0, m.closest('aside') ? 4 : 10), !!a?.can); m.hidden = !people.length; });
    if (!a) return;
    if (!root!.querySelector('.hm--few')) between(3, 'people', meetRowHtml(people, a.can));
    between(6, 'sounds', soundsHtml(a.sounds));
    between(9, 'offers', offersHtml(a.offers));
  }

  /* ---------- whoever waits for an answer ---------- */
  const mount = root.querySelector<HTMLElement>('[data-ask-mount]');
  let lastAsk = Date.now();
  async function asks() {
    if (!mount || !here() || document.hidden || mount.querySelector('[data-busy]')) return;
    lastAsk = Date.now();
    const r = await get<{ ask: Ask | null }>('/api/home/around?ask'); if (!r || !here()) return;
    const old = mount.querySelector<HTMLElement>('[data-ask]'), x = r.ask;
    if (!x) { if (old) await leave([old]); mount.replaceChildren(); return; }
    if (old?.dataset.ask === x.id) return;
    const tpl = document.createElement('template');
    tpl.innerHTML = '<section class="ha" aria-label="Connection request"><button class="ha__a" type="button"><span class="person__pic" data-pic></span><span class="ha__t"><b></b><span></span></span></button><button class="btn-app btn-app--sm ha__go" type="button" data-ask-yes>Accept</button></section>';
    const s = tpl.content.firstElementChild as HTMLElement, b = s.querySelector<HTMLElement>('.ha__a')!;
    s.dataset.ask = x.id; b.dataset.person = x.handle; b.dataset.name = x.name; if (x.photo) b.dataset.photo = x.photo;
    const { facePic } = await import('@/lib/person'); b.querySelector('[data-pic]')!.outerHTML = facePic(x.photo, '', false, x.name);
    b.querySelector('b')!.textContent = x.name; b.querySelector('.ha__t span')!.textContent = x.message || 'Wants to connect';
    if (x.n > 1) { const a = document.createElement('a'); a.className = 'ha__n'; a.href = '/network?tab=requests'; a.textContent = '+' + (x.n - 1); a.setAttribute('aria-label', x.n - 1 + ' more requests'); b.after(a); }
    still(root!, () => mount.replaceChildren(s));
  }

  root.addEventListener('click', async (e) => {
    const t = e.target as HTMLElement;
    const x = t.closest<HTMLElement>('[data-cont-x]');
    if (x) {
      const k = x.closest<HTMLElement>('[data-cont]')!.dataset.cont!;
      try { localStorage.setItem(AWAY, JSON.stringify([...away().map((v) => ({ k: v, at: Date.now() })), { k, at: Date.now() }].slice(-40))); } catch { /* private window */ }
      if (k.startsWith('listen:')) forgetLast(uid);
      await leave(conts.flatMap((c) => [...c.querySelectorAll<HTMLElement>('[data-cont]')].filter((c2) => c2.dataset.cont === k && c2.offsetParent)));
      paintContinue(); return;
    }
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (t.closest('[data-cont-play]')) { const l = lastPlayed(uid); if (l && w.opusPlayer) { e.preventDefault(); if (w.opusPlayer.state().src === l.src) w.opusPlayer.toggle(); else w.opusPlayer.play(l, l.t); } return; }
    if (t.closest('[data-cont-draft]')) { const door = document.querySelector<HTMLElement>('[data-sheet-open="fd-new"]'); if (door) { e.preventDefault(); door.click(); } return; }
    const p = t.closest<HTMLElement>('[data-around-play]');
    if (p) { w.opusPlayer?.toggle({ src: p.dataset.src!, title: p.dataset.title!, by: p.dataset.by!, cover: p.dataset.cover!, href: p.dataset.href!, ms: Number(p.dataset.ms) || 0 }); return; }
    const m = t.closest<HTMLButtonElement>('[data-meet]');
    if (m) {
      if (m.hasAttribute('data-busy') || m.disabled) return;
      m.setAttribute('data-busy', '');
      try { await post('/api/connections', { to: m.dataset.meet, message: '' }); said(m.dataset.meet!, 'sent'); } catch (err) { toast((err as Error).message, { error: true }); }
      m.removeAttribute('data-busy'); return;
    }
    const yes = t.closest<HTMLButtonElement>('[data-ask-yes]');
    if (yes) {
      const s = yes.closest<HTMLElement>('[data-ask]')!, who = s.querySelector<HTMLElement>('[data-person]')!.dataset.person!;
      if (yes.hasAttribute('data-busy')) return; yes.setAttribute('data-busy', '');
      try {
        await post('/api/connections/' + encodeURIComponent(s.dataset.ask!), { action: 'accept' });
        yes.textContent = 'Connected'; yes.disabled = true; s.dataset.done = ''; said(who, 'connected');
        window.setTimeout(() => { yes.removeAttribute('data-busy'); void asks(); }, 1100);
      } catch (err) { yes.removeAttribute('data-busy'); toast((err as Error).message, { error: true }); void asks(); }
    }
  });
  const said = (handle: string, rel: string) => { window.dispatchEvent(new CustomEvent('opus:rel', { detail: { handle, rel } })); window.dispatchEvent(new Event('opus:me-refresh')); };
  window.addEventListener('opus:rel', (e) => {
    const d = (e as CustomEvent<{ handle: string; rel: string }>).detail; if (!d) return;
    asked.add(d.handle);
    const rows = [...root.querySelectorAll<HTMLElement>(`[data-meet-p="${CSS.escape(d.handle)}"]`)];
    if (d.rel === 'sent' || d.rel === 'none') rows.forEach((r) => { const b = r.querySelector<HTMLButtonElement>('[data-meet]'); if (b) { b.textContent = d.rel === 'sent' ? 'Requested' : 'Connect'; b.disabled = d.rel === 'sent'; } }); else void leave(rows);
    if (!mount?.querySelector(`[data-person="${CSS.escape(d.handle)}"]`)?.closest('[data-done]')) void asks();
  });
  const paintSound = () => { const s = w.opusPlayer?.state(); sound(); root.querySelectorAll<HTMLElement>('[data-around-play]').forEach((b) => { const on = !!s?.playing && s.src === b.dataset.src; if ((b.dataset.state === 'playing') !== on) { b.dataset.state = on ? 'playing' : 'idle'; b.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + b.dataset.title!); } }); };
  let was = '';
  window.addEventListener('opus:player', (e) => { const s = (e as CustomEvent<{ src: string; playing: boolean }>).detail, k = s.src + s.playing; if (k !== was) { was = k; paintSound(); } });
  window.addEventListener('opus:alert', () => window.setTimeout(() => void asks(), 1_000));
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - lastAsk > 20_000) void asks(); });
  window.setInterval(() => void asks(), 60_000);
  void look();
}
