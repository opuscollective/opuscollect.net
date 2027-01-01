/**
 * The member's own status, Do Not Disturb and Invisible: the one sheet in the shell (StatusSheet.astro). Started once per
 * document. What is true is asked of the server each time it opens, so another device's change is never shown stale, and
 * a switch goes back if the server refuses it. Pages hear `opus:presence` when something was saved.
 */
import { DURATIONS, clearsWords, isAuto, statusLabel, type StatusDoc } from '@/lib/online';
import { SHARE_KEY, STATUS_KEY, STUDIO_KEY } from './presence-beat';

export interface Me { pid?: string | null; canSet?: boolean; status: StatusDoc | null; invisible: boolean; dnd?: boolean | null; shareListening: boolean; showSeen?: boolean | null; hosting: string | null; studio?: 'off' | 'on' | 'app' | null; discord?: boolean }
const w = window as Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; __status?: boolean };
const keep = (k: string, v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* private mode */ } };
/** Told to the other tabs and the alerts: what is on screen stops the moment Do Not Disturb starts. */
export const DND_KEY = 'opus.presence.dnd';
const say = async (body: unknown) => {
  const r = await fetch('/api/presence', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
  if (r?.ok) return true;
  w.opusToast?.(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t save. Try again.', { error: true });
  return false;
};
/** In the account menu: what others see, in two words at most. */
const word = (m: Me) => (m.invisible ? 'Invisible' : m.dnd ? 'Do Not Disturb' : m.status ? statusLabel(m.status) : 'Online');

export function startStatusSheet() {
  const st = document.querySelector<HTMLDialogElement>('#on-status'), form = st?.querySelector<HTMLFormElement>('[data-online-form]');
  if (!st || !form || w.__status) return;
  w.__status = true;
  let me: Me | null = null;
  const field = <T extends HTMLElement>(s: string) => st.querySelector<T>(s);
  const input = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
  const kind = () => (form.elements.namedItem('kind') as RadioNodeList).value;
  const known = (m: Me) => {
    me = m;
    // An automatic status is kept alive by its own check, never by the page pretending a chosen one is running.
    keep(STATUS_KEY, m.status && !isAuto(m.status) && !m.invisible ? String(m.status.until) : ''); keep(SHARE_KEY, m.shareListening ? '1' : '');
    if (m.studio !== undefined) keep(STUDIO_KEY, m.studio === 'on' || m.studio === 'app' ? '1' : '');
    if (m.dnd !== undefined) keep(DND_KEY, m.dnd ? '1' : '');
    document.querySelectorAll<HTMLElement>('[data-my-presence]').forEach((n) => { n.textContent = word(m); n.dataset.mode = m.invisible ? 'off' : m.dnd ? 'dnd' : ''; });
  };
  const shape = () => {
    const k = kind();
    field('[data-online-custom]')!.hidden = k !== 'custom'; field('[data-online-for]')!.hidden = !k;
    field<HTMLButtonElement>('[data-online-save]')!.disabled = !k;
  };
  const fill = () => {
    if (!me) return;
    const auto = isAuto(me.status), can = me.canSet === true;
    st.querySelectorAll<HTMLElement>('[data-st-can]').forEach((n) => { n.hidden = !can; });
    const no = field('[data-st-cannot]')!; no.hidden = can; no.textContent = me.pid ? 'Status isn’t available right now.' : 'Publish your profile to set a status.';
    const show = (n: string, on: boolean) => { const li = field(`[data-st-row="${n}"]`); if (li) li.hidden = !on; };
    show('dnd', me.dnd != null); show('showSeen', me.showSeen != null); show('shareListening', can);
    show('studio', me.studio != null && !!me.discord); show('discord', me.studio != null && !me.discord);
    field('[data-st-alerts]')!.hidden = me.dnd == null;
    form.querySelectorAll<HTMLInputElement>('[name="kind"]').forEach((r) => { r.checked = r.value === me!.status?.k; });
    input('text').value = auto ? '' : me.status?.t ?? '';
    input('dnd').checked = !!me.dnd; input('invisible').checked = me.invisible; input('shareListening').checked = me.shareListening; input('showSeen').checked = !!me.showSeen;
    input('studio').checked = !!me.studio && me.studio !== 'off'; input('studioApp').checked = me.studio === 'app';
    field('[data-online-studio-app]')!.hidden = !me.studio || me.studio === 'off' || !me.discord;
    const cur = field('[data-online-current]')!, clear = field('[data-online-clear]')!;
    cur.hidden = !me.status; cur.textContent = !me.status ? '' : auto ? statusLabel(me.status) + ', set by Opus. Pick anything above to say something else.' : statusLabel(me.status) + ' ' + clearsWords(me.status.until, Date.now()) + '.';
    clear.hidden = !me.status || auto;
    shape();
  };
  const load = async () => {
    const r = await fetch('/api/presence?me', { credentials: 'same-origin' }).catch(() => null);
    if (r?.ok) known(((await r.json()) as { me: Me }).me);
    return !!r?.ok;
  };
  const changed = () => window.dispatchEvent(new CustomEvent('opus:presence', { detail: me }));
  const again = async () => { await load(); changed(); };
  const shut = () => field('[data-sheet-close]')?.click();

  window.addEventListener('opus:presence-me', (e) => { known((e as CustomEvent<Me>).detail); if (!st.open) fill(); });
  // Opens with what is already known, then with what is true now, unless they have started to answer.
  document.addEventListener('click', async (e) => {
    if (!(e.target as HTMLElement).closest?.('[data-sheet-open="on-status"]')) return;
    fill(); let touched = false; const t = () => { touched = true; };
    form.addEventListener('input', t, { once: true });
    const ok = await load(); form.removeEventListener('input', t);
    if (ok && !touched) fill(); else if (!ok && !me) { shut(); w.opusToast?.('Your status didn’t load. Try again.', { error: true }); }
  }, true);
  form.addEventListener('submit', (e) => { e.preventDefault(); field<HTMLButtonElement>('[data-online-save]')?.click(); });
  form.addEventListener('change', async (e) => {
    const i = e.target as HTMLInputElement;
    if (i.name === 'studio' || i.name === 'studioApp') {
      const want = !input('studio').checked ? 'off' : input('studioApp').checked ? 'app' : 'on';
      if (!(await say({ studio: want }))) { i.checked = !i.checked; return; }
      if (me) me.studio = want;
      if (want !== 'app') input('studioApp').checked = false;
      field('[data-online-studio-app]')!.hidden = want === 'off';
      keep(STUDIO_KEY, want === 'off' ? '' : '1');
      // Ask Discord now, then show what came back.
      window.dispatchEvent(new Event('opus:studio'));
      await again(); return;
    }
    if (i.type === 'checkbox') {
      // A switch acts at once; if the server refuses, it goes back to what is true.
      if (!(await say({ [i.name]: i.checked }))) i.checked = !i.checked; else await again();
      return;
    }
    shape();
    if (i.name === 'kind' && i.value === 'custom') input('text').focus();
  });
  field('[data-online-save]')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLElement, k = kind();
    if (!k) return;
    const d = DURATIONS.find((x) => x.key === (form.elements.namedItem('mins') as RadioNodeList).value)!;
    const mid = new Date(); mid.setHours(24, 0, 0, 0);
    b.setAttribute('data-busy', '');
    const ok = await say({ status: { kind: k, text: input('text').value, mins: d.mins || Math.ceil((mid.getTime() - Date.now()) / 60_000) } });
    b.removeAttribute('data-busy');
    if (ok) { shut(); await again(); }
  });
  field('[data-online-clear]')!.addEventListener('click', async () => { if (await say({ status: null })) { shut(); await again(); } });
}
