/** The Motion Playground's demonstrations of what the app already does, on the app's own components (docs/motion-playground.md). */
import { $, $$, I, press, type Demo, type Kit } from './kit';
import { FACES } from '@/data/lab/identity';
import { soundArtUrl } from '@/lib/sound-art';
import { facePic } from '@/lib/person';
import { digitsChanged, waitFor } from '@/lib/interact';
import { linkLine } from '@/scripts/interact/link';
import { toast } from '@/scripts/ui';
import { confirm, inline } from '@/scripts/motion/confirm';

export const NAMES = ['Dre Halston', 'Maya Okafor', 'Jules Tran', 'Kira Bell', 'Theo Marsh', 'Ana Cole'];
export const ROLES = ['Producer', 'Vocalist', 'Songwriter', 'Mixing Engineer', 'DJ', 'Recording Artist'];
export const cover = (i: number) => (i === 0 ? '/images/scenic-cover.jpg' : i === 1 ? '/images/amazing-cover.jpg' : soundArtUrl((['beat', 'melodic-loop', 'demo', 'open-verse', 'drum-loop', 'acapella'] as const)[i % 6]!, 'lab-' + i));
export const SONGS = ['Scenic', 'Amazing', 'Night drive', 'Blue hour', 'Two takes', 'Low tide'];
const lens = (e: Element | null) => { e?.dispatchEvent(new Event('click', { bubbles: true })); };

const buttons: Demo = (r, k) => {
  r.innerHTML = `<div class="il-row"><button class="btn-app btn-app--lg" type="button">Start session</button><button class="btn-app btn-app--ghost btn-app--lg" type="button">Connect</button><button class="btn-app btn-app--quiet btn-app--lg" type="button">Not now</button></div>
    <div class="il-row"><button class="icon-btn" type="button" aria-label="Like" aria-pressed="false" data-like>${I.heart}</button><button class="icon-btn" type="button" aria-label="Play">${I.play}</button><button class="icon-btn" type="button" aria-label="More">${I.more}</button>
    <button class="chip il-chip" type="button">R&amp;B</button><button class="chip il-chip" type="button">92 BPM</button></div><p class="il-note" data-n>0 presses</p>`;
  let n = 0;
  r.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; $(r, '[data-n]').textContent = ++n + (n === 1 ? ' press, answered' : ' presses, every one answered'); if (b.matches('[data-like]')) b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true')); }, { signal: k.signal });
  // A script cannot make the browser say :active, so the replay plays the same two movements on the button itself.
  const tap = async (b: HTMLElement) => { const z = getComputedStyle(b).getPropertyValue(b.matches('.icon-btn') ? '--m-tap-sm' : '--m-press') || '1'; k.go(b, [{ transform: 'none' }, { transform: `scale(${z})` }], k.ms('feedback'), { fill: 'forwards' }); await k.wait(150); b.getAnimations().forEach((a) => a.cancel()); k.go(b, [{ transform: `scale(${z})` }, { transform: 'none' }], k.ms('hover')); b.click(); };
  return { async play() { n = 0; for (const b of $$(r, 'button')) { await tap(b); await k.wait(170); } } };
};

const hover: Demo = (r, k) => {
  r.innerHTML = `<div class="il-covers">${[0, 2, 4].map((i) => `<button class="il-cov" type="button"><span class="il-cov__p"><img src="${cover(i)}" alt="" width="150" height="150"><i>${I.play}</i></span><b>${SONGS[i]}</b><small>${NAMES[i]}</small></button>`).join('')}</div>
    <ul class="il-list">${[0, 1, 2].map((i) => `<li><button class="rowi il-hrow" type="button">${facePic(FACES[i])}<span class="rowi__t"><b>${NAMES[i]}</b><small>${ROLES[i]}</small></span></button></li>`).join('')}</ul>`;
  return { async play() { for (const e of $$(r, '.il-cov, .il-hrow')) { e.classList.add('is-hover'); await k.wait(420); e.classList.remove('is-hover'); await k.wait(60); } } };
};

const select: Demo = (r, k) => {
  const T = ['Overview', 'Works', 'Library', 'Photos'], S = ['Day', 'Week', 'Month'];
  r.innerHTML = `<div class="tabs" role="tablist" aria-label="Example">${T.map((x, i) => `<button class="tabs__tab" type="button" role="tab" aria-selected="${!i}" tabindex="${i ? -1 : 0}">${x}</button>`).join('')}</div>
    <div class="il-seg" role="radiogroup" aria-label="Range"><i></i>${S.map((x, i) => `<button type="button" role="radio" aria-checked="${!i}" tabindex="${i ? -1 : 0}">${x}</button>`).join('')}</div>
    <label class="il-sw"><span>Show me online</span><span class="sw"><input type="checkbox" role="switch" checked><i></i></span></label>`;
  const group = (box: HTMLElement, attr: string) => {
    const all = $$(box, 'button'), pick = (b: HTMLElement) => { all.forEach((x) => { x.setAttribute(attr, String(x === b)); x.tabIndex = x === b ? 0 : -1; }); box.style.setProperty('--i', String(all.indexOf(b))); };
    box.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (b) pick(b); }, { signal: k.signal });
    box.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (!d) return; e.preventDefault(); const n = all[(all.indexOf(document.activeElement as HTMLElement) + d + all.length) % all.length]!; pick(n); n.focus(); }, { signal: k.signal });
    return all;
  };
  const a = group($(r, '.tabs'), 'aria-selected'), b = group($(r, '.il-seg'), 'aria-checked');
  return { async play() { for (const i of [2, 3, 0]) { lens(a[i]!); await k.wait(480); } lens(b[2]!); await k.wait(110); lens(b[0]!); await k.wait(110); lens(b[1]!); await k.wait(500); lens(b[0]!); $<HTMLInputElement>(r, '.sw input').click(); await k.wait(400); $<HTMLInputElement>(r, '.sw input').click(); } };
};

const menu: Demo = (r, k) => {
  const m = (c: string, label: string) => `<details class="il-menu il-menu--${c}"><summary class="icon-btn" aria-label="${label}">${I.more}</summary><div class="menu"><button class="menu__row" type="button">Copy link</button><button class="menu__row" type="button">Share</button><button class="menu__row menu__row--danger" type="button">Remove</button></div></details>`;
  r.innerHTML = `<div class="il-corners">${m('tl', 'More, top left')}${m('tr', 'More, top right')}${m('bl', 'More, bottom left')}${m('br', 'More, bottom right')}</div>`;
  r.addEventListener('click', (e) => { const b = (e.target as Element).closest('.menu__row'); if (b) $<HTMLElement>(b.closest('details')!, 'summary').click(); }, { signal: k.signal });
  return { async play() { for (const s of $$(r, 'summary')) { s.click(); await k.wait(620); if (s.parentElement!.hasAttribute('open')) s.click(); await k.wait(260); } } };
};

const fold: Demo = (r, k) => {
  const row = (q: string, a: string) => `<details class="fold il-fold"><summary>${q}${I.down}</summary><div><p>${a}</p></div></details>`;
  r.innerHTML = '<div class="il-folds">' + row('Who can see my Sessions?', 'Everyone on Opus, your connections, or nobody. A private Session never shows its name or who is in it.') + row('Can people download my Sounds?', 'Only someone you add, and only when you allow it for that person and that file.') + row('How do I leave a Session?', 'Leave the call in Discord, or press Leave on the Session’s page.') + '</div>';
  const s = $$(r, 'summary');
  return { async play() { $$(r, 'details[open]').forEach((d) => d.removeAttribute('open')); await k.wait(120); s[0]!.click(); await k.wait(520); s[1]!.click(); await k.wait(130); s[1]!.click(); await k.wait(260); s[1]!.click(); await k.wait(700); s[0]!.click(); } };
};

const code: Demo = (r, k) => {
  r.innerHTML = `<form class="il-code" novalidate><label for="il-code">Code from your email</label><div class="il-code__in"><input id="il-code" inputmode="numeric" autocomplete="off" aria-describedby="il-code-e">${'<i></i>'.repeat(6)}</div><p class="il-code__e" id="il-code-e" role="status"></p></form>`;
  const f = $(r, 'form'), n = $<HTMLInputElement>(r, 'input'), cells = $$(r, '.il-code__in i'), msg = $(r, '.il-code__e');
  f.addEventListener('submit', (e) => e.preventDefault(), { signal: k.signal });
  let was = '', run = 0;
  const set = (raw: string) => {
    const v = raw.replace(/\D/g, '').slice(0, 6); n.value = v; f.dataset.state = '';  msg.textContent = '';
    cells.forEach((c, i) => { if (c.textContent !== (v[i] ?? '')) { c.textContent = v[i] ?? ''; if (v[i]) k.go(c, [{ opacity: 0 }, { opacity: 1 }], k.ms('feedback'), { delay: v.length - was.length > 1 ? k.gap(i) : 0 }); } c.classList.toggle('is-at', i === Math.min(v.length, 5)); });
    was = v; const me = ++run;
    if (v.length === 6) void k.wait(500).then(() => { if (me !== run) return; const ok = v !== '000000'; f.dataset.state = ok ? 'ok' : 'no'; msg.textContent = ok ? 'Email confirmed' : 'That code didn’t match. Check it, or send a new one.'; k.arrive([msg]); if (!ok) n.select(); });
  };
  n.addEventListener('input', () => set(n.value), { signal: k.signal }); set('');
  return { async play() { set(''); for (const c of ['4', '47', '471']) { set(c); await k.wait(170); } set('471 902'); } };
};

/** Rolls only the digits that changed, from the right, up when it rises and down when it falls. */
/** Both digits ride one strip, so they never print over each other. */
const ROLL = 'cubic-bezier(.32, .72, 0, 1)';
export function roll(el: HTMLElement, to: string, k: { go: Kit['go']; ms: Kit['ms'] }, up = true, ms = k.ms('count')): void {
  const from = el.dataset.v ?? to, ch = digitsChanged(from, to), d = up ? 1 : -1;
  el.dataset.v = to;
  el.innerHTML = [...to].map((c, i) => { const old = from[from.length - (to.length - i)]; return `<span class="il-dg" aria-hidden="true"><b>${c}</b>${ch[i] && old ? `<i>${old}</i>` : ''}</span>`; }).join('') + `<span class="sr-only">${to}</span>`;
  [...el.querySelectorAll('.il-dg')].forEach((x, i) => {
    if (!ch[i]) return;
    const old = x.querySelector('i'), a = k.go(x.querySelector('b'), [{ transform: `translateY(${100 * d}%)` }, { transform: 'none' }], ms, { ease: ROLL });
    const b = old && k.go(old, [{ transform: 'none' }, { transform: `translateY(${-100 * d}%)` }], ms, { ease: ROLL, fill: 'forwards' });
    if (b) b.onfinish = () => old!.remove(); else old?.remove();
    if (!a) x.querySelector('i')?.remove();
  });
}

const badge: Demo = (r, k) => {
  r.innerHTML = `<div class="il-badge"><span class="il-badge__i">${I.heart}<em class="il-count"></em></span></div><div class="il-row"><button class="btn-app btn-app--ghost" type="button" data-d="1">One more</button><button class="btn-app btn-app--ghost" type="button" data-d="-1">One read</button><button class="btn-app btn-app--quiet" type="button" data-d="0">Read all</button></div>`;
  let n = 8; const b = $(r, '.il-count');
  const show = (v: number) => { const was = n; n = Math.max(0, Math.min(120, v)); const s = n > 99 ? '99+' : String(n); if (n) b.hidden = false; if (!was && n) { delete b.dataset.v; roll(b, s, k); k.go(b, [{ transform: 'scale(.6)', opacity: 0 }, { transform: 'none', opacity: 1 }], k.ms('icon'), { ease: k.spring }); } else if (!n) { const a = k.go(b, [{ transform: 'none', opacity: 1 }, { transform: 'scale(.6)', opacity: 0 }], k.ms('feedback'), { fill: 'none' }); if (a) a.onfinish = () => { if (!n) b.hidden = true; }; else b.hidden = true; } else roll(b, s, k, n > was, k.ms('select')); k.say(n + ' unread'); };
  roll(b, '8', k);
  r.addEventListener('click', (e) => { const x = (e.target as Element).closest<HTMLElement>('[data-d]'); if (x) show(x.dataset.d === '0' ? 0 : n + Number(x.dataset.d)); }, { signal: k.signal });
  return { async play() { show(8); for (const v of [9, 10, 11, 10, 0, 1]) { await k.wait(560); show(v); } } };
};

const filter: Demo = (r, k) => {
  const F = ['All', 'Beats', 'Vocals', 'Loops'], KIND = [1, 2, 3, 1, 2, 3, 1, 1];
  r.innerHTML = `<div class="il-row il-row--l" role="group" aria-label="Type">${F.map((x, i) => `<button class="chip il-chip" type="button" aria-pressed="${!i}" data-f="${i}">${x}</button>`).join('')}</div><p class="il-note" data-n role="status"></p><ul class="il-grid">${KIND.map((c, i) => `<li data-c="${c}"><img src="${cover(i)}" alt="" width="120" height="120"><b>${SONGS[i % 6]}</b><small>${F[c]!.replace(/s$/, '')}</small></li>`).join('')}</ul>`;
  const all = $$(r, '.il-grid li'), list = $(r, '.il-grid');
  const pick = (f: number) => { $$(r, '[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.f) === f))); k.flip(() => $$(list, 'li'), () => list.replaceChildren(...all.filter((x) => !f || Number(x.dataset.c) === f))); $(r, '[data-n]').textContent = list.children.length + ' sounds'; };
  r.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-f]'); if (b) pick(Number(b.dataset.f)); }, { signal: k.signal }); pick(0);
  return { async play() { for (const f of [1, 3, 2, 0]) { pick(f); await k.wait(700); } } };
};

const remove: Demo = (r, k) => {
  r.innerHTML = `<ul class="il-list il-gone">${[0, 1, 2, 3].map((i) => `<li><span class="rowi">${facePic(FACES[i])}<span class="rowi__t"><b>${NAMES[i]}</b><small>${ROLES[i]}</small></span><button class="icon-btn" type="button" aria-label="Remove ${NAMES[i]}">${I.close}</button></span></li>`).join('')}</ul>`;
  const list = $(r, 'ul'), rows = () => $$(list, 'li');
  const out = async (li: HTMLElement) => {
    if (li.dataset.out) return; li.dataset.out = '1';
    const next = li.nextElementSibling as HTMLElement | null, focus = li.contains(document.activeElement);
    await k.go(li, [{ opacity: 1 }, { opacity: 0 }], 130, { ease: 'ease-in', fill: 'forwards' })?.finished.catch(() => undefined);
    k.flip(rows, () => li.remove(), k.ms('fold')); if (focus) (next ?? rows().at(-1))?.querySelector('button')?.focus();
    const name = $(li, 'b').textContent;
    toast(name + ' removed', { action: { label: 'Undo', run: () => { if (li.isConnected || k.signal.aborted) return; delete li.dataset.out; li.getAnimations().forEach((a) => a.cancel()); k.flip(rows, () => { if (next?.isConnected) next.before(li); else list.append(li); }, k.ms('fold')); $(li, 'button').focus(); } } });
  };
  list.addEventListener('click', (e) => { const li = (e.target as Element).closest('button')?.closest('li'); if (li) void out(li); }, { signal: k.signal });
  return { async play() { await out(rows()[1] ?? rows()[0]!); await k.wait(1000); document.querySelector<HTMLElement>('.toast__do')?.click(); } };
};

const sheet: Demo = (r, k) => {
  r.innerHTML = `<button class="btn-app btn-app--lg" type="button" data-o>Who’s in the Session</button><dialog class="sheet" id="il-sheet" aria-labelledby="il-sheet-h"><header class="sheet__head"><h2 id="il-sheet-h">In this Session</h2><button class="icon-btn" type="button" data-sheet-close aria-label="Close">${I.close}</button></header><div class="sheet__body"><ul class="il-list">${NAMES.map((n, i) => `<li><span class="rowi">${facePic(FACES[i])}<span class="rowi__t"><b>${n}</b><small>${i ? ROLES[i] : 'Hosting'}</small></span></span></li>`).join('')}</ul></div></dialog>`;
  const d = $<HTMLDialogElement>(r, 'dialog'); press(k, $(r, '[data-o]'), () => d.showModal());
  k.signal.addEventListener('abort', () => { if (d.open) d.close(); });
  return { async play() { if (d.open) { d.close(); await k.wait(400); } d.showModal(); await k.wait(1500); d.close(); } };
};

const toasts: Demo = (r, k) => {
  r.innerHTML = `<div class="il-row"><button class="btn-app btn-app--ghost" type="button" data-t="Link copied">Copy link</button><button class="btn-app btn-app--ghost" type="button" data-t="Saved">Save</button><button class="btn-app btn-app--ghost" type="button" data-u>Archive</button><button class="btn-app btn-app--ghost" type="button" data-e>Fail</button></div>`;
  $$(r, '[data-t]').forEach((b) => press(k, b, () => toast(b.dataset.t!)));
  press(k, $(r, '[data-u]'), () => toast('Archived', { action: { label: 'Undo', run: () => toast('Back in your inbox') } }));
  press(k, $(r, '[data-e]'), () => toast('Couldn’t save. Check your connection.', { error: true }));
  return { async play() { for (const b of $$(r, '.btn-app')) { b.click(); await k.wait(520); } } };
};

const confirming: Demo = (r, k) => {
  r.innerHTML = `<div class="il-row"><button class="btn-app btn-app--lg" type="button" data-c>Publish profile</button><button class="btn-app btn-app--ghost btn-app--lg" type="button" data-i>Save changes</button></div><p class="il-note">The large one is for something finished. A routine save answers inside its own button.</p>`;
  press(k, $(r, '[data-c]'), () => confirm('Profile updated')); press(k, $(r, '[data-i]'), (e) => inline(e.currentTarget as HTMLElement));
  return { async play() { $(r, '[data-i]').click(); await k.wait(1300); $(r, '[data-c]').click(); } };
};

const image: Demo = (r, k) => {
  r.innerHTML = `<div class="il-pics"><figure><span class="il-pic"><img alt=""></span><figcaption>Arrived quickly: simply there</figcaption></figure><figure><span class="il-pic il-pic--slow"><canvas width="24" height="16"></canvas><img alt=""></span><figcaption>Slow: soft first, then sharp</figcaption></figure></div>`;
  const src = '/images/studio-control-room-1400.jpg', [a, b] = $$<HTMLImageElement>(r, 'img'), c = $<HTMLCanvasElement>(r, 'canvas');
  const load = new Image(); load.src = src;
  const run = async () => {
    a!.removeAttribute('src'); b!.removeAttribute('src'); b!.style.opacity = '0'; await load.decode().catch(() => undefined);
    c.getContext('2d')!.drawImage(load, 0, 0, 24, 16); c.style.opacity = '0'; a!.src = src;
    c.style.opacity = '1'; k.go(c, [{ opacity: 0 }, { opacity: 1 }], k.ms('hover'));
    await k.wait(1100); b!.src = src; await b!.decode().catch(() => undefined); b!.style.opacity = '1';
    k.go(b!, [{ opacity: 0, filter: `blur(${k.blur}px)` }, { opacity: 1, filter: 'blur(0px)' }], k.ms('resolve'), { ease: 'ease-out' });
  };
  void run(); return { play: run };
};

const loading: Demo = (r, k) => {
  const row = (i: number) => `<li class="rowi">${facePic(FACES[i])}<span class="rowi__t"><b>${NAMES[i]}</b><small>${ROLES[i]}</small></span></li>`, bone = '<li class="rowi" aria-hidden="true"><span class="person__pic skel"></span><span class="rowi__t"><b class="skel">Someone here</b><small class="skel">Producer</small></span></li>';
  r.innerHTML = `<div class="il-row il-row--l"><button class="btn-app btn-app--ghost" type="button" data-a>Load people</button><button class="btn-app btn-app--ghost" type="button" data-b>Load nothing</button></div><div class="il-box"></div>`;
  const box = $(r, '.il-box'); let run = 0;
  const go = async (some: boolean) => {
    const me = ++run; box.innerHTML = `<ul class="il-list">${bone.repeat(4)}</ul>`; box.setAttribute('aria-busy', 'true'); await k.wait(1000); if (me !== run) return; box.removeAttribute('aria-busy');
    if (some) { box.innerHTML = `<ul class="il-list">${[0, 1, 2, 3].map(row).join('')}</ul>`; $$(box, '.rowi').forEach((x, i) => k.go(x, [{ opacity: 0 }, { opacity: 1 }], k.ms('hover'), { delay: k.gap(i) })); k.say('4 people'); }
    else { box.innerHTML = '<div class="state state--plain"><h2>Nobody here yet</h2><p>Invite someone you make music with.</p><div class="state__acts"><button class="btn-app" type="button">Invite someone</button></div></div>'; k.arrive([box.firstElementChild]); k.say('Nobody here yet'); }
  };
  press(k, $(r, '[data-a]'), () => void go(true)); press(k, $(r, '[data-b]'), () => void go(false)); void go(true);
  return { async play() { await go(true); await k.wait(900); await go(false); } };
};

const upload: Demo = (r, k) => {
  r.innerHTML = `<div class="il-up"><div class="il-up__h"><b>Night drive.wav</b><span data-s role="status"></span></div><div class="meter"><i></i></div><div class="il-row il-row--l"><button class="btn-app" type="button" data-go>Upload</button><button class="btn-app btn-app--ghost" type="button" data-bad>Drop the connection</button></div></div>`;
  const MB = 18.4, bar = $(r, '.meter i'), s = $(r, '[data-s]'), b = $(r, '[data-go]'); let run = 0, at = 0;
  const show = (f: number) => { bar.style.setProperty('--f', String(f)); s.textContent = `${(f * MB).toFixed(1)} of ${MB} MB`; };
  const start = async () => { const me = ++run; at = 0; b.textContent = 'Cancel'; while (at < 1) { show(at); await k.wait(160); if (me !== run) return; at = Math.min(1, at + 0.03 + 0.09 * Math.abs(Math.sin(at * 21))); } show(1); s.textContent = 'Finishing'; await k.wait(500); if (me !== run) return; s.textContent = 'Uploaded'; b.textContent = 'Upload again'; run++; at = 0; };
  press(k, b, () => { if (b.textContent === 'Cancel') { run++; at = 0; show(0); s.textContent = 'Canceled. Nothing was saved.'; b.textContent = 'Upload'; } else void start(); });
  press(k, $(r, '[data-bad]'), () => { if (b.textContent !== 'Cancel') return; run++; s.textContent = 'The connection dropped. Nothing was saved.'; b.textContent = 'Try again'; });
  s.textContent = MB + ' MB';
  return { play: start };
};

const link: Demo = (r, k) => {
  r.innerHTML = `<div class="il-chat"><p class="ms-off" data-l hidden role="status"></p><p class="il-bub">Send me the stems when you’re home</p><p class="il-bub il-bub--me">On my way</p></div><div class="il-row"><button class="btn-app btn-app--ghost" type="button" data-a>Drop it for a moment</button><button class="btn-app btn-app--ghost" type="button" data-b>Drop it for good</button></div>`;
  const line = linkLine($(r, '[data-l]'), k.signal); let run = 0;
  const drop = async (good: boolean) => { const me = ++run; for (let t = 1; t <= (good ? 3 : 2); t++) { const ms = good && t < 3 ? 1200 : waitFor(t); line({ up: false, tries: good && t === 3 ? 6 : t, at: Date.now() + ms }); if (good && t === 3) return; await k.wait(ms * k.slow); if (me !== run) return; } line({ up: true }); };
  press(k, $(r, '[data-a]'), () => void drop(false)); press(k, $(r, '[data-b]'), () => void drop(true));
  addEventListener('opus:reconnect', () => { run++; line({ up: true }); }, { signal: k.signal });
  return { play: () => drop(false) };
};

export const EVERYDAY: Record<string, Demo> = { press: buttons, hover, select, menu, fold, code, badge, filter, remove, sheet, toast: toasts, confirm: confirming, image, load: loading, upload, link };
