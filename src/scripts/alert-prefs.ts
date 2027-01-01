/** The choices about one connection (the sheet in AlertHost.astro). Each switch saves by itself and goes back if it couldn't. */
import { wants, type AlertKind, type Prefs } from '@/lib/alerts';

const w = window as Window & { opusToast?: (t: string, o?: { error?: boolean }) => void; __alertPrefs?: boolean };
export async function saveAlerts(set: Prefs, about = ''): Promise<boolean> {
  const r = await fetch('/api/alerts', { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...(about ? { about } : {}), set }) }).catch(() => null);
  if (!r?.ok) w.opusToast?.(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t save. Try again.', { error: true });
  return !!r?.ok;
}
export function startAlertPrefs() {
  const d = document.querySelector<HTMLDialogElement>('#al-prefs'), list = d?.querySelector<HTMLElement>('[data-al-person]');
  if (!d || !list || w.__alertPrefs) return;
  w.__alertPrefs = true;
  const boxes = [...list.querySelectorAll<HTMLInputElement>('[data-al-kind]')], reset = d.querySelector<HTMLElement>('[data-al-reset]')!;
  let about = '', own: Prefs = {}, person: Prefs = {};
  const draw = () => { boxes.forEach((b) => { b.checked = wants(b.dataset.alKind as AlertKind, person, own); b.disabled = false; }); reset.hidden = !Object.values(person).some((v) => v != null); list.removeAttribute('aria-busy'); };
  document.addEventListener('click', async (e) => {
    const o = (e.target as HTMLElement).closest?.<HTMLElement>('[data-alerts-for]');
    if (!o) return;
    const h = about = o.dataset.alertsFor!;
    d.querySelector('[data-al-title]')!.textContent = 'Alerts from ' + (o.dataset.name || '@' + h);
    boxes.forEach((b) => { b.disabled = true; b.checked = false; }); reset.hidden = true; list.setAttribute('aria-busy', 'true');
    const r = await fetch('/api/alerts?about=' + encodeURIComponent(h), { credentials: 'same-origin' }).catch(() => null);
    if (about !== h) return;
    if (!r?.ok) { d.querySelector<HTMLElement>('[data-sheet-close]')?.click(); w.opusToast?.(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That didn’t load. Try again.', { error: true }); return; }
    const a = (await r.json()) as { own: Prefs; person: Prefs | null };
    own = a.own; person = a.person ?? {}; draw();
  }, true);
  list.addEventListener('change', async (e) => {
    const b = e.target as HTMLInputElement, k = b.dataset.alKind as AlertKind, h = about;
    if (await saveAlerts({ [k]: b.checked }, h)) { if (about === h) { person = { ...person, [k]: b.checked }; draw(); } } else if (about === h) b.checked = !b.checked;
  });
  reset.addEventListener('click', async () => {
    const h = about, none = Object.fromEntries(boxes.map((b) => [b.dataset.alKind, null])) as Prefs;
    if (await saveAlerts(none, h) && about === h) { person = {}; draw(); }
  });
}
