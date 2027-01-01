/**
 * The name at the top of the side bar, as it is and as proposed (Bogo 2027-01-01: "Show the revised branding before
 * replacing it throughout the platform"). Preview and local builds only; production never calls this (wear-look.ts). The
 * choice is the cookie `opus_brand`, kept in that browser, and changes in place. Delete with styles/lab/brand-compare.css.
 */
import css from '@/styles/lab/brand-compare.css?inline';

const NAMES = { opus: 'Opus, proposed', full: 'Opus Collective, today' } as const;
type Brand = keyof typeof NAMES;

export const brandOf = (cookie: string): Brand => (/(?:^|;\s*)opus_brand=full\b/.test(cookie) ? 'full' : 'opus');
export const brandHead = `<style>${css}</style>`;
export const brandWord = '<span class="rail__l rail__word rail__word--opus">Opus</span>';
export const brandSwitch = (on: Brand) => `<div class="brsw" data-brand-switch role="group" aria-label="Side bar name, preview only">${(Object.keys(NAMES) as Brand[]).map((k) => `<button type="button" data-b="${k}" aria-pressed="${k === on}">${NAMES[k]}</button>`).join('')}</div>
<script>(function(d){var s=d.querySelector('[data-brand-switch]');s.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;var k=b.dataset.b;d.cookie='opus_brand='+k+';path=/;max-age=2592000;samesite=lax';d.documentElement.dataset.brand=k;s.querySelectorAll('button').forEach(function(x){x.setAttribute('aria-pressed',String(x===b))})})})(document)</script>`;
