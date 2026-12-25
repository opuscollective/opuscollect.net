/** The Motion Playground's prototypes: things Opus does not do yet, or does more plainly (docs/motion-playground.md). */
import { $, $$, I, icon, press, type Demo } from './kit';
import { NAMES, ROLES, SONGS, cover, roll } from './everyday';
import { FACES, INVITES } from '@/data/lab/identity';
import { facePic } from '@/lib/person';
import { inviteHtml, type InviteState } from '@/lib/session-invite';
import { PICK } from '@/lib/look';
import night from '@/assets/lab/audio/night.mp3?url';

const theme = () => document.documentElement.dataset.theme ?? 'dark';

const bar: Demo = (r, k) => {
  const w = innerWidth < 961;
  r.classList.add('il-wide');
  r.innerHTML = `<div class="il-bar"><iframe title="Side bar" src="/lab/identity/frame?s=home&c=${PICK}&t=${theme()}&r=open&n=3"></iframe></div><div class="il-row"><button class="btn-app btn-app--ghost" type="button" data-a>Collapse</button><button class="btn-app btn-app--ghost" type="button" data-b>Create</button><a class="btn-app btn-app--quiet" href="/lab/sidebar" target="_top">Side bar playground</a></div>${w ? '<p class="il-note">Drawn at desktop size. Phones keep their own bar.</p>' : ''}`;
  const f = $<HTMLIFrameElement>(r, 'iframe'), tell = (m: object) => f.contentWindow?.postMessage(m, location.origin); let narrow = false;
  const a = $(r, '[data-a]'), flip = () => { narrow = !narrow; a.textContent = narrow ? 'Expand' : 'Collapse'; tell({ opusLab: 'rail', narrow }); };
  press(k, a, flip); press(k, $(r, '[data-b]'), () => tell({ opusLab: 'create' }));
  return { async play() { flip(); await k.wait(800); flip(); await k.wait(700); tell({ opusLab: 'create' }); await k.wait(1400); tell({ opusLab: 'create' }); } };
};

const header: Demo = (r, k) => {
  r.innerHTML = `<div class="il-scroll" tabindex="0" aria-label="A page to scroll"><header class="il-hd"><span class="il-hd__p" style="background-image:url('${FACES[1]}')"></span><div><b>${NAMES[1]}</b><small>${ROLES[1]} · Atlanta, Georgia</small></div><button class="btn-app btn-app--sm" type="button">Connect</button></header><ul class="il-list">${Array.from({ length: 12 }, (_, i) => `<li><span class="rowi"><img class="il-sq" src="${cover(i % 6)}" alt="" width="44" height="44"><span class="rowi__t"><b>${SONGS[i % 6]}</b><small>${NAMES[i % 6]}</small></span></span></li>`).join('')}</ul></div>`;
  const s = $(r, '.il-scroll'), h = $(r, '.il-hd');
  // It follows the finger: how far it has compacted is how far the page has moved, so it can stop anywhere.
  const at = () => h.style.setProperty('--c', String(k.mode === 'fluid' ? Math.min(1, s.scrollTop / 72) : Number(s.scrollTop > 36)));
  s.addEventListener('scroll', at, { signal: k.signal, passive: true }); at();
  return { async play() { s.scrollTo({ top: 0 }); await k.wait(200); for (let i = 1; i <= 30; i++) { s.scrollTop = i * 5; await k.wait(16); } await k.wait(600); for (let i = 30; i >= 0; i--) { s.scrollTop = i * 5; await k.wait(16); } } };
};

const themes: Demo = (r, k) => {
  r.innerHTML = `<div class="il-theme"><button class="btn-app btn-app--lg" type="button">${I.sun}Change theme</button><p class="il-note">A plain change is instant in the app. This is for the one moment somebody chooses it in Settings.</p></div>`;
  const b = $(r, 'button');
  const go = async () => {
    const d = document.documentElement, set = () => { d.dataset.theme = d.dataset.themePref = d.dataset.theme === 'dark' ? 'light' : 'dark'; };
    const start = (document as unknown as { startViewTransition?: (f: () => void) => { ready: Promise<void>; finished: Promise<void> } }).startViewTransition;
    if (!start || k.mode === 'off') { set(); return; }
    const c = b.getBoundingClientRect(), x = c.left + 30, y = c.top + c.height / 2, z = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)), t = start.call(document, set);
    await t.ready.catch(() => undefined);
    const a = d.animate(k.mode === 'fluid' ? { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${z}px at ${x}px ${y}px)`] } : { opacity: [0, 1] }, { duration: k.mode === 'fluid' ? 480 * k.lab.speed : 150, easing: 'cubic-bezier(.45,0,.2,1)', pseudoElement: '::view-transition-new(root)' }); a.playbackRate = k.slow;
    await t.finished.catch(() => undefined);
  };
  press(k, b, () => void go());
  return { async play() { await go(); await k.wait(700); await go(); } };
};

const order: Demo = (r, k) => {
  r.innerHTML = `<ol class="il-list il-order">${SONGS.slice(0, 5).map((s, i) => `<li data-id="${i}"><span class="rowi"><img class="il-sq" src="${cover(i)}" alt="" width="44" height="44" draggable="false"><span class="rowi__t"><b>${s}</b><small>${NAMES[i]}</small></span><span class="il-ud"><button class="icon-btn" type="button" data-m="-1" aria-label="Move ${s} up">${I.up}</button><button class="icon-btn" type="button" data-m="1" aria-label="Move ${s} down">${I.down}</button></span><button class="icon-btn il-grip" type="button" aria-label="Reorder ${s}" aria-describedby="il-oh">${I.grip}</button></span></li>`).join('')}</ol><p class="sr-only" id="il-oh">Use the up and down arrow keys, or press for buttons.</p>`;
  const list = $(r, 'ol'), rows = () => $$(list, 'li');
  const told = (li: HTMLElement) => k.say(`${$(li, 'b').textContent}, ${rows().indexOf(li) + 1} of ${rows().length}`);
  const move = (li: HTMLElement, by: number) => {
    const all = rows(), i = all.indexOf(li), to = Math.max(0, Math.min(all.length - 1, i + by)); if (i === to) return;
    const focus = document.activeElement as HTMLElement | null;
    k.flip(rows, () => { if (to > i) all[to]!.after(li); else all[to]!.before(li); }, k.ms('select')); if (focus && li.contains(focus)) focus.focus(); told(li);
  };
  list.addEventListener('keydown', (e) => { const g = (e.target as Element).closest('.il-grip'); if (g && /^Arrow(Up|Down)$/.test(e.key)) { e.preventDefault(); move(g.closest('li')!, e.key === 'ArrowUp' ? -1 : 1); } }, { signal: k.signal });
  let dragged = false;
  list.addEventListener('click', (e) => { const t = e.target as Element, m = t.closest<HTMLElement>('[data-m]'), g = t.closest('.il-grip'); if (m) move(m.closest('li')!, Number(m.dataset.m)); else if (g && !dragged) { const li = g.closest('li')!, on = !li.classList.contains('is-ud'); rows().forEach((x) => x.classList.toggle('is-ud', x === li && on)); } }, { signal: k.signal });
  list.addEventListener('pointerdown', (e) => {
    const g = (e.target as Element).closest<HTMLElement>('.il-grip'); if (!g || e.button) return;
    const li = g.closest('li')!, h = li.offsetHeight, from = rows().indexOf(li), y0 = e.clientY, all = rows(); let to = from, dy = 0; dragged = false;
    g.setPointerCapture(e.pointerId);
    const shift = () => all.forEach((x, i) => { if (x !== li) x.style.transform = i > from && i <= to ? `translateY(${-h}px)` : i < from && i >= to ? `translateY(${h}px)` : ''; });
    const mv = (ev: PointerEvent) => { dy = Math.max(-from * h - 12, Math.min((all.length - 1 - from) * h + 12, ev.clientY - y0)); if (!dragged && Math.abs(dy) < 4) return; if (!dragged) { dragged = true; list.classList.add('is-drag'); li.classList.add('is-lift'); rows().forEach((x) => x.classList.remove('is-ud')); } li.style.transform = `translateY(${dy}px)`; const n = Math.max(0, Math.min(all.length - 1, from + Math.round(dy / h))); if (n !== to) { to = n; shift(); } };
    const end = (ev: PointerEvent) => {
      g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', end); g.removeEventListener('pointercancel', end);
      if (!dragged) return;
      if (ev.type === 'pointercancel') { to = from; }
      const was = li.getBoundingClientRect(); list.classList.remove('is-drag'); all.forEach((x) => { x.style.transition = 'none'; x.style.transform = ''; }); li.classList.remove('is-lift');
      if (to > from) all[to]!.after(li); else if (to < from) all[to]!.before(li);
      void list.offsetHeight; all.forEach((x) => { x.style.transition = ''; });
      k.go(li, [{ transform: `translateY(${was.top - li.getBoundingClientRect().top}px)` }, { transform: 'none' }], k.ms('select'), { ease: k.spring }); told(li); setTimeout(() => { dragged = false; });
    };
    g.addEventListener('pointermove', mv); g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  }, { signal: k.signal });
  return { async play() { const a = rows()[3]!; move(a, -2); await k.wait(700); move(a, 2); } };
};

const swipe: Demo = (r, k) => {
  r.innerHTML = `<ul class="il-list il-swipe">${[0, 1, 2, 3].map((i) => `<li><div class="il-swipe__b" inert><span>Archive</span></div><div class="rowi il-swipe__f">${facePic(FACES[i])}<span class="rowi__t"><b>${NAMES[i]}</b><small>${['Sent the stems over', 'See you at nine', 'Which take?', 'Thank you'][i]}</small></span><details class="il-more"><summary class="icon-btn" aria-label="More for ${NAMES[i]}">${I.more}</summary><div class="menu"><button class="menu__row" type="button" data-arch>Archive</button><button class="menu__row" type="button" data-x>Mark unread</button></div></details></div></li>`).join('')}</ul>`;
  const list = $(r, 'ul'), rows = () => $$(list, 'li'), kept = list.innerHTML;
  const go = async (li: HTMLElement, x = 0) => { if (li.dataset.out) return; li.dataset.out = '1'; const f = $(li, '.il-swipe__f'); if (x) { f.style.transform = `translateX(${-li.offsetWidth}px)`; await k.go(f, [{ transform: `translateX(${x}px)` }, { transform: `translateX(${-li.offsetWidth}px)` }], k.ms('hover'))?.finished.catch(() => undefined); } else await k.go(li, [{ opacity: 1 }, { opacity: 0 }], k.ms('hover'), { fill: 'forwards' })?.finished.catch(() => undefined); const near = li.nextElementSibling ?? li.previousElementSibling, had = li.contains(document.activeElement); k.flip(rows, () => li.remove(), k.ms('fold')); if (had) near?.querySelector<HTMLElement>('summary')?.focus({ preventScroll: true }); k.say('Archived'); };
  list.addEventListener('click', (e) => { const t = e.target as Element, li = t.closest('li')!; if (t.closest('[data-arch]')) void go(li); else if (t.closest('[data-x]')) li.querySelector<HTMLElement>('summary')?.click(); }, { signal: k.signal });
  list.addEventListener('pointerdown', (e) => {
    const f = (e.target as Element).closest<HTMLElement>('.il-swipe__f'); if (!f || (e.target as Element).closest('button, summary, .menu')) return;
    const li = f.closest('li')!, x0 = e.clientX, y0 = e.clientY, w = li.offsetWidth; let dx = 0, live = false, v = 0, last = x0, at = e.timeStamp;
    const mv = (ev: PointerEvent) => { dx = ev.clientX - x0; if (!live) { if (Math.abs(ev.clientY - y0) > 10 && Math.abs(dx) < 10) return end(ev); if (Math.abs(dx) < 8) return; live = true; f.setPointerCapture(e.pointerId); li.classList.add('is-open'); } v = (ev.clientX - last) / Math.max(1, ev.timeStamp - at); last = ev.clientX; at = ev.timeStamp; const x = dx > 0 ? dx / 5 : dx; f.style.transform = `translateX(${x}px)`; li.classList.toggle('is-far', dx < -w * 0.35); };
    const end = (ev: PointerEvent) => { f.removeEventListener('pointermove', mv); f.removeEventListener('pointerup', end); f.removeEventListener('pointercancel', end); if (!live) return; const x = dx > 0 ? dx / 5 : dx; f.style.transform = ''; if (ev.type === 'pointerup' && (dx < -w * 0.35 || v < -0.6)) void go(li, x); else { k.go(f, [{ transform: `translateX(${x}px)` }, { transform: 'none' }], k.ms('fold'), { ease: k.spring }); li.classList.remove('is-far'); void k.wait(k.ms('fold')).then(() => li.classList.remove('is-open')); } };
    f.addEventListener('pointermove', mv); f.addEventListener('pointerup', end); f.addEventListener('pointercancel', end);
  }, { signal: k.signal });
  return { async play() { if (rows().length < 3) list.innerHTML = kept; const li = rows()[1]!, f = $(li, '.il-swipe__f'); li.classList.add('is-open'); const far = -li.offsetWidth * 0.5; const a = k.go(f, [{ transform: 'none' }, { transform: `translateX(${far}px)` }], 420, { fill: 'forwards' }); await k.wait(200); li.classList.add('is-far'); await a?.finished.catch(() => undefined); a?.cancel(); await go(li, far); } };
};

const fan: Demo = (r, k) => {
  const seven = [...FACES, null], who = [...NAMES, 'Someone in private'];
  const one = (id: string, n: number, more: number, label: string) => `<div class="il-ses"><div><b>${label}</b><small>Hosted by ${NAMES[0]}</small></div><button class="il-fan" type="button" data-fan aria-haspopup="dialog" aria-label="${n + more === 1 ? 'One person' : n + more + ' people'} in ${label}. See who" style="--n:${n + (more ? 1 : 0)}">${seven.slice(0, n).map((f, i) => `<span class="il-fan__f" style="--i:${i}">${facePic(f)}<em>${who[i]!.split(' ')[0]}</em></span>`).join('')}${more ? `<span class="il-fan__f" style="--i:${n}"><span class="il-fan__m">+${more}</span></span>` : ''}</button></div>`;
  r.innerHTML = `<div class="il-sess">${one('a', 5, 2, 'Late night recording')}${one('b', 3, 0, 'Writing room')}${one('c', 1, 0, 'Vocals')}</div><dialog class="sheet" aria-labelledby="il-f-h"><header class="sheet__head"><h2 id="il-f-h">In this Session</h2><button class="icon-btn" type="button" data-sheet-close aria-label="Close">${I.close}</button></header><div class="sheet__body"><ul class="il-list" data-who></ul></div></dialog>`;
  const d = $<HTMLDialogElement>(r, 'dialog');
  $$(r, '[data-fan]').forEach((b, x) => press(k, b, () => { const n = [6, 3, 1][x]!; $(d, '[data-who]').innerHTML = NAMES.slice(0, n).map((m, i) => `<li><span class="rowi">${facePic(FACES[i])}<span class="rowi__t"><b>${m}</b><small>${i ? ROLES[i] : 'Hosting'}</small></span></span></li>`).join('') + (x ? '' : `<li><span class="rowi">${facePic(null)}<span class="rowi__t"><b>One more person</b><small>They keep their Sessions private</small></span></span></li>`); d.showModal(); }));
  k.signal.addEventListener('abort', () => { if (d.open) d.close(); });
  return { async play() { for (const b of $$(r, '[data-fan]').slice(0, 2)) { b.classList.add('is-open'); await k.wait(1100); b.classList.remove('is-open'); await k.wait(300); } } };
};

const invite: Demo = (r, k) => {
  const steps: [number, InviteState | undefined, string][] = [[0, undefined, 'Invited'], [0, 'joining', 'Joining'], [3, undefined, 'In'], [11, undefined, 'Ended'], [10, 'failed', 'No connection'], [7, undefined, 'Full']];
  r.innerHTML = `<div class="ms lab-inv il-inv"></div><div class="il-row" role="group" aria-label="State">${steps.map((s, i) => `<button class="chip il-chip" type="button" aria-pressed="${!i}" data-i="${i}">${s[2]}</button>`).join('')}</div>`;
  const box = $(r, '.il-inv'); let at = 0, run = 0;
  const show = (i: number, first = false) => {
    const n = document.createElement('div'); n.innerHTML = inviteHtml(INVITES[steps[i]![0]]!.card, steps[i]![1]); const next = n.firstElementChild as HTMLElement, old = box.firstElementChild as HTMLElement | null, h = old?.offsetHeight ?? 0;
    // Each part that says something new arrives; each part that says the same is left exactly where it is.
    const same = new Set([...(old?.children ?? [])].map((c) => c.className.split(' ')[0] + c.innerHTML)), fresh = [...next.children].filter((c) => !same.has(c.className.split(' ')[0] + c.innerHTML));
    const focus = !!old && document.activeElement === old; if (old) old.replaceWith(next); else box.append(next); if (focus) next.focus();
    if (!first) { k.arrive(fresh, k.ms('select')); if (h && h !== next.offsetHeight) k.go(next, [{ clipPath: `inset(0 0 ${Math.max(0, next.offsetHeight - h)}px 0 round 20px)` }, { clipPath: 'inset(0 0 0 0 round 20px)' }], k.ms('fold')); }
    at = i; $$(r, '[data-i]').forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.i) === i))); if (!first) k.say(steps[i]![2]);
  };
  const join = async () => { const me = ++run; show(1); await k.wait(1000); if (me === run) show(2); };
  box.addEventListener('click', (e) => { e.preventDefault(); if ((at === 0 || at === 4) && (!e.detail || (e.target as Element).closest('.ms-card__b'))) void join(); }, { signal: k.signal });
  r.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-i]'); if (b) { run++; show(Number(b.dataset.i)); } }, { signal: k.signal }); show(0, true);
  return { async play() { run++; show(0); await k.wait(700); await join(); await k.wait(1000); show(3); } };
};

const player: Demo = (r, k) => {
  r.classList.add('il-wide');
  r.innerHTML = `<div class="il-pl"><div class="il-pl__page">${[0, 1, 2].map(() => `<span class="il-pl__row"></span>`).join('')}</div><section class="il-pl__full" aria-label="Player" hidden><button class="icon-btn" type="button" data-shut aria-label="Close the player">${I.down}</button><img src="${cover(0)}" alt="Cover" width="300" height="300"><h2>Night drive</h2><p>Example recording</p><input type="range" min="0" max="1000" value="0" aria-label="Position"><div class="il-pl__t"><span data-t>0:00</span><span data-d>0:00</span></div><button class="il-pl__go" type="button" data-play aria-label="Play">${I.play}</button></section>
    <div class="il-pl__mini"><button class="il-pl__open" type="button" data-open aria-label="Open the player"><img src="${cover(0)}" alt="" width="44" height="44"><span><b>Night drive</b><small>Example recording</small></span></button><button class="icon-btn" type="button" data-play aria-label="Play">${I.play}</button><i></i></div></div>`;
  const au = document.createElement('audio'); au.src = night; au.preload = 'metadata'; au.loop = true;
  const full = $(r, '.il-pl__full'), mini = $(r, '.il-pl__mini'), big = $(full, 'img'), small = $(mini, 'img'), range = $<HTMLInputElement>(r, 'input'), mm = (s: number) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const draw = () => { const f = au.duration ? au.currentTime / au.duration : 0; $(mini, 'i').style.transform = `scaleX(${f})`; range.value = String(f * 1000); range.style.setProperty('--f', String(f)); range.setAttribute('aria-valuetext', mm(au.currentTime)); $(r, '[data-t]').textContent = mm(au.currentTime); $(r, '[data-d]').textContent = mm(au.duration || 0); $$(r, '[data-play]').forEach((b) => { const on = !au.paused; if (b.dataset.on !== String(on)) { b.dataset.on = String(on); b.innerHTML = on ? I.pause : I.play; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); } }); };
  for (const e of ['timeupdate', 'play', 'pause', 'loadedmetadata', 'seeked']) au.addEventListener(e, draw);
  k.signal.addEventListener('abort', () => { au.pause(); au.removeAttribute('src'); });
  $$(r, '[data-play]').forEach((b) => press(k, b, () => { if (au.paused) void au.play().catch(() => undefined); else au.pause(); }));
  range.addEventListener('input', () => { if (au.duration) au.currentTime = (Number(range.value) / 1000) * au.duration; }, { signal: k.signal });
  const rest = () => [...full.children].filter((c) => c !== big);
  let going: Animation[] = [], open = false;
  // One object: the cover is measured where it is, moved to where it goes. Turned round midway, it starts from where it had got to.
  const turn = (to: boolean) => {
    if (to === open) return; open = to;
    const at = (going.length ? big : to ? small : big).getBoundingClientRect(); going.forEach((a) => a.cancel()); going = [];
    full.hidden = false; mini.classList.toggle('is-away', to);
    const add = (a: Animation | null) => { if (a) going.push(a); };
    if (to) {
      add(k.from(big, at, k.ms('share'), ['8px', '14px'])); add(k.go(full, [{ backgroundColor: 'transparent' }, { backgroundColor: getComputedStyle(full).backgroundColor }], k.ms('share')));
      rest().forEach((c, i) => add(k.go(c, [{ opacity: 0, transform: `translateY(${k.far * 1.5}px)` }, { opacity: 1, transform: 'none' }], k.ms('share'), { delay: k.gap(i) }))); if (r.contains(document.activeElement)) $(full, '[data-shut]').focus({ preventScroll: true });
      Promise.all(going.map((a) => a.finished)).then(() => { going = []; }).catch(() => undefined);
    } else {
      const s = small.getBoundingClientRect(), b = big.getBoundingClientRect(); big.style.transformOrigin = '0 0';
      const end = { transform: `translate(${s.left - b.left}px, ${s.top - b.top}px) scale(${s.width / b.width})`, borderRadius: '24px' };
      add(k.go(big, [{ transform: `translate(${at.left - b.left}px, ${at.top - b.top}px) scale(${at.width / b.width})`, borderRadius: '14px' }, end], k.ms('share') * 0.85, { ease: 'cubic-bezier(.32,.72,0,1)', fill: 'forwards' }));
      rest().forEach((c) => add(k.go(c, [{ opacity: 1 }, { opacity: 0 }], k.ms('hover'), { fill: 'forwards' }))); add(k.go(full, [{ backgroundColor: getComputedStyle(full).backgroundColor }, { backgroundColor: 'transparent' }], k.ms('share') * 0.85, { fill: 'forwards' }));
      const mine = going; Promise.all(mine.map((a) => a.finished)).then(() => { if (open) return; full.hidden = true; mine.forEach((a) => a.cancel()); going = []; }).catch(() => undefined); if (full.contains(document.activeElement)) $(mini, '[data-open]').focus({ preventScroll: true });
    }
  };
  press(k, $(r, '[data-open]'), () => turn(true)); press(k, $(r, '[data-shut]'), () => turn(false));
  full.addEventListener('keydown', (e) => { if (e.key === 'Escape') turn(false); }, { signal: k.signal }); draw();
  return { async play() { turn(true); await k.wait(1500); turn(false); await k.wait(700); turn(true); await k.wait(130); turn(false); } };
};

const person: Demo = (r, k) => {
  r.innerHTML = `<div class="il-pf"><ul class="il-people">${[0, 1, 2, 3, 4, 5].map((i) => `<li><button type="button" data-p="${i}"><span class="il-face" style="background-image:url('${FACES[i]}')"></span><b>${NAMES[i]}</b><small>${ROLES[i]}</small></button></li>`).join('')}</ul><article class="il-prof" hidden><button class="icon-btn" type="button" data-back aria-label="Back">${I.back}</button><span class="il-face il-face--xl"></span><h2 tabindex="-1"></h2><p data-role></p><div class="il-row"><button class="btn-app" type="button">Connect</button><button class="btn-app btn-app--ghost" type="button">Message</button></div><div class="il-prof__w">${[0, 2, 3].map((i) => `<img src="${cover(i)}" alt="" width="110" height="110">`).join('')}</div></article></div>`;
  const list = $(r, '.il-people'), prof = $(r, '.il-prof'), big = $(prof, '.il-face'); let from: HTMLElement | null = null, going: Animation | null = null;
  const open = (b: HTMLElement) => { const i = Number(b.dataset.p); from = b; const a = $(b, '.il-face').getBoundingClientRect(); big.style.backgroundImage = `url('${FACES[i]}')`; $(prof, 'h2').textContent = NAMES[i]!; $(prof, '[data-role]').textContent = ROLES[i] + ' · Birmingham, Alabama'; list.hidden = true; prof.hidden = false; going = k.from(big, a); k.arrive([...prof.children].filter((c) => c !== big), k.ms('share')); $(prof, 'h2').focus({ preventScroll: true }); };
  const back = () => { if (!from) return; const a = big.getBoundingClientRect(); going?.cancel(); prof.hidden = true; list.hidden = false; const f = $(from, '.il-face'); k.from(f, a); from.closest('li')!.style.zIndex = '1'; $$(list, 'li').forEach((li) => { if (!li.contains(f)) k.go(li, [{ opacity: 0 }, { opacity: 1 }], k.ms('select')); else k.arrive([...li.querySelectorAll('b, small')], k.ms('select')); }); from.focus({ preventScroll: true }); from = null; };
  $$(r, '[data-p]').forEach((b) => press(k, b, () => open(b))); press(k, $(r, '[data-back]'), back);
  return { async play() { if (from) back(); open($$(r, '[data-p]')[4]!); await k.wait(1300); back(); } };
};

const count: Demo = (r, k) => {
  const T = ['Weekly Active Creatives', 'Sessions this week', 'Sounds published'], D: Record<string, number[]> = { Week: [1284, 96, 212], Month: [3907, 418, 980], Year: [12460, 5031, 11204] };
  r.innerHTML = `<div class="il-row il-row--l" role="group" aria-label="Range">${Object.keys(D).map((x, i) => `<button class="chip il-chip" type="button" aria-pressed="${!i}" data-r="${x}">${x}</button>`).join('')}<button class="btn-app btn-app--quiet btn-app--sm" type="button" data-one>One more</button></div><div class="il-stats">${T.map((t) => `<div><small>${t}</small><b data-v></b></div>`).join('')}</div><p class="il-note">Example numbers.</p>`;
  let now = [...D.Week!]; const cells = $$(r, '[data-v]'), f = (n: number) => n.toLocaleString('en-US');
  const show = (to: number[]) => { cells.forEach((c, i) => roll(c, f(to[i]!), k, to[i]! >= now[i]!)); now = [...to]; };
  cells.forEach((c, i) => roll(c, f(now[i]!), k));
  const pick = (x: string) => { $$(r, '[data-r]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.r === x))); show(D[x]!); };
  r.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-r]'); if (b) pick(b.dataset.r!); }, { signal: k.signal }); press(k, $(r, '[data-one]'), () => show([now[0]! + 1, now[1]!, now[2]! + 1]));
  return { async play() { pick('Week'); for (const s of ['Month', 'Year', 'Week']) { await k.wait(900); pick(s); } await k.wait(900); $(r, '[data-one]').click(); } };
};

/* ---------- experiments ---------- */
const flap: Demo = (r, k) => {
  const L = ['SESSION OPEN', 'BIRMINGHAM  ', 'THE MAKING  '], G = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  r.innerHTML = `<div class="il-flap" role="img" aria-label="${L[0]}">${[...L[0]!].map((c) => `<span aria-hidden="true">${c}</span>`).join('')}</div><button class="btn-app btn-app--ghost" type="button">Next</button>`;
  const cells = $$(r, '.il-flap span'); let at = 0, run = 0;
  const next = async () => { const me = ++run, to = L[++at % L.length]!; $(r, '.il-flap').setAttribute('aria-label', to.trim()); if (k.mode !== 'fluid') { cells.forEach((c, i) => { c.textContent = to[i]!; }); return; } await Promise.all(cells.map(async (c, i) => { await k.wait(i * 28); for (let s = 5; s >= 0; s--) { if (me !== run) return; c.textContent = s ? G[(G.indexOf(to[i]!) - s + 27) % 27]! : to[i]!; k.go(c, [{ transform: 'rotateX(-70deg)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], 60, { ease: 'linear' }); await k.wait(62); } })); };
  press(k, $(r, 'button'), () => void next()); return { play: next };
};
const light: Demo = (r, k) => {
  r.innerHTML = `<div class="il-lights">${[0, 1, 2].map((i) => `<button class="il-lit" type="button"><img src="${cover(i + 2)}" alt="" width="64" height="64"><b>${SONGS[i + 2]}</b><small>${NAMES[i + 2]}</small></button>`).join('')}</div>`;
  const all = $$(r, '.il-lit'), at = (x: number, y: number) => all.forEach((e) => { const b = e.getBoundingClientRect(); e.style.setProperty('--x', x - b.left + 'px'); e.style.setProperty('--y', y - b.top + 'px'); });
  r.addEventListener('pointermove', (e) => { if (k.mode === 'fluid') at(e.clientX, e.clientY); }, { signal: k.signal });
  return { async play() { const b = $(r, '.il-lights').getBoundingClientRect(); for (let i = 0; i <= 70; i++) { at(b.left + (b.width * i) / 70, b.top + b.height * (0.5 + 0.4 * Math.sin(i / 9))); await k.wait(16); } } };
};
const depth: Demo = (r, k) => {
  r.classList.add('il-wide');
  r.innerHTML = `<div class="il-depth" tabindex="0" aria-label="Covers">${[0, 1, 2, 3, 4, 5, 2, 3].map((i) => `<img src="${cover(i)}" alt="${SONGS[i]}" width="200" height="200" draggable="false">`).join('')}</div>`;
  const b = $(r, '.il-depth'), draw = () => { const m = b.getBoundingClientRect().left + b.clientWidth / 2; $$(b, 'img').forEach((e) => { const c = b.offsetLeft - b.scrollLeft + e.offsetLeft - b.offsetLeft + e.offsetWidth / 2 + b.getBoundingClientRect().left, d = Math.max(-1, Math.min(1, (c - m) / (b.clientWidth / 2))); e.style.transform = k.mode === 'fluid' ? `perspective(700px) rotateY(${-d * 38 * k.lab.amount}deg) scale(${1 - Math.abs(d) * 0.16 * k.lab.amount})` : ''; }); };
  b.addEventListener('scroll', draw, { signal: k.signal, passive: true }); requestAnimationFrame(draw);
  return { async play() { const max = Math.min(620, b.scrollWidth - b.clientWidth); for (let i = 0; i <= 120; i++) { b.scrollLeft = max * (0.5 - 0.5 * Math.cos((i / 60) * Math.PI)); await k.wait(16); } } };
};
const compare: Demo = (r, k) => {
  r.innerHTML = `<div class="il-cmp"><img src="/images/studio-control-room-1400.jpg" alt="Studio, after" width="640" height="420" draggable="false"><img class="il-cmp__a" src="/images/studio-control-room-1400.jpg" alt="Studio, before" width="640" height="420" draggable="false"><input type="range" min="0" max="100" value="50" aria-label="How much of before is shown"><i>${icon('<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>')}</i></div>`;
  const b = $(r, '.il-cmp'), i = $<HTMLInputElement>(r, 'input'), set = (v: number) => { i.value = String(v); b.style.setProperty('--v', v + '%'); }; i.addEventListener('input', () => set(Number(i.value)), { signal: k.signal }); set(50);
  return { async play() { for (let n = 0; n <= 80; n++) { set(50 + 38 * Math.sin((n / 80) * Math.PI * 2)); await k.wait(16); } } };
};
const dither: Demo = (r, k) => {
  r.innerHTML = `<canvas class="il-dither" width="240" height="240" role="img" aria-label="An album cover"></canvas><button class="btn-app btn-app--ghost" type="button">Resolve</button>`;
  const c = $<HTMLCanvasElement>(r, 'canvas'), g = c.getContext('2d', { willReadFrequently: true })!, im = new Image(); im.src = cover(0); const B = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  let src: ImageData | null = null, run = 0;
  const draw = (t: number) => { if (!src) return; const o = new ImageData(240, 240); for (let y = 0; y < 240; y++) for (let x = 0; x < 240; x++) { const p = (y * 240 + x) * 4, q = ((y - (y % 3)) * 240 + x - (x % 3)) * 4, l = src.data[q]! * 0.3 + src.data[q + 1]! * 0.59 + src.data[q + 2]! * 0.11, d = l > (B[(Math.floor(y / 3) % 4) * 4 + (Math.floor(x / 3) % 4)]! + 0.5) * 16 ? 235 : 14; for (let z = 0; z < 3; z++) o.data[p + z] = d + (src.data[p + z]! - d) * t; o.data[p + 3] = 255; } g.putImageData(o, 0, 0); };
  const go = async () => { const me = ++run; await im.decode().catch(() => undefined); const s = Math.min(im.naturalWidth, im.naturalHeight); g.drawImage(im, (im.naturalWidth - s) / 2, 0, s, s, 0, 0, 240, 240); src = g.getImageData(0, 0, 240, 240); if (k.mode !== 'fluid') { draw(1); return; } draw(0); await k.wait(500); for (let i = 1; i <= 40; i++) { if (me !== run) return; draw((i / 40) ** 2); await k.wait(18); } };
  press(k, $(r, 'button'), () => void go()); void go(); return { play: go };
};
export const SIGNATURE: Record<string, Demo> = { bar, header, theme: themes, order, swipe, fan, invite, player, person, count, flap, light, depth, compare, dither };
