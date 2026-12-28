/** The small answers: a like that lands, a count that turns over, a link that was copied. */
import { dur, motion } from '@/lib/motion';
import { inline } from '@/scripts/motion/confirm';

/** Your own like. Only on the way in: taking it back is quiet. */
export function pop(icon: Element | null | undefined): void {
  if (icon && motion() === 'fluid') icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(0.84)', offset: 0.2, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }, { transform: 'scale(1.14)', offset: 0.55, easing: 'ease-out' }, { transform: 'scale(1)' }], { duration: dur(280) });
}
/** A count you changed turns over, up or down. Numbers that change by themselves just change. */
export function turn(el: Element | null | undefined, up: boolean): void {
  if (el && motion() === 'fluid') el.animate([{ opacity: 0, transform: `translateY(${up ? 7 : -7}px)` }, { opacity: 1, transform: 'none' }], { duration: dur(160), easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
}
/** Copies, and the button that was pressed says so in place. Where the browser refuses, the words are offered to copy by hand. */
export async function copyWith(btn: HTMLElement | null, text: string, said = 'Copied'): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); } catch {
    const { askSheet } = await import('@/scripts/confirm-sheet');
    await askSheet({ title: 'Copy this', label: 'Link', value: text, yes: 'Done', readonly: true }); return false;
  }
  if (btn) inline(btn, said); else (window as { opusToast?: (t: string) => void }).opusToast?.(said);
  return true;
}
