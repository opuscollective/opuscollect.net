/**
 * The connection, said once and quietly, on every page: "You’re offline" while the device has no network, "Connection
 * restored" for a moment when it is back. A live place (Messages, a Session) adds its own countdown with `linkWords`.
 * Nothing is polled: the browser tells us.
 */
import { linkWords } from '@/lib/interact';
export function initLink() {
  let el: HTMLElement | null = null, t = 0;
  const say = (text: string, kind: 'off' | 'on') => {
    if (!el) { el = document.createElement('div'); el.className = 'linkbar'; el.setAttribute('role', 'status'); document.body.append(el); void el.offsetWidth; }
    clearTimeout(t); const line = el; line.dataset.kind = kind; line.classList.add('is-on');
    requestAnimationFrame(() => { line.textContent = text; }); // after the live region exists, so it is read out
    if (kind === 'on') t = window.setTimeout(() => el!.classList.remove('is-on'), 2200);
  };
  const off = () => say(linkWords({ up: false, offline: true, tries: 0, inMs: 0 }).text, 'off');
  addEventListener('offline', off);
  addEventListener('online', () => { if (el?.dataset.kind === 'off') say(linkWords({ up: true }).text, 'on'); });
  if (navigator.onLine === false) off();
}

/**
 * The line a live place shows while its connection is down: when the next try is, or a button once several have failed.
 * The countdown is drawn once a second for the eye; screen readers hear only when the situation changes.
 */
export function linkLine(el: HTMLElement, signal?: AbortSignal): (l: { up: boolean; tries?: number; at?: number }) => void {
  let t = 0, shown = false, last = '';
  signal?.addEventListener('abort', () => clearInterval(t));
  return (l) => {
    clearInterval(t);
    if (l.up) {
      if (!shown) return;
      shown = false; last = ''; el.textContent = linkWords({ up: true }).text;
      t = window.setTimeout(() => { el.hidden = true; }, 2200);
      return;
    }
    shown = true;
    const draw = () => {
      const w = linkWords({ up: false, offline: navigator.onLine === false, tries: l.tries ?? 0, inMs: Math.max(0, (l.at ?? 0) - Date.now()) });
      const said = w.text.replace(/ in \d+s/, '');
      el.hidden = false;
      if (said !== last || w.retry !== !!el.querySelector('button')) {
        last = said;
        el.replaceChildren(document.createTextNode(said), Object.assign(document.createElement('span'), { ariaHidden: 'true' }));
        if (w.retry) { const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Try again' }); b.addEventListener('click', () => dispatchEvent(new Event('opus:reconnect'))); el.append(' ', b); }
      }
      el.querySelector('span')!.textContent = w.text.slice(said.length);
    };
    draw(); t = window.setInterval(draw, 1000);
  };
}
