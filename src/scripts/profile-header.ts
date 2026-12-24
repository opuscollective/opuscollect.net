/**
 * The profile header in the browser: the lists behind the numbers, Profile Sound, and the short bio's "more".
 * Runs again on every visit (soft navigation) and keeps nothing at module scope.
 */
import type { HeaderSound } from '@/lib/profile-header';
import { personHtml } from '@/lib/person';
import { find } from '@/scripts/play-preview';

interface Listed { handle: string; name: string; photo: string | null; verified: boolean; line: string; mutual: boolean; me: boolean }
interface Player { play(t: Omit<HeaderSound, 'ask'>): void; toggle(): void; state(): { src: string; playing: boolean } }
const TITLE: Record<string, string> = { followers: 'Followers', connections: 'Connections', mutuals: 'People you both know' };
const NONE: Record<string, string> = { followers: 'No followers yet.', connections: 'No connections yet.', mutuals: 'Nobody in common yet.' };

export function initProfileHeader() {
  const hd = document.querySelector<HTMLElement>('.pf-hd');
  if (!hd) return;

  // ----- the short bio -----
  const box = hd.querySelector<HTMLElement>('[data-hbio]'), more = hd.querySelector<HTMLButtonElement>('[data-hbio-more]');
  if (box && more) {
    more.addEventListener('click', (e) => { e.stopPropagation(); const on = box.classList.toggle('is-open'); more.textContent = on ? 'less' : 'more'; more.setAttribute('aria-expanded', String(on)); });
    // Nothing is cut at this width: there is nothing to open.
    requestAnimationFrame(() => { const p = box.querySelector('p')!; if (p.scrollHeight <= p.clientHeight + 2) more.hidden = true; });
  }

  // ----- Works opens the Works tab, or the work itself when there is no tab -----
  hd.querySelector('[data-goto-works]')?.addEventListener('click', () => {
    const tab = document.querySelector<HTMLButtonElement>('[data-ptab="works"]');
    if (tab) { tab.click(); document.querySelector('.ptabs')?.scrollIntoView({ block: 'start', behavior: smooth() }); return; }
    document.querySelector('#featured, [data-sec="works"], [data-sec="credits"]')?.scrollIntoView({ block: 'center', behavior: smooth() });
  });

  // ----- followers, connections, mutuals: one sheet -----
  const dlg = document.querySelector<HTMLDialogElement>('[data-people-dlg]');
  if (dlg) {
    const list = dlg.querySelector<HTMLElement>('[data-ppl-l]')!, say = dlg.querySelector<HTMLElement>('[data-ppl-s]')!, next = dlg.querySelector<HTMLButtonElement>('[data-ppl-m]')!;
    let of = '', kind = '', cursor: string | null = null, run = 0;
    const load = async (first: boolean) => {
      const mine = ++run;
      next.dataset.busy = '';
      if (first) { list.innerHTML = '<li class="ppl__sk"><i class="skel"></i><i class="skel"></i></li>'.repeat(5); say.innerHTML = ''; next.hidden = true; }
      try {
        const r = await fetch('/api/profile/people?handle=' + encodeURIComponent(of) + '&list=' + kind + (first || !cursor ? '' : '&cursor=' + cursor), { credentials: 'same-origin' });
        const j = (await r.json().catch(() => ({}))) as { people?: Listed[]; next?: string | null; error?: string };
        if (mine !== run) return;
        if (!r.ok || !j.people) throw new Error(j.error || 'That didn’t load.');
        if (first) list.innerHTML = '';
        list.insertAdjacentHTML('beforeend', j.people.map((p) => '<li>' + personHtml({ name: p.name, href: '/' + p.handle, photo: p.photo, verified: p.verified, line: p.me ? 'You' : p.line }) + (p.mutual && !p.me && kind !== 'mutuals' ? '<small>You know them</small>' : '') + '</li>').join(''));
        cursor = j.next ?? null; next.hidden = !cursor;
        if (!list.children.length) say.innerHTML = '<div class="state state--plain"><p>' + NONE[kind] + '</p></div>';
      } catch (e) {
        if (mine !== run) return;
        if (first) list.innerHTML = '';
        const s = document.createElement('div'); s.className = 'state state--plain';
        const p = document.createElement('p'); p.textContent = (e as Error).message || 'That didn’t load.';
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn-app btn-app--sm'; b.textContent = 'Try again'; b.onclick = () => { say.innerHTML = ''; void load(first); };
        s.append(p, b); say.replaceChildren(s);
      } finally { delete next.dataset.busy; }
    };
    next.addEventListener('click', () => void load(false));
    // A person was chosen: the sheet gives its history step back before the page changes.
    list.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) dlg.close(); });
    hd.querySelectorAll<HTMLButtonElement>('[data-people]').forEach((b) => b.addEventListener('click', () => {
      of = b.dataset.of!; kind = b.dataset.people!; cursor = null;
      dlg.querySelector('[data-ppl-t]')!.textContent = TITLE[kind] ?? '';
      dlg.showModal(); void load(true);
    }));
  }

  // ----- Profile Sound: starts only on a press, in the player that keeps playing -----
  const snd = hd.querySelector<HTMLButtonElement>('[data-psound]');
  if (snd) {
    const t = JSON.parse(snd.dataset.psound!) as HeaderSound;
    const player = () => (window as unknown as { opusPlayer?: Player }).opusPlayer;
    const paint = (s: { src: string; playing: boolean }) => { if (!snd.isConnected) return; const on = !!t.src && s.src === t.src && s.playing; snd.toggleAttribute('data-playing', on); snd.setAttribute('aria-label', (on ? 'Pause ' : 'Play ') + t.title); };
    window.addEventListener('opus:player', (e) => paint((e as CustomEvent).detail));
    const at = player()?.state(); if (at) paint(at);
    // Known before the press, so an iPhone lets it start inside the tap; a release with no clip offers no button.
    if (!t.src && t.ask) void find(t.ask).then((u) => { if (u) t.src = u; else if (u !== undefined) snd.hidden = true; });
    snd.addEventListener('click', async () => {
      const p = player(); if (!p || snd.dataset.busy !== undefined) return;
      if (t.src && p.state().src === t.src) { p.toggle(); return; }
      if (!t.src && t.ask) { snd.dataset.busy = ''; t.src = (await find(t.ask)) ?? ''; delete snd.dataset.busy; }
      if (!t.src) { window.opusToast?.('There’s no preview of this one right now.', { error: true }); return; }
      const { ask: _ask, ...track } = t; void _ask;
      p.play(track);
    });
  }
}
const smooth = (): ScrollBehavior => (matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth');
