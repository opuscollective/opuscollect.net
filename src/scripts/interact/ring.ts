/**
 * A ring that says how far something has really got. It is given a fraction only when one is known; while the server works,
 * or before a length is known, it turns instead and the words name the stage. Styles: interact.css `.ring`.
 *   const r = ring(tile, 'Adding photo'); r.set(0.4); r.wait('Finishing'); r.done(); r.fail('Didn’t upload', retry)
 */
import { dur, motion } from '@/lib/motion';

export interface Ring { set(f: number): void; wait(words?: string): void; done(): void; fail(words: string, again?: () => void): void; remove(): void }
export function ring(host: HTMLElement, what: string, over = true): Ring {
  const el = document.createElement('span'); el.className = 'ring' + (over ? ' ring--over' : ''); el.dataset.s = 'wait';
  el.innerHTML = '<span class="ring__c" role="progressbar" aria-valuemin="0" aria-valuemax="100"><svg viewBox="0 0 44 44" aria-hidden="true"><circle class="ring__t" cx="22" cy="22" r="19"/><circle class="ring__f" cx="22" cy="22" r="19" pathLength="1" transform="rotate(-90 22 22)"/><path class="ring__k" d="m14.500 22.500 5.200 5.200 10-10.700" pathLength="1"/></svg></span>';
  const c = el.querySelector<HTMLElement>('.ring__c')!, said = document.createElement('span'); said.className = 'sr-only'; said.setAttribute('role', 'status'); el.append(said);
  c.setAttribute('aria-label', what); host.append(el);
  const state = (s: string) => { el.dataset.s = s; };
  return {
    set(f) { const p = Math.max(0, Math.min(1, f)); state('going'); el.style.setProperty('--f', String(p)); c.setAttribute('aria-valuenow', String(Math.round(p * 100))); },
    wait(words = what) { state('wait'); c.removeAttribute('aria-valuenow'); c.setAttribute('aria-label', words); },
    done() {
      state('done'); c.setAttribute('aria-valuenow', '100'); said.textContent = 'Done';
      if (motion() === 'fluid') el.querySelector('.ring__k')!.animate([{ strokeDasharray: '1 1', strokeDashoffset: 1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: dur(200), easing: 'ease-out' });
      setTimeout(() => { if (motion() === 'off') el.remove(); else el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: dur(160), fill: 'forwards' }).finished.then(() => el.remove(), () => el.remove()); }, 700);
    },
    fail(words, again) {
      state('failed'); c.removeAttribute('aria-valuenow'); said.textContent = words;
      if (!again) return;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'ring__again'; b.textContent = 'Try again';
      b.addEventListener('click', () => { b.remove(); said.textContent = ''; state('wait'); again(); }); el.append(b);
    },
    remove() { el.remove(); },
  };
}
