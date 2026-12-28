/**
 * A studio as the Session form shows it: a row to choose from, the card once chosen, and a look at it in a sheet over
 * the form, so nothing typed is lost. What a sheet says comes from World's own public card (/api/world/<id>).
 * Choosing a studio is never a booking, and the card says so beside the way to ask for one.
 */
import { esc } from '@/lib/html';
import { roomIcon as ic } from '@/lib/room-icons';
import { SEAL } from '@/lib/world';
import { fillClocks } from '@/scripts/clock';
import { sheet } from '@/scripts/session-room';

export interface Studio { id: string; name: string; city: string; place?: string; photo: string | null; verified?: boolean; tz?: string | null; href?: string | null; books?: boolean; sample?: boolean }
export interface StudioInfo { listing: { studioType?: string; services?: string[]; priceFrom?: string; cover?: string; photo?: string }; detail: { bio: string; cover?: string; gallery: string[]; services: { name: string; detail?: string; price?: string }[]; equipment: string[] } }

const bg = (u: string) => ` style="background-image:url(&quot;${esc(u.replace(/["\\()\s]/g, encodeURIComponent))}&quot;)"`;
const seal = (s: Studio) => (s.verified ? `<span class="vb" title="${s.sample ? 'Sample badge, not a real verification' : 'Opus Studio Verified'}">${SEAL}<span class="sr-only">${s.sample ? 'Sample badge' : 'Verified'}</span></span>` : '');
const text = (s: Studio) => `<span class="rs-st__i${s.photo ? '' : ' st-blank'}"${s.photo ? bg(s.photo) : ''}></span><span class="rs-st__t"><b>${esc(s.name)}${seal(s)}</b><small>${esc(s.place || s.city)}${s.sample ? ' · Sample' : ''}${s.tz ? `<span data-clock="away" data-tz="${esc(s.tz)}" hidden></span>` : ''}</small></span>`;

export const studioRow = (s: Studio) => `<button class="rs-st" type="button" data-pick>${text(s)}</button><button class="icon-btn" type="button" data-look aria-label="Preview ${esc(s.name)}">${ic('eye')}</button>`;
export const studioCard = (s: Studio) => `<div class="rs-st--on"><button class="rs-st" type="button" data-look aria-haspopup="dialog">${text(s)}<span class="sr-only">, preview</span></button><button class="btn-app btn-app--soft btn-app--sm" type="button" data-change>Change</button></div>
<p class="rs__fine">Not booked by choosing it.${s.href && s.books ? ` <a class="link" href="${esc(s.href)}" target="_blank" rel="noopener">Request a booking</a>` : ' Arrange the room with the studio.'}</p>`;

/** Resolves true when they chose it from the preview. */
export function studioPreview(s: Studio, ask: (id: string) => Promise<StudioInfo | null>, chosen: boolean): Promise<boolean> {
  return new Promise((done) => {
    const d = sheet(s.name, '<div data-in></div>'), box = d.querySelector<HTMLElement>('[data-in]')!;
    let yes = false;
    d.classList.add('sp'); d.addEventListener('close', () => done(yes));
    const top = (cover?: string | null) => `<div class="sp__pic${cover ? '' : ' st-blank'}"${cover ? bg(cover) : ''}></div><p class="sp__at">${ic('place')}<span>${esc(s.place || s.city)}${s.sample ? ' · Sample' : ''}</span>${s.tz ? `<span data-clock="time" data-tz="${esc(s.tz)}"></span>` : ''}</p>`;
    const draw = (rest: string, cover: string | null) => { box.innerHTML = top(cover) + rest; void fillClocks(box); };
    draw('<div class="skel" style="height:72px"></div>', s.photo);
    const f = document.createElement('div'); f.className = 'sheet__foot';
    f.innerHTML = `${s.href ? `<a class="btn-app btn-app--quiet" href="${esc(s.href)}" target="_blank" rel="noopener">Full page</a>` : ''}<button class="btn-app" type="button">${chosen ? 'Done' : 'Use this studio'}</button>`;
    f.querySelector('button')!.addEventListener('click', () => { yes = !chosen; d.close(); }); d.append(f);
    ask(s.id).then((i) => {
      if (!i) { draw('<p>This studio’s page isn’t open right now.</p>', s.photo); return; }
      const chips = (h: string, l: string[]) => (l.length ? `<h3>${h}</h3><p class="sp__chips">${l.slice(0, 8).map((x) => `<span>${esc(x)}</span>`).join('')}</p>` : '');
      const pics = i.detail.gallery.filter((g) => !g.startsWith('art:')).slice(0, 3);
      draw(`${i.detail.bio ? `<p>${esc(i.detail.bio)}</p>` : ''}${pics.length ? `<div class="sp__pics">${pics.map((g) => `<i${bg(g)}></i>`).join('')}</div>` : ''}${chips('Services', i.detail.services.map((x) => x.name).concat(i.detail.services.length ? [] : i.listing.services ?? []))}${chips('In the room', i.detail.equipment)}`, i.detail.cover ?? i.listing.cover ?? s.photo);
    }).catch(() => draw('<p>Couldn’t load this studio. Check your connection.</p>', s.photo));
  });
}
