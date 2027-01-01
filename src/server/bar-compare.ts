/**
 * The side bar comparison (docs/sidebar-proportions.md): A today's production bar, B, C, and D, the one in the product's own
 * sheet. Preview and local builds only; production never calls this (wear-look.ts). The choice is the cookie `opus_bar`, kept
 * in that browser, and changes in place without a reload. Delete with src/styles/lab/bar-compare.css when one is chosen.
 */
import css from '@/styles/lab/bar-compare.css?inline';

const NAMES = { a: 'Today', b: 'Refined', c: 'Spacious', d: 'Recommended' } as const;
type Bar = keyof typeof NAMES;
const KEYS = Object.keys(NAMES) as Bar[];

export const barOf = (cookie: string): Bar => (/(?:^|;\s*)opus_bar=([a-d])\b/.exec(cookie)?.[1] as Bar | undefined) ?? 'd';
export const barHead = `<style>${css}</style>`;
export const barSwitch = (on: Bar) => `<div class="barsw" data-bar-switch role="group" aria-label="Side bar comparison, preview only">${KEYS.map((k) => `<button type="button" data-b="${k}" aria-pressed="${k === on}" aria-label="${k.toUpperCase()}, ${NAMES[k]}">${k.toUpperCase()}<span>${NAMES[k]}</span></button>`).join('')}</div>
<script>(function(d){var s=d.querySelector('[data-bar-switch]');s.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var k=b.dataset.b;d.cookie='opus_bar='+k+';path=/;max-age=2592000;samesite=lax';d.documentElement.dataset.bar=k;s.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))});dispatchEvent(new Event('resize'))})})(document)</script>`;
