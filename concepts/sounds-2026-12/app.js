/* Opus Sound Library concept: app. Plain JS, hash routes, everything in memory. */
(function () {
  'use strict';
  var D = window.DATA, A2 = window.Audio2, FACES = window.FACES || {}, ART = window.ART || {};
  var root = document.getElementById('root'), app = document.getElementById('app');
  var main, topbar, tabbar, rail, miniEl, sheetEl, scrimEl, toastEl, io;

  var S = {
    theme: 'dark', device: '', nav: 'B', q: '', sq: '', scope: 'all', pinAll: false, ui: {}, sort: 'relevant',
    saved: new Set(D.SAVED), cols: D.COLLECTIONS.map(function (c) { return { id: c.id, name: c.name, items: c.items.slice() }; }),
    libSeg: 'explore', sess: 'sounds', profEx: 'artist', profChip: '', editCol: false, queue: null, qi: 0, hist: 0, up: null, pend: null, tapT: [], revoked: {}, removed: {}
  };
  ['sounds', 'people', 'sessions', 'services', 'studios', 'groups'].forEach(function (k) { S.ui[k] = {}; });
  var nUp = 0;

  /* ---------- small helpers ---------- */
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem('opus-sl-' + k); localStorage.setItem('opus-sl-' + k, v); } catch (e) {} return null; }
  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function typeOf(k) { return D.TYPES.filter(function (t) { return t.key === k; })[0]; }
  function person(id) { return D.PBY[id]; }
  function typeLabel(s) { return typeOf(s.type).label; }
  function pl(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
  function fmtDur(x) { if (x < 1) return x.toFixed(1) + 's'; var m = Math.floor(x / 60), s = Math.floor(x % 60); return m + ':' + (s < 10 ? '0' : '') + s; }
  function shortKey(k) { return k ? k.replace('minor', 'min').replace('major', 'maj') : ''; }
  function ago(d) { return d < 1 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'; }
  function sounds() { return D.SOUNDS.filter(function (s) { return !S.removed[s.id]; }); }
  function sbyid(id) { return D.SBY[id]; }
  function isMine(s) { return s.owner === D.ME; }
  function visible(s) { return s.audience === 'public'; }
  function placeOf(p) { return D.STATE[p.city] || p.city; }

  var IC = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    sounds: '<path d="M4 10v4M8 6v12M12 3v18M16 8v8M20 10v4"/>',
    sessions: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18.5 14.5c1.6.9 2.5 2.8 2.5 5.5"/>',
    profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
    messages: '<path d="M4 5h16v11H9l-5 4z"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', bookmark: '<path d="M6 4h12v17l-6-4.5L6 21z"/>',
    share: '<path d="M12 15V4M8 8l4-4 4 4M5 12v7h14v-7"/>', download: '<path d="M12 4v11M8 11l4 4 4-4M5 20h14"/>',
    dots: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    sliders: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    back: '<path d="M15 5l-7 7 7 7"/>', up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    dash: '<path d="M6 12h12"/>'
  };
  function ico(n, cls) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"' + (cls ? ' class="' + cls + '"' : '') + ' aria-hidden="true">' + IC[n] + '</svg>'; }
  var PLAYSVG = '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>';
  function seal() { return '<svg class="seal" viewBox="0 0 24 24" aria-label="Verified"><path fill="currentColor" d="M12 1.8l2.4 1.7 2.9-.1 1 2.8 2.4 1.7-.9 2.8.9 2.8-2.4 1.7-1 2.8-2.9-.1L12 22.2l-2.4-1.7-2.9.1-1-2.8L3.3 16l.9-2.8-.9-2.8 2.4-1.7 1-2.8 2.9.1z"/><path d="M8 12.2l2.7 2.7L16 9.6" fill="none" style="stroke:var(--bg)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  var GLY = {
    demo: '<path d="M3 12v0M6 9v6M9 5v14M12 8v8M15 10v4"/><path d="M18 12h3" stroke-dasharray="1 2.5"/>',
    verse: '<path d="M4 8h16M4 12h8M4 16h16"/><path d="M14 12h6" stroke-dasharray="1.5 2.5"/>',
    remix: '<path d="M4 9a6 6 0 0 1 10-3l3 3M20 15a6 6 0 0 1-10 3l-3-3M17 5v4h-4M7 19v-4h4"/>',
    beat: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    melody: '<path d="M9 18V6l10-2v12"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="16" r="2.2"/>',
    drums: '<ellipse cx="12" cy="9" rx="8" ry="3"/><path d="M4 9v7c0 1.7 3.6 3 8 3s8-1.3 8-3V9"/>',
    sample: '<path d="M3 12c1.5-6 3-6 4.5 0s3 6 4.5 0 3-6 4.5 0 3 6 4.5 0"/>',
    oneshot: '<path d="M12 4v16M7 10v4M17 10v4"/>', vocal: IC.mic, stem: '<path d="M4 6h16M4 10h12M4 14h16M4 18h9"/>',
    pack: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>'
  };
  function glyph(k, cls) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" class="' + (cls || 'g') + '" aria-hidden="true">' + GLY[k] + '</svg>'; }

  /* ---------- artwork ---------- */
  var PAL = ['#3b3a38', '#6b5d52', '#8a7f74', '#52606b', '#7d8a8f', '#a39889', '#5d6b5a', '#7a5f66', '#c9c0b3', '#2b3036'];
  var genCache = {};
  function genArt(id) {
    if (genCache[id]) return genCache[id];
    var h = hash(id), r = function (n) { h = Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0; return h % n; };
    var bg = PAL[r(10)], a = PAL[r(10)], b = PAL[r(10)], c = PAL[r(10)], sh = '';
    for (var i = 0; i < 3; i++) {
      var k = r(3), col = [a, b, c][i];
      if (k === 0) sh += '<circle cx="' + (20 + r(60)) + '" cy="' + (20 + r(60)) + '" r="' + (14 + r(24)) + '" fill="' + col + '" opacity=".85"/>';
      else if (k === 1) sh += '<rect x="' + r(50) + '" y="' + r(50) + '" width="' + (28 + r(40)) + '" height="' + (28 + r(40)) + '" fill="' + col + '" opacity=".8"/>';
      else sh += '<path d="M0 ' + (40 + r(50)) + ' Q50 ' + r(100) + ' 100 ' + (30 + r(60)) + ' V100 H0z" fill="' + col + '" opacity=".8"/>';
    }
    return (genCache[id] = '<svg viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><rect width="100" height="100" fill="' + bg + '"/>' + sh + '</svg>');
  }
  function artHtml(s) {
    if (s.art) return '<img src="' + s.art + '" alt="">';
    if (s.gen) return genArt(s.id);
    return '<canvas class="wf" data-id="' + s.id + '" data-mode="tile"></canvas>';
  }
  function face(p, size, cls) {
    var st = 'width:' + size + 'px;height:' + size + 'px';
    return p && p.photo ? '<img class="pc ' + (cls || '') + '" style="' + st + '" src="' + p.photo + '" alt="">' : '<span class="pc pc--blank ' + (cls || '') + '" style="' + st + '"></span>';
  }
  function faces(ids, size) { return '<span class="faces">' + ids.map(function (i) { return face(person(i), size || 28); }).join('') + '</span>'; }

  /* ---------- waveform canvases ---------- */
  var textRGB = '244,244,244';
  function peaksOf(c) { var id = c.dataset.id; if (id === '__up') return S.up && S.up.peaks; return A2.peaks(id); }
  function paintCanvas(c) {
    var w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    var dpr = window.devicePixelRatio || 1, W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    var g = c.getContext('2d'); g.clearRect(0, 0, W, H);
    var pk = peaksOf(c), cur = A2.current(), real = c.dataset.id === '__up' ? '__up' : A2.real(c.dataset.id);
    var prog = (cur.id === real && cur.dur) ? cur.pos / cur.dur : (c.dataset.mode === 'tile' ? -1 : -1);
    var mode = c.dataset.mode, step = 2 * dpr, mid = H / 2, rgb = textRGB;
    c.classList.toggle('is-flat', !pk); c.style.opacity = pk ? 1 : 0.5;
    g.lineCap = 'round'; g.lineWidth = Math.max(1, dpr);
    for (var x = dpr; x < W - 1; x += step) {
      var a = pk ? pk[Math.min(239, Math.floor(x / W * 240))] : 0.015, hh = Math.max(dpr, a * (mid - 2 * dpr));
      var played = prog >= 0 && x / W <= prog;
      g.strokeStyle = 'rgba(' + rgb + ',' + (played ? 1 : (mode === 'tile' ? 0.55 : 0.28)) + ')';
      g.beginPath(); g.moveTo(x, mid - hh); g.lineTo(x, mid + hh); g.stroke();
    }
    if (prog > 0 && mode !== 'tile') { g.strokeStyle = 'rgb(' + rgb + ')'; g.lineWidth = dpr; g.beginPath(); g.moveTo(Math.round(prog * W) + .5, 0); g.lineTo(Math.round(prog * W) + .5, H); g.stroke(); }
  }
  function paintAll(only) {
    var cs = rgbOfText(); textRGB = cs;
    $$('canvas.wf', app).forEach(function (c) { if (only && (c.dataset.id === '__up' ? '__up' : A2.real(c.dataset.id)) !== only) return; paintCanvas(c); });
  }
  function rgbOfText() { return root.dataset.theme === 'dark' ? '244,244,244' : '26,26,26'; }
  function observeCanvases() {
    if (io) io.disconnect();
    io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { var id = e.target.dataset.id; if (id !== '__up') A2.request(id); io.unobserve(e.target); } }); }, { root: main, rootMargin: '200px' });
    $$('canvas.wf', main).forEach(function (c) { io.observe(c); });
    $$('canvas.wf', app).forEach(function (c) { if (!main.contains(c) && c.dataset.id !== '__up') A2.request(c.dataset.id); });
    paintAll();
  }
  A2.onpeaks(function (id) { paintAll(id); });
  A2.ontick(function (cur) { paintAll(cur.id); tickUI(cur); });

  /* ---------- toast + sheets ---------- */
  var toastT;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add('is-on'); clearTimeout(toastT); toastT = setTimeout(function () { toastEl.classList.remove('is-on'); }, 2200); }
  var shBack = null;
  function openSheet(title, body, foot) {
    sheetEl.innerHTML = '<div class="sheet__handle"></div><div class="sheet__head"><h3>' + esc(title) + '</h3><button class="ib" data-act="closesheet" aria-label="Close">' + ico('x') + '</button></div><div class="sheet__body">' + body + '</div>' + (foot ? '<div class="sheet__foot">' + foot + '</div>' : '');
    sheetEl.setAttribute('role', 'dialog'); sheetEl.setAttribute('aria-label', title);
    scrimEl.classList.add('is-on'); void sheetEl.offsetWidth; sheetEl.classList.add('is-on');
  }
  function closeSheet() { sheetEl.classList.remove('is-on'); scrimEl.classList.remove('is-on'); shBack = null; S.pend = null; }
  function sheetOpen() { return sheetEl.classList.contains('is-on'); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && sheetOpen()) closeSheet(); });

  /* ---------- query parser (deterministic, no AI) ---------- */
  var SPEC_MAP = { 'mixing engineer': 'Mixing Engineer', producer: 'Producer', vocalist: 'Vocalist', singer: 'Vocalist', songwriter: 'Songwriter', guitarist: 'Guitarist', dj: 'DJ', 'recording artist': 'Recording Artist' };
  var INST_MAP = { guitar: 'Guitar', keys: 'Keys', keyboard: 'Keys', piano: 'Keys', rhodes: 'Keys', drums: 'Drums', bass: 'Bass', strings: 'Strings', synth: 'Synth', vocals: 'Vocals', vocal: 'Vocals', brass: 'Brass', horns: 'Brass', horn: 'Brass' };
  var GENRE_MAP = { 'hip-hop': 'Hip-hop', 'hip hop': 'Hip-hop', hiphop: 'Hip-hop', 'r&b': 'R&B', rnb: 'R&B', afrobeats: 'Afrobeats', afrobeat: 'Afrobeats', jazz: 'Jazz', house: 'House', pop: 'Pop', soul: 'Soul', trap: 'Trap', gospel: 'Gospel', indie: 'Indie' };
  var NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLAT = { Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#' };
  function normNote(l, acc) { var n = l.toUpperCase() + (acc === '♯' ? '#' : acc === '♭' || acc === 'b' ? 'b' : acc || ''); return FLAT[n] || n; }
  var STOP = { in: 1, a: 1, the: 1, for: 1, and: 1, with: 1, of: 1, sounds: 1, sound: 1, people: 1, music: 1, some: 1, to: 1, on: 1, at: 1, near: 1, by: 1 };
  function parseQuery(q) {
    var work = q.toLowerCase(), facts = [], loop = null;
    function eat(re, make) {
      var m; re.lastIndex = 0;
      while ((m = re.exec(work))) {
        var f = make(m); if (!f) { if (m[0].length === 0) re.lastIndex++; continue; }
        f.raw = q.substr(m.index, m[0].length).trim(); facts.push(f);
        work = work.slice(0, m.index) + new Array(m[0].length + 1).join(' ') + work.slice(m.index + m[0].length);
        if (!re.global) break;
      }
    }
    var has = function (k) { return facts.some(function (f) { return f.k === k; }); };
    eat(/\b(?:under|below|less than|up to|max)\s*\$?\s*(\d{2,4})\b/g, function (m) { return { k: 'price', max: +m[1], label: 'Under $' + m[1] }; });
    eat(/\b(\d{2,3})\s*(?:-|to)\s*(\d{2,3})\s*bpm\b/g, function (m) { return { k: 'bpm', min: +m[1], max: +m[2], label: m[1] + ' to ' + m[2] + ' BPM' }; });
    eat(/\b(\d{2,3})\s*bpm\b/g, function (m) { return { k: 'bpm', min: +m[1], max: +m[1], label: m[1] + ' BPM' }; });
    eat(/\b([a-g])\s?([#♯b♭]?)\s*(major|minor|maj|min)\b/g, function (m) { var n = normNote(m[1], m[2]), mode = m[3].slice(0, 3) === 'maj' ? 'major' : 'minor'; return { k: 'key', note: n, mode: mode, label: n + ' ' + mode }; });
    eat(/\bin\s+([a-g])([#b]?)m\b/g, function (m) { var n = normNote(m[1], m[2]); return { k: 'key', note: n, mode: 'minor', label: n + ' minor' }; });
    eat(/\b(mixing engineers?|producers?|vocalists?|singers?|songwriters?|guitarists?|djs?|recording artists?)\b/g, function (m) { var k = m[1].replace(/s$/, ''); return { k: 'spec', v: SPEC_MAP[k], label: SPEC_MAP[k] }; });
    eat(/\b(female|male)\b(?:\s+vocals?)?/g, function (m) { var v = m[1] === 'female' ? 'Female vocals' : 'Male vocals'; return { k: 'voice', v: v, label: v }; });
    var T = function (types, label) { return function () { return { k: 'type', types: types, label: label }; }; };
    eat(/\bopen verses?\b/g, T(['verse'], 'Open verse'));
    eat(/\bone[- ]?shots?\b/g, T(['oneshot'], 'One-shot'));
    eat(/\bdrum loops?\b/g, T(['drums'], 'Drum loop'));
    eat(/\bmelodic loops?\b/g, T(['melody'], 'Melodic loop'));
    eat(/\b(?:vocal samples?|acap+ellas?)\b/g, T(['vocal'], 'Vocal'));
    eat(/\b(?:sound )?packs?\b/g, T(['pack'], 'Sound pack'));
    eat(/\bstems?\b/g, T(['stem'], 'Stems'));
    eat(/\b(?:instrumentals?|beats?)\b/g, T(['beat'], 'Instrumental'));
    eat(/\b(?:unfinished(?: songs?)?|demos?)\b/g, T(['demo'], 'Unfinished song'));
    eat(/\bremix(?:es)?\b/g, T(['remix'], 'Remix opportunity'));
    eat(/\bsamples?\b/g, T(['sample'], 'Sample'));
    eat(/\bloops?\b/g, function () { return { k: 'type', types: ['melody', 'drums'], label: 'Loops', loop: true }; });
    eat(/\b(guitars?|keys|keyboards?|piano|rhodes|drums|bass|strings|synths?|vocals?|brass|horns?)\b/g, function (m) { var k = m[1].replace(/s$/, '').replace('key', 'keys'); var v = INST_MAP[m[1]] || INST_MAP[k] || INST_MAP[m[1].replace(/s$/, '')]; return v ? { k: 'inst', v: v, label: v } : null; });
    eat(/\b(hip[- ]?hop|r&b|rnb|afrobeats?|jazz|house|pop|soul|trap|gospel|indie)\b/g, function (m) { return { k: 'genre', v: GENRE_MAP[m[1].replace(' ', '-')] || GENRE_MAP[m[1]], label: GENRE_MAP[m[1].replace(' ', '-')] || GENRE_MAP[m[1]] }; });
    eat(/\b(dark|warm|dreamy|hard|uplifting|moody|smooth)\b/g, function (m) { var v = m[1][0].toUpperCase() + m[1].slice(1); return { k: 'mood', v: v, label: v }; });
    eat(/\b(?:in\s+)?(birmingham|atlanta|london|lagos|toronto|nashville|los angeles)\b/g, function (m) { var v = m[1].replace(/\b\w/g, function (c) { return c.toUpperCase(); }); return { k: 'city', v: v, label: v }; });
    eat(/\bfree\b/g, function () { return { k: 'free', label: 'Free' }; });
    if (!has('bpm')) eat(/\b(\d{2,3})\b/g, function (m) { var n = +m[1]; if (n < 60 || n > 200 || !(has('type') || has('inst') || has('genre') || has('mood'))) return null; return { k: 'bpm', min: n, max: n, label: n + ' BPM' }; });
    /* "loops" with an instrument is a melodic loop (or a drum loop for drums) */
    facts.forEach(function (f) { if (f.loop) { var ins = facts.filter(function (x) { return x.k === 'inst'; })[0]; if (ins) { f.types = ins.v === 'Drums' ? ['drums'] : ['melody']; f.label = ins.v === 'Drums' ? 'Drum loop' : 'Melodic loop'; if (ins.v === 'Drums') facts.splice(facts.indexOf(ins), 1); } } });
    var words = work.split(/\s+/).filter(function (w) { return w && !STOP[w]; });
    var P = { facts: facts, words: words, e: {} }, e = P.e;
    facts.forEach(function (f) {
      if (f.k === 'type') e.types = (e.types || []).concat(f.types);
      else if (f.k === 'bpm') e.bpm = { min: f.min, max: f.max };
      else if (f.k === 'key') e.key = { note: f.note, mode: f.mode };
      else if (f.k === 'inst') (e.insts = e.insts || []).push(f.v);
      else if (f.k === 'genre') (e.genres = e.genres || []).push(f.v);
      else if (f.k === 'mood') (e.moods = e.moods || []).push(f.v);
      else if (f.k === 'city') e.city = f.v; else if (f.k === 'spec') e.spec = f.v; else if (f.k === 'voice') e.voice = f.v;
      else if (f.k === 'price') e.price = f.max; else if (f.k === 'free') e.free = true;
    });
    var snd = e.types || e.bpm || e.key || e.insts || e.moods;
    P.auto = (e.price != null && (e.spec || !snd)) ? 'services' : (e.spec && !snd) ? 'people' : snd ? 'sounds' : null;
    return P;
  }
  function mergeEff(P, scope) { var e = {}, k; for (k in P.e) e[k] = P.e[k]; var u = S.ui[scope] || {}; for (k in u) if (u[k] !== undefined && u[k] !== '' && u[k] !== false && !(Array.isArray(u[k]) && !u[k].length)) e[k] = u[k]; e.words = P.words; return e; }
  function keyOf(k) { var m = /^([A-G]#?)\s+(major|minor)/.exec(k || ''); return m ? { note: m[1], mode: m[2] } : null; }
  function wordsHit(hay, words) { hay = hay.toLowerCase(); return words.every(function (w) { return hay.indexOf(w) >= 0; }); }
  function inList(arr, v) { return !arr || !arr.length || arr.indexOf(v) >= 0; }
  function bpmOk(s, b) {
    if (!s.bpm) return false; var chk = function (v) { return b.min === b.max ? Math.abs(v - b.min) <= 2 : v >= b.min && v <= b.max; };
    return chk(s.bpm) || (b.half && (chk(s.bpm * 2) || chk(s.bpm / 2)));
  }
  var LEN = { 'Under 10s': [0, 10], '10 to 30s': [10, 30], '30s to 2m': [30, 120], 'Over 2m': [120, 1e9] };
  function soundMatch(s, e) {
    var o = person(s.owner);
    if (e.types && e.types.length && e.types.indexOf(s.type) < 0) return false;
    if (e.bpm && !bpmOk(s, e.bpm)) return false;
    if (e.key) { var k = keyOf(s.key); if (!k || k.note !== e.key.note || (e.key.mode && k.mode !== e.key.mode)) return false; }
    if (!inList(e.genres, s.genre) || !inList(e.moods, s.mood) || !inList(e.insts, s.instrument)) return false;
    if (e.voice && s.voice !== e.voice) return false;
    if (e.free && s.permission !== 'free' && s.permission !== 'attribution') return false;
    if (e.city && o.city !== e.city) return false;
    if (e.spec && o.spec !== e.spec) return false;
    if (e.length) { var r = LEN[e.length]; if (r && (s.durationSec < r[0] || s.durationSec >= r[1])) return false; }
    if (e.creator && o.name.toLowerCase().indexOf(e.creator.toLowerCase()) < 0) return false;
    if (e.collab && !(s.looking.length && ['demo', 'verse', 'remix'].indexOf(s.type) >= 0)) return false;
    if (e.download && s.permission !== 'free' && s.permission !== 'attribution') return false;
    if (e.perm && s.permission !== e.perm) return false;
    return wordsHit([s.title, o.name, s.genre, s.mood, s.instrument, typeLabel(s), s.key || '', s.looking.join(' ')].join(' '), e.words || []);
  }
  function hasSoundFacts(e) { return !!(e.types || e.bpm || e.key || e.insts || e.moods || e.free); }
  function peopleMatch(p, e) {
    if (p.id === D.ME || hasSoundFacts(e)) return false;
    if (e.spec && p.spec !== e.spec) return false; if (e.city && p.city !== e.city) return false;
    if (e.genres && e.genres.length && !e.genres.some(function (g) { return p.genres.indexOf(g) >= 0; })) return false;
    if (e.voice && p.voice !== e.voice) return false; if (e.verified && !p.verified) return false;
    return wordsHit([p.name, p.spec, p.city, p.genres.join(' '), p.voice].join(' '), e.words || []);
  }
  function sessionMatch(x, e) {
    if (hasSoundFacts(e) || e.spec || e.voice || e.price != null) return false;
    if (e.city && x.city !== e.city) return false; if (e.live && !x.live) return false;
    if (e.remoteKind === 'Remote' && !x.remote) return false; if (e.remoteKind === 'In person' && x.remote) return false;
    if (e.looking && x.looking.toLowerCase().indexOf(e.looking.toLowerCase()) < 0) return false;
    return wordsHit([x.title, person(x.host).name, x.city, x.looking].join(' '), e.words || []);
  }
  function serviceMatch(x, e) {
    var p = person(x.person); if (hasSoundFacts(e)) return false;
    if (e.spec && p.spec !== e.spec) return false; if (e.price != null && x.price > e.price) return false;
    if (e.city && p.city !== e.city) return false; if (e.cat && x.cat !== e.cat) return false; if (e.remote && !x.remote) return false;
    if (e.voice && p.voice !== e.voice) return false;
    return wordsHit([x.title, p.name, x.cat, x.city, p.spec].join(' '), e.words || []);
  }
  function studioMatch(x, e) { if (hasSoundFacts(e) || e.spec || e.voice || e.price != null) return false; if (e.city && x.city !== e.city) return false; if (e.open && !x.open) return false; return wordsHit([x.name, x.city, x.line].join(' '), e.words || []); }
  function groupMatch(x, e) { if (hasSoundFacts(e) || e.spec || e.voice || e.price != null) return false; if (e.city && x.city !== e.city) return false; if (e.kind && x.kind !== e.kind) return false; return wordsHit([x.name, x.kind, x.city].join(' '), e.words || []); }
  function score(s, e) { var sc = 0; (e.words || []).forEach(function (w) { if (s.title.toLowerCase().indexOf(w) >= 0) sc += 3; else sc += 1; }); if (e.bpm && s.bpm && e.bpm.min === e.bpm.max) sc += 3 - Math.abs(s.bpm - e.bpm.min); return sc; }
  function runSounds(e, sort) {
    var r = sounds().filter(function (s) { return visible(s) && soundMatch(s, e); });
    r.sort(function (a, b) { return sort === 'newest' ? a.age - b.age : (score(b, e) - score(a, e)) || a.age - b.age; });
    return r;
  }
  function runAll(scope, e) {
    switch (scope) {
      case 'sounds': return runSounds(e, S.sort);
      case 'people': return D.PEOPLE.filter(function (p) { return peopleMatch(p, e); });
      case 'sessions': return D.SESSIONS.filter(function (x) { return sessionMatch(x, e); });
      case 'services': return D.SERVICES.filter(function (x) { return serviceMatch(x, e); });
      case 'studios': return D.STUDIOS.filter(function (x) { return studioMatch(x, e); });
      case 'groups': return D.GROUPS_D.filter(function (x) { return groupMatch(x, e); });
    }
    return [];
  }

  /* ---------- components ---------- */
  function isCur(id) { return A2.current().id === A2.real(id); }
  function playBtn(id, cls) { var on = isCur(id) && A2.current().playing; return '<button class="play ' + (cls || '') + (on ? ' is-playing' : '') + '" data-play="' + id + '" aria-label="Play">' + PLAYSVG + '</button>'; }
  function saveBtn(id) { var on = S.saved.has(id); return '<button class="ib' + (on ? ' is-on' : '') + '" data-save="' + id + '" aria-pressed="' + on + '" aria-label="Save">' + ico('bookmark') + '</button>'; }
  function soundRow(s, o) {
    o = o || {}; var ow = person(s.owner), cur = isCur(s.id), sub;
    var phf = typeLabel(s) + (s.bpm ? ' · ' + s.bpm + ' BPM' : '') + (s.key ? ' · ' + shortKey(s.key) : '');
    var facts = [s.bpm ? s.bpm + ' BPM' : '', s.key || '', s.type === 'pack' ? pl(s.packItems.length, 'sound') : fmtDur(s.durationSec)].filter(Boolean).join(' · ');
    var tag = '';
    if (o.aud) tag = '<span class="tag snd__tag">' + esc(audLabel(s.audience)) + '</span>';
    var line = o.line ? '<div class="snd__line">' + esc(o.line) + '</div>' : '';
    var pt = D.PERMS[s.permission].tag;
    return '<div class="snd' + (cur ? ' is-current' : '') + '" data-open="sound-' + s.id + '" tabindex="0" data-sid="' + s.id + '">' +
      playBtn(s.id) + '<div class="snd__art">' + artHtml(s) + '</div>' +
      '<div class="snd__main"><div class="snd__title">' + (s.audience === 'only-me' || s.audience === 'link' ? '<span class="lock">' + ico('lock', 'lock') + '</span>' : '') + esc(s.title) + tag + '</div>' +
      '<div class="snd__sub only-desk">' + (o.needs ? esc(ow.name) + ' · needs ' + esc(s.looking.join(', ').toLowerCase()) : esc(typeLabel(s)) + ' · ' + esc(ow.name)) + '</div><div class="snd__sub only-phone">' + esc(ow.name) + '</div><div class="snd__line3 only-phone">' + esc(o.needs ? 'Needs ' + s.looking.join(', ').toLowerCase() : phf) + '</div>' + line + '</div>' +
      '<div class="snd__wave"><canvas class="wf" data-id="' + s.id + '" data-mode="row"></canvas></div>' +
      '<div class="snd__facts">' + esc(facts) + '</div><div class="snd__perm">' + esc(pt === 'Ask first' ? '' : pt) + '</div>' +
      saveBtn(s.id) + '<button class="ib snd__more" data-act="menu" data-id="' + s.id + '" aria-label="More">' + ico('dots') + '</button>' +
      (o.src ? '<div class="snd__src">' + esc(o.src) + '</div>' : '') +
      '<div class="snd__strip"><canvas class="wf" data-id="' + s.id + '" data-mode="strip"></canvas></div>' + '</div>';
  }
  function audLabel(a) { return D.AUDIENCES.filter(function (x) { return x.key === a; })[0].label; }
  function soundList(arr, o) { return '<div class="list">' + arr.map(function (s) { return soundRow(s, o); }).join('') + '</div>'; }
  function personRow(p, end) {
    return '<div class="rowi" data-open="profile-' + p.id + '">' + face(p, 48) + '<div class="rowi__main"><div class="rowi__t"><span>' + esc(p.name) + '</span>' + (p.verified ? seal() : '') + '</div><div class="rowi__s">' + esc(p.spec + ' · ' + p.city + (p.voice ? ' · ' + p.voice : '')) + '</div></div>' + (end || '') + '</div>';
  }
  function portrait(p) { return '<div class="por" data-open="profile-' + p.id + '">' + face(p, 120) + '<div><div class="por__n"><span>' + esc(p.name) + '</span>' + (p.verified ? seal() : '') + '</div><div class="por__s">' + esc(p.spec + (p.voice ? ' · ' + p.voice : '')) + '</div></div></div>'; }
  function sessionRow(x) {
    var h = person(x.host);
    return '<div class="rowi" data-open="sessions">' + (x.live ? '<span class="ring">' + face(h, 48) + '</span>' : face(h, 48)) + '<div class="rowi__main"><div class="rowi__t"><span>' + esc(x.title) + '</span>' + (x.live ? '<span class="tag tag--live">Live</span>' : '') + '</div><div class="rowi__s">' + (x.remote ? 'Remote' : 'In person · ' + x.city) + ' · ' + esc(h.name) + ' · ' + x.inn + ' of ' + x.cap + ' in</div>' + '<div class="rowi__s">' + (x.live ? 'Looking for ' + esc(x.looking.toLowerCase()) : esc(x.when) + ' · looking for ' + esc(x.looking.toLowerCase())) + '</div></div>' + faces(x.members.slice(0, 3), 26) + '</div>';
  }
  function serviceRow(x) {
    var p = person(x.person);
    return '<div class="rowi" data-open="profile-' + p.id + '">' + face(p, 48) + '<div class="rowi__main"><div class="rowi__t"><span>' + esc(x.title) + '</span><span class="tag tag--paid">Paid</span></div><div class="rowi__s">' + esc(p.name + ' · ' + x.cat + ' · ' + (x.remote ? 'Remote' : x.city)) + '</div></div><div class="rowi__end">$' + x.price + '</div></div>';
  }
  function studioCard(x) { return '<div class="card card--wide" data-act="toast" data-m="Studio pages are not part of this preview"><div class="card__art"><img src="' + ART.studio + '" alt="">' + '</div><div class="card__t">' + esc(x.name) + ' ' + (x.open ? '<span class="tag tag--open">Open now</span>' : '') + '</div><div class="card__s">' + esc(x.city + ' · ' + x.line) + '</div></div>'; }
  function groupRow(x) { return '<div class="rowi" data-act="toast" data-m="Group pages are not part of this preview">' + faces(x.members, 40) + '<div class="rowi__main" style="margin-left:6px"><div class="rowi__t"><span>' + esc(x.name) + '</span></div><div class="rowi__s">' + esc(x.kind + ' · ' + x.city) + '</div></div></div>'; }
  function sec(title, more, body, scope) { return '<section class="sec"><div class="sec__head"><h2 class="h2">' + esc(title) + '</h2>' + (more ? '<button class="sec__more" data-act="scope" data-scope="' + scope + '">' + esc(more) + '</button>' : '') + '</div>' + body + '</section>'; }

  /* ---------- discover ---------- */
  var TRY = ['120 BPM guitar loops', 'Female vocalists in London', 'Open verses in D minor', 'Jazz samples', 'Mixing engineers under $100'];
  var SCOPES = [['all', 'All'], ['people', 'People'], ['sounds', 'Sounds'], ['sessions', 'Sessions'], ['services', 'Services'], ['studios', 'Studios'], ['groups', 'Groups']];
  var FILT = {
    sounds: [['types', 'Type'], ['bpm', 'BPM'], ['key', 'Key'], ['genres', 'Genre'], ['moods', 'Mood'], ['insts', 'Instrument'], ['length', 'Length'], ['creator', 'Creator', 'text'], ['collab', 'Open to collaborate', 'toggle'], ['download', 'Can download', 'toggle'], ['perm', 'Permission']],
    people: [['spec', 'Specialty'], ['city', 'City'], ['genres', 'Genre'], ['verified', 'Verified', 'toggle']],
    sessions: [['live', 'Live now', 'toggle'], ['remoteKind', 'Remote or in person'], ['looking', 'Looking for']],
    services: [['cat', 'Category'], ['price', 'Price'], ['remote', 'Remote', 'toggle']],
    studios: [['city', 'City'], ['open', 'Open now', 'toggle']], groups: [['kind', 'Kind'], ['city', 'City']]
  };
  var QUICK = { sounds: ['types', 'bpm', 'key', 'genres'], people: ['spec', 'city', 'genres', 'verified'], sessions: ['live', 'remoteKind', 'looking'], services: ['cat', 'price', 'remote'], studios: ['city', 'open'], groups: ['kind', 'city'] };
  var PICK = {
    genres: { t: 'Genre', o: D.GENRES, multi: 1 }, moods: { t: 'Mood', o: D.MOODS, multi: 1 }, insts: { t: 'Instrument', o: D.INSTS, multi: 1 },
    length: { t: 'Length', o: Object.keys(LEN) }, perm: { t: 'Permission', o: [['preview', 'Preview only'], ['collab', 'Collaboration required'], ['free', 'Free download'], ['attribution', 'Free with credit']] },
    spec: { t: 'Specialty', o: D.SPECS }, city: { t: 'City', o: D.CITIES }, remoteKind: { t: 'Remote or in person', o: ['Remote', 'In person'] },
    looking: { t: 'Looking for', o: ['Vocals', 'Mixing', 'Guitar', 'Producer', 'Remixers', 'Songwriters'] }, cat: { t: 'Category', o: ['Mixing', 'Production', 'Guitar'] },
    price: { t: 'Price', o: [[50, 'Under $50'], [100, 'Under $100'], [250, 'Under $250']] }, kind: { t: 'Kind', o: ['Band', 'Collective'] }
  };
  var LABEL = { types: 'Type', bpm: 'BPM', key: 'Key', genres: 'Genre', moods: 'Mood', insts: 'Instrument', length: 'Length', creator: 'Creator', collab: 'Open to collaborate', download: 'Can download', perm: 'Permission', spec: 'Specialty', city: 'City', verified: 'Verified', live: 'Live now', remoteKind: 'Remote or in person', looking: 'Looking for', cat: 'Category', price: 'Price', remote: 'Remote', open: 'Open now', kind: 'Kind' };
  function bpmLabel(b) { return (b.min === b.max ? b.min : b.min + ' to ' + b.max) + ' BPM' + (b.half ? ' (half or double)' : ''); }
  function uiVal(scope, k) {
    var v = S.ui[scope][k]; if (v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)) return '';
    if (k === 'types') return v.map(function (t) { return typeOf(t).label; }).join(', ');
    if (k === 'bpm') return bpmLabel(v); if (k === 'key') return v.note + (v.mode ? ' ' + v.mode : '');
    if (Array.isArray(v)) return v.join(', '); if (v === true) return LABEL[k];
    if (k === 'price') return 'Under $' + v; if (k === 'perm') return D.PERMS[v].label; return String(v);
  }
  function curScope() { if (S.scope !== 'all') return S.scope; if (S.pinAll) return 'all'; return parseQuery(S.q).auto || 'all'; }
  function viewDiscover() {
    var inSounds = S.scope === 'sounds';
    main.innerHTML = '<div class="pg"><div class="pghead"><h1 class="h1">Discover</h1></div>' +
      '<label class="search">' + ico('search') + '<input id="dv-q" type="search" enterkeyhint="search" autocomplete="off" placeholder="' + (root.dataset.layout === 'phone' ? 'Search people, sounds, studios' : 'Search people, sounds, sessions, studios') + '" value="' + esc(S.q) + '" aria-label="Search"><button class="clr" data-act="clearq" aria-label="Clear" ' + (S.q ? '' : 'hidden') + '>' + ico('x') + '</button></label>' +
      '<div id="dv-chips" class="chips mt16"></div>' +
      '<div class="tabs mt16" id="dv-tabs" role="tablist"></div><div id="dv-res"></div></div>';
    updateDiscover();
  }
  function chipHtml(label, act, attrs) { return '<button class="pill pill--chip" data-act="' + act + '" ' + attrs + ' aria-label="Remove ' + esc(label) + '">' + esc(label) + ico('x') + '</button>'; }
  function updateDiscover() {
    var P = parseQuery(S.q), scope = (S.scope !== 'all') ? S.scope : (S.pinAll ? 'all' : (P.auto || 'all')), e = mergeEff(P, scope === 'all' ? 'none' : scope);
    var clr = $('.clr', main); if (clr) clr.hidden = !S.q;
    $('#dv-tabs').innerHTML = SCOPES.map(function (t) { var on = t[0] === scope; return '<button class="pill' + (on ? ' is-on' : '') + '" role="tab" aria-selected="' + on + '" data-act="scope" data-scope="' + t[0] + '">' + t[1] + '</button>'; }).join('');
    var chips = P.facts.map(function (f, i) { return chipHtml(f.label, 'rmfact', 'data-i="' + i + '"'); });
    if (scope !== 'all') Object.keys(S.ui[scope]).forEach(function (k) { var v = uiVal(scope, k); if (v) chips.push(chipHtml(LABEL[k] === v ? v : LABEL[k] + ': ' + v, 'rmui', 'data-k="' + k + '" data-s="' + scope + '"')); });
    $('#dv-chips').innerHTML = chips.join('');
    var res = $('#dv-res'), html = '';
    if (scope === 'all') html = S.q.trim() && P.facts.length + P.words.length ? allResults(P, e) : discoverBlocks();
    else html = scopeView(scope, P, e);
    res.innerHTML = html; observeCanvases(); tickUI(A2.current());
  }
  function tryRow() { return '<div class="try mt16"><span class="cap">Try</span>' + TRY.map(function (t) { return '<button data-act="try" data-q="' + esc(t) + '">' + esc(t) + '</button>'; }).join('') + '</div>'; }
  function discoverBlocks() {
    var live = D.SESSIONS.filter(function (x) { return x.live; });
    var ns = sounds().filter(function (s) { return visible(s) && s.type !== 'pack' && s.type !== 'oneshot'; }).sort(function (a, b) { return a.age - b.age; }).slice(0, 5);
    var verses = sounds().filter(function (s) { return visible(s) && s.type === 'verse'; }).slice(0, 3);
    return tryRow() +
      sec('Live now', 'See all', live.map(function (x) { return liveCard(x); }).join(''), 'sessions') +
      sec('New sounds', 'See all', soundList(ns), 'sounds') +
      sec('People', 'See all', '<div class="shelf">' + D.PEOPLE.filter(function (p) { return p.id !== D.ME; }).slice(0, 8).map(portrait).join('') + '</div>', 'people') +
      sec('Open verses', 'See all', soundList(verses, { needs: 1 }), 'sounds') +
      sec('Studios', 'See all', '<div class="shelf">' + D.STUDIOS.map(studioCard).join('') + '</div>', 'studios') +
      sec('Services', 'See all', '<div class="list">' + D.SERVICES.slice(0, 3).map(serviceRow).join('') + '</div>', 'services') +
      '<div class="endline">That’s everything for now.</div>';
  }
  function liveCard(x) {
    var h = person(x.host);
    return '<div class="live-row" data-open="sessions"><span class="ring">' + face(h, 56) + '</span><div class="rowi__main"><div class="rowi__t"><span>' + esc(x.title) + '</span><span class="tag tag--live">Live</span></div><div class="rowi__s">Remote · ' + x.inn + ' of ' + x.cap + ' in</div><div class="rowi__s">' + esc(h.name) + ' · wants ' + esc(x.looking.toLowerCase()) + '</div></div>' + faces(x.members, 30) + '</div>';
  }
  function allResults(P, e) {
    var out = '', any = false;
    [['people', 'People'], ['sounds', 'Sounds'], ['sessions', 'Sessions'], ['services', 'Services'], ['studios', 'Studios'], ['groups', 'Groups']].forEach(function (t) {
      var r = runAll(t[0], e); if (!r.length) return; any = true; var body;
      if (t[0] === 'people') body = '<div class="list">' + r.slice(0, 4).map(function (p) { return personRow(p); }).join('') + '</div>';
      else if (t[0] === 'sounds') body = soundList(r.slice(0, 4));
      else if (t[0] === 'sessions') body = '<div class="list">' + r.slice(0, 4).map(sessionRow).join('') + '</div>';
      else if (t[0] === 'services') body = '<div class="list">' + r.slice(0, 4).map(serviceRow).join('') + '</div>';
      else if (t[0] === 'studios') body = '<div class="shelf">' + r.slice(0, 4).map(studioCard).join('') + '</div>';
      else body = '<div class="list">' + r.slice(0, 4).map(groupRow).join('') + '</div>';
      out += sec(t[1], r.length > 4 ? 'See all ' + r.length : 'See all', body, t[0]);
    });
    return any ? out : emptyState();
  }
  function emptyState() { return '<div class="empty"><h2 class="h2">Nothing matches yet.</h2><p class="sub">Try fewer words or clear the filters.</p><button class="btn" data-act="clearall">Clear filters</button></div>'; }
  function pillsFor(scope) {
    var q = QUICK[scope].map(function (k) {
      var v = uiVal(scope, k), tog = FILT[scope].filter(function (f) { return f[0] === k; })[0][2] === 'toggle', on = !!v;
      return '<button class="pill' + (on ? ' is-on' : '') + '" data-act="' + (tog ? 'toggle' : 'pick') + '" data-k="' + k + '" data-s="' + scope + '"' + (tog ? ' aria-pressed="' + on + '"' : '') + '>' + esc(on && !tog ? LABEL[k] + ': ' + v : LABEL[k]) + '</button>';
    }).join('');
    return '<div class="tabs mt16">' + q + '<button class="pill" data-act="filters" data-s="' + scope + '">' + ico('sliders') + 'Filters</button></div>';
  }
  function scopeView(scope, P, e) {
    var r = runAll(scope, e), names = { sounds: ['sound'], people: ['person', 'people'], sessions: ['session'], services: ['service'], studios: ['studio'], groups: ['group'] }[scope];
    var plain = !P.facts.length && !P.words.length && !Object.keys(S.ui[scope]).some(function (k) { return uiVal(scope, k); });
    var pre = '';
    if (scope === 'sounds' && S.nav === 'A') pre = '<a class="rowi" href="#library" style="padding:14px 0 0">' + ico('folder') + '<span class="rowi__main"><b>Your library</b></span><span class="rowi__s">Uploads, saved, collections</span></a>';
    if (scope === 'sounds' && plain && !S.q) return pre + pillsFor(scope) + (soundsExplore(true));
    var head = '<div class="bar"><span class="sub">' + pl(r.length, names[0], names[1]) + '</span>' + (scope === 'sounds' ? '<div class="seg2" role="group" aria-label="Sort"><button data-act="sort" data-v="relevant" aria-pressed="' + (S.sort === 'relevant') + '">Relevant</button><button data-act="sort" data-v="newest" aria-pressed="' + (S.sort === 'newest') + '">Newest</button></div>' : '') + '</div>';
    var body;
    if (!r.length) body = emptyState();
    else if (scope === 'sounds') body = soundList(r);
    else if (scope === 'people') body = '<div class="pgrid mt16">' + r.map(function (p) { return portrait(p).replace('class="por"', 'class="por"'); }).join('') + '</div>';
    else if (scope === 'sessions') body = '<div class="list">' + r.map(sessionRow).join('') + '</div>';
    else if (scope === 'services') body = '<div class="list">' + r.map(serviceRow).join('') + '</div><p class="cap mt16">Payments through Opus are coming soon.</p>';
    else if (scope === 'studios') body = '<div class="cgrid mt16">' + r.map(studioCard).join('') + '</div>';
    else body = '<div class="list">' + r.map(groupRow).join('') + '</div>';
    return pre + pillsFor(scope) + head + body;
  }
  /* sounds explore (Sounds tab under B, Sounds scope under A) */
  function soundsExplore(inDiscover) {
    var tiles = D.TYPES.map(function (t) { return '<button class="ttile' + '" data-act="tile" data-t="' + t.key + '">' + glyph(t.key) + '<span>' + t.plural + '</span></button>'; }).join('');
    var pub = sounds().filter(visible);
    var collab = pub.filter(function (s) { return s.looking.length && ['demo', 'verse', 'remix'].indexOf(s.type) >= 0; }).slice(0, 4);
    var loops = pub.filter(function (s) { return s.type === 'melody' || s.type === 'drums'; }).sort(function (a, b) { return a.age - b.age; }).slice(0, 4);
    var shots = pub.filter(function (s) { return s.type === 'oneshot'; }).slice(0, 6);
    var packs = pub.filter(function (s) { return s.type === 'pack'; });
    return '<div class="typeshelf mt16"><div class="shelf">' + tiles + '</div></div>' +
      sec('Open to collaborate', '', soundList(collab, { needs: 1 })) + sec('New loops', '', soundList(loops)) +
      sec('One-shots', '', '<div class="padgrid">' + shots.map(function (s) { return '<div class="pad' + (isCur(s.id) ? ' is-current' : '') + '" data-play="' + s.id + '" role="button" tabindex="0" aria-label="Play ' + esc(s.title) + '"><canvas class="wf" data-id="' + s.id + '" data-mode="tile"></canvas><span class="pad__t">' + esc(s.title) + '</span></div>'; }).join('') + '</div>') +
      sec('Sound packs', '', '<div class="shelf">' + packs.map(function (s) { return '<div class="card" data-open="sound-' + s.id + '"><div class="card__art">' + artHtml(s) + '</div><div class="card__t">' + esc(s.title) + '</div><div class="card__s">' + pl(s.packItems.length, 'sound') + ' · ' + esc(person(s.owner).name) + '</div></div>'; }).join('') + '</div>') +
      '<div class="endline">That’s everything for now.</div>';
  }
  function viewSounds() {
    var seg = '<div class="seg2" role="group" aria-label="Sounds"><button data-act="libseg" data-v="explore" aria-pressed="' + (S.libSeg === 'explore') + '">Explore</button><button data-act="libseg" data-v="library" aria-pressed="' + (S.libSeg === 'library') + '">Your library</button></div>';
    var head = '<div class="pghead"><h1 class="h1">Sounds</h1><a class="btn only-desk" href="#upload">' + ico('plus') + 'Upload</a></div>' + seg;
    if (S.libSeg === 'library') { main.innerHTML = '<div class="pg">' + head + '<div style="margin-top:8px">' + libraryHtml() + '</div></div>'; observeCanvases(); return; }
    main.innerHTML = '<div class="pg">' + head + '<label class="search mt16">' + ico('search') + '<input id="sd-q" type="search" autocomplete="off" placeholder="Search sounds" value="' + esc(S.sq) + '" aria-label="Search sounds"><button class="clr" data-act="clearsq" aria-label="Clear" ' + (S.sq ? '' : 'hidden') + '>' + ico('x') + '</button></label><div id="sd-chips" class="chips mt16"></div><div id="sd-res"></div></div>';
    updateSounds();
  }
  function updateSounds() {
    if (!$('#sd-res')) return;
    var P = parseQuery(S.sq), e = mergeEff(P, 'sounds'), clr = $('.clr', main); if (clr) clr.hidden = !S.sq;
    var chips = P.facts.map(function (f, i) { return chipHtml(f.label, 'rmsfact', 'data-i="' + i + '"'); });
    Object.keys(S.ui.sounds).forEach(function (k) { var v = uiVal('sounds', k); if (v) chips.push(chipHtml(LABEL[k] === v ? v : LABEL[k] + ': ' + v, 'rmui', 'data-k="' + k + '" data-s="sounds"')); });
    $('#sd-chips').innerHTML = chips.join('');
    var plain = !chips.length && !P.words.length, html;
    if (plain) html = pillsFor('sounds') + soundsExplore();
    else { var r = runSounds(e, S.sort); html = pillsFor('sounds') + '<div class="bar"><span class="sub">' + pl(r.length, 'sound') + '</span><div class="seg2" role="group" aria-label="Sort"><button data-act="sort" data-v="relevant" aria-pressed="' + (S.sort === 'relevant') + '">Relevant</button><button data-act="sort" data-v="newest" aria-pressed="' + (S.sort === 'newest') + '">Newest</button></div></div>' + (r.length ? soundList(r) : emptyState()); }
    $('#sd-res').innerHTML = html; observeCanvases(); tickUI(A2.current());
  }

  /* ---------- pickers and filters ---------- */
  function uiSet(scope, k, v) { if (v === undefined || v === '' || v === false || (Array.isArray(v) && !v.length)) delete S.ui[scope][k]; else S.ui[scope][k] = v; }
  function refresh() { var r = route().n; if (r === 'discover' || (r === 'sounds' && S.nav === 'A')) updateDiscover(); else if (r === 'sounds') updateSounds(); }
  function openPicker(k, scope, fromFilters) {
    var back = fromFilters ? 'filters' : '', foot = '<button class="btn btn--ghost" data-act="pclear" data-k="' + k + '" data-s="' + scope + '">Clear</button><button class="btn" data-act="pdone" data-back="' + back + '" data-s="' + scope + '">Done</button>', body = '';
    if (k === 'types') {
      var cur = S.ui[scope].types || [];
      body = D.GROUPS.map(function (g) { return '<h4 class="lbl">' + g + '</h4>' + D.TYPES.filter(function (t) { return t.group === g; }).map(function (t) { return '<button class="srow' + (cur.indexOf(t.key) >= 0 ? ' is-on' : '') + '" data-act="pmulti" data-k="types" data-v="' + t.key + '" data-s="' + scope + '">' + glyph(t.key, 'g') + '<span class="srow__t">' + t.label + '</span>' + ico('check', 'chk') + '</button>'; }).join(''); }).join('');
      return openSheet('Type', body, foot);
    }
    if (k === 'bpm') {
      var b = S.ui[scope].bpm || { min: 60, max: 200 }; S.pend = { min: b.min, max: b.max, half: !!b.half };
      body = '<p class="sub" id="bp-read">' + bpmLabel(S.pend) + '</p><div class="range"><div class="range__track"></div><div class="range__fill" id="bp-fill"></div><input type="range" id="bp-a" min="60" max="200" value="' + b.min + '" aria-label="Lowest BPM"><input type="range" id="bp-b" min="60" max="200" value="' + b.max + '" aria-label="Highest BPM"></div>' +
        '<label class="lbl">Exact</label><input class="field" id="bp-x" type="number" inputmode="numeric" min="60" max="200" placeholder="For example 120" value="' + (b.min === b.max ? b.min : '') + '">' +
        '<div class="srow" style="margin-top:12px"><span class="srow__t">Half and double time<small>Also match half or twice the tempo</small></span><button class="switch" id="bp-h" role="switch" aria-checked="' + !!b.half + '" aria-label="Half and double time"></button></div>';
      openSheet('BPM', body, foot); bpmFill(); return;
    }
    if (k === 'key') {
      var kk = S.ui[scope].key || { note: '', mode: '' }; S.pend = { note: kk.note, mode: kk.mode };
      body = '<div class="keys12">' + NOTES.map(function (n) { return '<button data-act="knote" data-v="' + n + '" class="' + (kk.note === n ? 'is-on' : '') + '">' + n + '</button>'; }).join('') + '</div><div class="seg2 mt16" role="group" aria-label="Mode"><button data-act="kmode" data-v="major" aria-pressed="' + (kk.mode === 'major') + '">Major</button><button data-act="kmode" data-v="minor" aria-pressed="' + (kk.mode === 'minor') + '">Minor</button></div>';
      return openSheet('Key', body, foot);
    }
    var d = PICK[k], curv = S.ui[scope][k], multi = d.multi;
    body = d.o.map(function (o) { var v = Array.isArray(o) ? o[0] : o, lab = Array.isArray(o) ? o[1] : o, on = multi ? (curv || []).indexOf(v) >= 0 : curv === v; return '<button class="srow' + (on ? ' is-on' : '') + '" data-act="' + (multi ? 'pmulti' : 'psingle') + '" data-k="' + k + '" data-v="' + esc(v) + '" data-s="' + scope + '" data-back="' + back + '"><span class="srow__t">' + esc(lab) + '</span>' + ico('check', 'chk') + '</button>'; }).join('');
    openSheet(d.t, body, foot);
  }
  function bpmFill() { var a = $('#bp-a'), b = $('#bp-b'), f = $('#bp-fill'); if (!a) return; var lo = Math.min(+a.value, +b.value), hi = Math.max(+a.value, +b.value); f.style.left = ((lo - 60) / 140 * 100) + '%'; f.style.width = ((hi - lo) / 140 * 100) + '%'; S.pend.min = lo; S.pend.max = hi; $('#bp-read').textContent = bpmLabel(S.pend); }
  function openFilters(scope) {
    var rows = FILT[scope].map(function (f) {
      var k = f[0], v = uiVal(scope, k);
      if (f[2] === 'toggle') return '<div class="srow"><span class="srow__t">' + f[1] + '</span><button class="switch" role="switch" aria-checked="' + !!S.ui[scope][k] + '" data-act="toggle" data-k="' + k + '" data-s="' + scope + '" data-inline="1" aria-label="' + f[1] + '"></button></div>';
      if (f[2] === 'text') return '<div class="srow" style="flex-wrap:wrap"><span class="srow__t" style="flex:none;width:100%">' + f[1] + '</span><input class="field" id="f-creator" placeholder="Type a name" value="' + esc(S.ui[scope][k] || '') + '"></div>';
      return '<button class="srow" data-act="pick" data-k="' + k + '" data-s="' + scope + '" data-from="1"><span class="srow__t">' + f[1] + '</span><span class="val">' + esc(v || 'Any') + '</span></button>';
    }).join('');
    openSheet('Filters', rows, '<button class="btn btn--ghost" data-act="clearui" data-s="' + scope + '">Clear all</button><button class="btn" data-act="closesheet">Show results</button>');
  }

  /* ---------- sound page ---------- */
  function rightRow(r, st, note) {
    var cls = st === 'yes' ? 'state' : st === 'ask' ? 'state' : 'state state--no';
    var inner = st === 'yes' ? ico('check') + 'Yes' : st === 'ask' ? 'Ask first' : ico('dash') + 'No';
    return '<div><span>' + r + '</span><span class="' + cls + '">' + inner + '</span></div>';
  }
  function creatorBlock(p) {
    return '<div class="person" data-open="profile-' + p.id + '" style="cursor:pointer">' + face(p, 48) + '<div class="person__t"><div class="person__n">' + esc(p.name) + (p.verified ? seal() : '') + '</div><div class="person__s">' + esc(p.spec + ' · ' + p.city) + '</div></div></div>';
  }
  function viewSound(id) {
    var s = sbyid(id);
    if (!s || S.removed[id]) { main.innerHTML = '<div class="pg"><div class="empty"><h2 class="h2">Nothing here.</h2><p class="sub">This sound was removed or the link is wrong.</p><a class="btn" href="#discover">Back to Discover</a></div></div>'; return; }
    var ow = person(s.owner), mine = isMine(s), perm = D.PERMS[s.permission], tl = typeLabel(s), song = ['demo', 'verse', 'remix'].indexOf(s.type) >= 0;
    var dl = s.permission === 'free' || s.permission === 'attribution';
    var primary = song ? (mine ? '' : '<button class="btn" data-act="request" data-id="' + s.id + '">Request to contribute</button>') : dl ? '<button class="btn" data-act="download">' + ico('download') + 'Download</button>' : '';
    var sess = '<button class="btn ' + (primary ? 'btn--ghost' : '') + '" data-act="startsess" data-id="' + s.id + '">Start a Session</button>';
    var facts = [s.bpm ? s.bpm + ' BPM' : '', s.key, s.genre, s.mood, s.instrument, s.type === 'pack' ? pl(s.packItems.length, 'sound') : fmtDur(s.durationSec)].filter(Boolean).map(function (f) { return '<span class="fact">' + esc(f) + '</span>'; }).join('');
    var addr = 'opuscollect.net/' + ow.handle + '/sounds/' + s.id;
    var rights = '<div class="rights">' + D.RIGHTS.map(function (r, i) { return rightRow(r, perm.r[i]); }).join('') + '</div>' + (s.permission === 'attribution' ? '<p class="sub mt8">Credit ' + esc(ow.name) + '</p>' : '') + '<p class="cap mt8">These are the creator’s terms. Saving a sound does not change them.</p>';
    var packList = s.type === 'pack' ? sec(pl(s.packItems.length, 'sound'), '', soundList(s.packItems.map(sbyid))) : '';
    var remix = s.remixOf ? '<a class="rowi" href="#sound-' + s.remixOf + '"><span class="rowi__main"><span class="rowi__t"><span>Remix of ' + esc(sbyid(s.remixOf).title) + '</span></span><span class="rowi__s">' + esc(person(sbyid(s.remixOf).owner).name) + '</span></span>' + ico('back', '').replace('<svg', '<svg style="transform:rotate(180deg);width:20px;height:20px"') + '</a>' : '';
    var looking = song && s.looking.length ? sec('Looking for', '', '<div class="chips">' + s.looking.map(function (l) { return '<span class="fact">' + esc(l) + '</span>'; }).join('') + '</div>' + (s.versions ? '<p class="sub mt16">Versions: v' + s.versions + ' current</p>' : '') + (s.session ? '<p class="sub mt8">Linked Session: Friday 7 PM: Scenic II</p>' : '') + (s.note ? '<p class="mt8" style="color:var(--text-2)">' + esc(s.note) + '</p>' : '')) : '';
    var more = sounds().filter(function (x) { return x.owner === s.owner && x.id !== s.id && visible(x); }).slice(0, 3);
    var sim = sounds().filter(function (x) { return x.type === s.type && x.id !== s.id && visible(x) && x.owner !== s.owner; }).sort(function (a, b) { return Math.abs((a.bpm || 0) - (s.bpm || 0)) - Math.abs((b.bpm || 0) - (s.bpm || 0)); }).slice(0, 3);
    var ownerRow = mine ? '<button class="rowi panel" style="width:100%;margin-top:20px;padding:14px 16px" data-act="audience" data-id="' + s.id + '"><span class="rowi__main"><span class="rowi__t"><span>Who can hear</span></span><span class="rowi__s">' + audLabel(s.audience) + '</span></span>' + ico('lock', '').replace('<svg', '<svg style="width:20px;height:20px"') + '</button>' : '';
    var save = S.saved.has(s.id);
    main.innerHTML = '<div class="pg"><div class="sp"><div>' +
      '<div class="sp__top"><div class="sp__art">' + artHtml(s) + '</div><div style="min-width:0;flex:1"><div class="sub" style="margin-bottom:4px">' + esc(tl) + '</div><h1 class="sp__title">' + esc(s.title) + '</h1><div class="facts only-desk">' + facts + '</div></div></div><div class="only-phone mt16">' + creatorBlock(ow) + '</div>' +
      '<div class="player">' + playBtn(s.id, 'play--lg') + '<div class="player__wave" id="pw" data-sid="' + s.id + '"><canvas class="wf" data-id="' + s.id + '" data-mode="big"></canvas></div><span class="player__t" data-time="' + s.id + '">0:00</span></div>' +
      '<div class="facts mt16 only-phone">' + facts + '</div>' +
      '<div class="acts">' + primary + sess + '</div>' +
      '<div class="iacts"><button class="ib' + (save ? ' is-on' : '') + '" data-save="' + s.id + '" aria-label="Save" title="Save">' + ico('bookmark') + '</button><button class="ib" data-act="addcol" data-id="' + s.id + '" aria-label="Add to collection" title="Add to collection">' + ico('folder') + '</button><button class="ib" data-act="addsess" data-id="' + s.id + '" aria-label="Add to a Session" title="Add to a Session">' + ico('sessions') + '</button><button class="ib" data-act="share" data-id="' + s.id + '" aria-label="Share" title="Share">' + ico('share') + '</button>' + (mine ? '<button class="ib" data-act="owner" data-id="' + s.id + '" aria-label="More" title="More">' + ico('dots') + '</button>' : '') + '</div>' +
      ownerRow + remix + looking + packList +
      '<div class="only-phone"><section class="sec"><h2 class="h2" style="margin-bottom:12px">What you can do</h2><div class="panel">' + rights + '</div></section><p class="addr">' + addr + '</p></div>' +
      (more.length ? sec('More from ' + ow.name.split(' ')[0], '', soundList(more)) : '') +
      (sim.length ? sec('Similar', '', '<p class="cap" style="margin:-6px 0 8px">Same key, close tempo</p>' + soundList(sim)) : '') +
      '</div><aside class="only-desk"><section><h2 class="h2" style="margin-bottom:12px">What you can do</h2><div class="panel">' + rights + '</div></section><section class="sec" style="margin-top:32px">' + creatorBlock(ow) + '<p class="addr">' + addr + '</p></section></aside></div></div>';
    observeCanvases(); tickUI(A2.current());
  }

  /* ---------- upload ---------- */
  function upInit() { return { step: 1, type: '', title: '', bpm: '', key: '', genre: '', mood: '', inst: '', looking: [], ctx: '', aud: '', perm: 'collab', rights: false, file: '', files: [], peaks: null, ex: '', dur: 0 }; }
  var LOOK = ['Vocals', 'Mixing', 'Guitar', 'Producer', 'Strings', 'Remixers'];
  function viewUpload() {
    if (!S.up) S.up = upInit(); var u = S.up, st = u.step, tt = typeOf(u.type), body = '', foot = '';
    var steps = '<div class="steps">' + [1, 2, 3, 4].map(function (i) { return '<i class="' + (i <= st ? 'is-on' : '') + '"></i>'; }).join('') + '</div><p class="cap">Step ' + st + ' of 4. Nothing is saved before Publish.</p>';
    if (st === 1) {
      body = '<h1 class="h1 mt16">What are you sharing?</h1>' + D.GROUPS.map(function (g) { return '<h2 class="h2 mt24" style="font-size:18px">' + g + '</h2>' + D.TYPES.filter(function (t) { return t.group === g; }).map(function (t) { return '<button class="trow' + (u.type === t.key ? ' is-on' : '') + '" data-act="uptype" data-t="' + t.key + '">' + glyph(t.key) + '<div><b>' + t.label + '</b><span>' + t.line + '</span></div></button>'; }).join(''); }).join('');
      foot = '<button class="btn" data-act="upnext" ' + (u.type ? '' : 'disabled') + '>Continue</button>';
    } else if (st === 2) {
      var pack = u.type === 'pack';
      body = '<h1 class="h1 mt16">Add audio</h1><div class="drop mt16"><p class="sub">' + (pack ? 'Add the sounds that make up this pack.' : 'Choose an audio file from this device.') + '</p><label class="btn" tabindex="0">' + (pack ? 'Add several files' : 'Choose file') + '<input id="up-file" type="file" accept="audio/*"' + (pack ? ' multiple' : '') + '></label><button class="btn btn--ghost" data-act="upexample">Use an example</button></div>' +
        (u.file ? '<div class="panel mt16"><div class="rowi" style="padding:0"><div class="rowi__main"><div class="rowi__t"><span>' + esc(u.file) + '</span></div><div class="rowi__s">' + (u.dur ? fmtDur(u.dur) : 'Example audio') + '</div></div>' + (u.ex ? playBtn(u.ex) : '') + '</div>' + (u.peaks ? '<div style="height:64px;margin-top:12px"><canvas class="wf" data-id="__up" data-mode="big"></canvas></div>' : '') + (pack && u.files.length ? '<div class="list mt8">' + u.files.map(function (f) { return '<div class="rowi" style="padding:8px 0"><span class="rowi__main"><span class="rowi__t"><span>' + esc(f) + '</span></span></span></div>'; }).join('') + '</div>' : '') + '</div>' : '');
      foot = '<button class="btn btn--ghost" data-act="upback">Back</button><button class="btn" data-act="upnext" ' + (u.file ? '' : 'disabled') + '>Continue</button>';
    } else if (st === 3) {
      var song = ['demo', 'verse', 'remix'].indexOf(u.type) >= 0, one = u.type === 'oneshot', pk = u.type === 'pack';
      body = '<h1 class="h1 mt16">Details</h1><label class="lbl" for="up-title">Title</label><input class="field" id="up-title" value="' + esc(u.title) + '" placeholder="Name this sound" autocomplete="off">';
      if (!one && !pk) body += '<label class="lbl" for="up-bpm">BPM</label><div style="display:flex;gap:8px"><input class="field" id="up-bpm" type="number" inputmode="numeric" min="40" max="220" value="' + esc(u.bpm) + '" placeholder="120"><button class="btn btn--ghost" data-act="tap" style="flex:none">Tap tempo</button></div><label class="lbl">Key</label><button class="pill" data-act="upkey" style="height:44px">' + (u.key || 'Choose a key') + '</button>';
      if (song) body += '<label class="lbl">Looking for</label><div class="chips">' + LOOK.map(function (l) { return '<button class="pill' + (u.looking.indexOf(l) >= 0 ? ' is-on' : '') + '" data-act="uplook" data-v="' + l + '">' + l + '</button>'; }).join('') + '</div><label class="lbl" for="up-ctx">A line of context</label><input class="field" id="up-ctx" value="' + esc(u.ctx) + '" placeholder="What is the idea?" autocomplete="off">';
      body += '<label class="lbl">Genre</label><div class="chips">' + D.GENRES.map(function (g) { return '<button class="pill' + (u.genre === g ? ' is-on' : '') + '" data-act="upset" data-f="genre" data-v="' + g + '">' + g + '</button>'; }).join('') + '</div>';
      if (!song && !pk) body += '<label class="lbl">Mood</label><div class="chips">' + D.MOODS.map(function (g) { return '<button class="pill' + (u.mood === g ? ' is-on' : '') + '" data-act="upset" data-f="mood" data-v="' + g + '">' + g + '</button>'; }).join('') + '</div>';
      if (!song && !pk) body += '<label class="lbl">Instrument</label><div class="chips">' + D.INSTS.map(function (g) { return '<button class="pill' + (u.inst === g ? ' is-on' : '') + '" data-act="upset" data-f="inst" data-v="' + g + '">' + g + '</button>'; }).join('') + '</div>';
      body += '<label class="lbl">Artwork</label><button class="trow" style="width:auto;padding:14px 18px" data-act="toast" data-m="Artwork is not part of this preview. The waveform is the picture.">' + ico('plus', 'g').replace('<svg', '<svg class="g"') + '<div><b>Add artwork</b><span>Optional. Otherwise the waveform is the picture.</span></div></button>';
      foot = '<button class="btn btn--ghost" data-act="upback">Back</button><button class="btn" data-act="upnext" ' + (u.title.trim() ? '' : 'disabled') + '>Continue</button>';
    } else {
      var songType = ['demo', 'verse', 'remix'].indexOf(u.type) >= 0, aud = u.aud || (songType ? 'only-me' : 'public');
      var tmp = tempSound(aud);
      body = '<h1 class="h1 mt16">Who and how</h1><h2 class="h2 mt16" style="font-size:18px">Who can hear</h2><p class="cap">' + (songType ? 'Songs in progress start as Only me.' : 'Building blocks start as Public.') + '</p>' +
        D.AUDIENCES.map(function (a) { return '<button class="radio' + (aud === a.key ? ' is-on' : '') + '" data-act="upaud" data-v="' + a.key + '"><i></i><div><b>' + a.label + '</b><span>' + a.line + '</span></div></button>'; }).join('') +
        '<h2 class="h2 mt24" style="font-size:18px">What people can do</h2>' + Object.keys(D.PERMS).map(function (k) { return '<button class="radio' + (u.perm === k ? ' is-on' : '') + '" data-act="upperm" data-v="' + k + '"><i></i><div><b>' + D.PERMS[k].label + '</b><span>' + D.PERMS[k].line + '</span></div></button>'; }).join('') +
        [['Royalty-free licence', 'Later'], ['Paid licence', 'Later'], ['Exclusive', 'Later']].map(function (x) { return '<div class="radio is-off" aria-disabled="true"><i></i><div><b>' + x[0] + ' · ' + x[1] + '</b></div></div>'; }).join('') +
        '<button class="check' + (u.rights ? ' is-on' : '') + '" data-act="uprights" role="checkbox" aria-checked="' + u.rights + '"><i>' + ico('check') + '</i>I made this, or I have the right to share it.</button>' +
        '<h2 class="h2 mt24" style="font-size:18px">Preview</h2><div class="list" style="pointer-events:none">' + soundRow(tmp, { aud: 1 }).replace(/data-open="[^"]*"/, '') + '</div>';
      foot = '<button class="btn btn--ghost" data-act="upkeep">Keep as Only me</button><button class="btn" data-act="uppub" ' + (u.rights ? '' : 'disabled') + '>Publish</button>';
    }
    main.innerHTML = '<div class="pg"><div class="up">' + steps + body + '<div class="foot">' + foot + '</div></div></div>';
    observeCanvases();
  }
  function mkSound(f) {
    var type = f.type, bpm = f.bpm, loop = ['melody', 'drums', 'beat', 'sample', 'stem', 'vocal', 'pack'].indexOf(type) >= 0, bars = (type === 'demo' || type === 'verse' || type === 'remix') ? 8 : (bpm <= 120 ? 2 : 4);
    return { id: f.id, title: f.title, type: type, owner: D.ME, bpm: type === 'oneshot' || type === 'pack' ? null : bpm, key: f.key || null, genre: f.genre || 'Hip-hop', mood: f.mood || 'Warm', instrument: f.inst || 'Keys', permission: f.perm, audience: f.aud, art: null, gen: false, looking: f.looking || [], packItems: type === 'pack' ? ['dusty-94', 'tight-shuffle'] : null, remixOf: null, age: 0, voice: '', session: null, note: f.ctx || '', rec: '', versions: 1, loop: loop, bars: bars, durationSec: type === 'oneshot' ? 0.6 : type === 'pack' ? 0 : Math.round(bars * 4 * 60 / bpm * 10) / 10 };
  }
  function tempSound(aud) {
    var u = S.up; return mkSound({ id: '__preview', title: u.title || 'Untitled', type: u.type, bpm: +u.bpm || 90, key: u.key, genre: u.genre, mood: u.mood, inst: u.inst, perm: u.perm, aud: aud, looking: u.looking, ctx: u.ctx });
  }
  function publishUp(aud) {
    var u = S.up; nUp++; var id = 'up-' + nUp + '-' + (u.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sound');
    var s = mkSound({ id: id, title: u.title, type: u.type, bpm: +u.bpm || 90, key: u.key || 'A minor', genre: u.genre, mood: u.mood, inst: u.inst, perm: u.perm, aud: aud, looking: u.looking, ctx: u.ctx });
    D.SOUNDS.push(s); D.SBY[id] = s; S.up = null; toast('Published'); location.hash = 'sound-' + id;
  }

  /* ---------- library, collections ---------- */
  function mosaic(c) {
    var it = c.items.slice(0, 4).map(function (i) { return '<div>' + artHtml(sbyid(i)) + '</div>'; }); while (it.length < 4) it.push('<div></div>');
    return '<div class="mosaic">' + it.join('') + '</div>';
  }
  function libraryHtml() {
    var ups = sounds().filter(isMine), saved = Array.from(S.saved).map(sbyid).filter(Boolean);
    return sec('Uploads', '', ups.length ? soundList(ups, { aud: 1 }) : '<p class="sub">Nothing uploaded yet.</p>') +
      sec('Saved', '', saved.length ? soundList(saved) : '<p class="sub">Nothing saved yet.</p>') +
      '<section class="sec"><div class="sec__head"><h2 class="h2">Collections</h2><button class="btn btn--sm btn--ghost" data-act="newcol">' + ico('plus') + 'New collection</button></div><div class="cgrid">' + S.cols.map(function (c) { return '<a class="card" href="#collection-' + c.id + '"><div class="card__art">' + mosaic(c).replace('class="mosaic"', 'class="mosaic" style="height:100%;border-radius:0"') + '</div><div class="card__t">' + esc(c.name) + '</div><div class="card__s">' + pl(c.items.length, 'sound') + ' · Private</div></a>'; }).join('') + '</div></section>';
  }
  function viewLibrary() { main.innerHTML = '<div class="pg"><div class="pghead"><h1 class="h1">Your library</h1><a class="btn only-desk" href="#upload">' + ico('plus') + 'Upload</a></div>' + libraryHtml() + '</div>'; observeCanvases(); }
  function colOf(id) { return S.cols.filter(function (c) { return c.id === id; })[0]; }
  function viewCollection(id) {
    var c = colOf(id); if (!c) { main.innerHTML = '<div class="pg"><div class="empty"><h2 class="h2">Nothing here.</h2><a class="btn" href="#library">Your library</a></div></div>'; return; }
    var rows = c.items.map(function (i, ix) {
      var s = sbyid(i), ow = person(s.owner); if (!s) return '';
      var r = soundRow(s, { src: 'From ' + ow.name + ' · ' + D.PERMS[s.permission].label });
      if (S.editCol) r = '<div style="display:flex;align-items:center;gap:4px"><div style="flex:1;min-width:0;pointer-events:none">' + r + '</div><button class="ib" data-act="colmove" data-i="' + ix + '" data-d="-1" aria-label="Move up">' + ico('up') + '</button><button class="ib" data-act="colmove" data-i="' + ix + '" data-d="1" aria-label="Move down">' + ico('down') + '</button><button class="ib" data-act="colremove" data-i="' + ix + '" aria-label="Remove">' + ico('x') + '</button></div>';
      return r;
    }).join('');
    main.innerHTML = '<div class="pg"><div class="pghead"><div><h1 class="h1">' + esc(c.name) + '</h1><p class="sub mt8">Private · ' + pl(c.items.length, 'sound') + '</p></div></div>' +
      '<div class="acts" style="margin-top:0"><button class="btn" data-act="playall" ' + (c.items.length ? '' : 'disabled') + '>' + ico('plus').replace(/<path[^>]*>/, '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>') + 'Play all</button><button class="btn btn--ghost" data-act="colsess">Bring into a Session</button><button class="btn btn--ghost" style="flex:0 0 auto" data-act="coledit">' + (S.editCol ? 'Done' : 'Edit') + '</button><button class="ib" data-act="colmenu" aria-label="More">' + ico('dots') + '</button></div>' +
      (c.items.length ? '<div class="list mt16">' + rows + '</div>' : '<div class="empty"><h2 class="h2">Nothing here yet.</h2><a class="btn" href="#sounds">Find sounds</a></div>') + '</div>';
    observeCanvases();
  }

  /* ---------- profile ---------- */
  var EX = { artist: 'bogo', producer: 'dre', vocalist: 'maya' };
  function viewProfile() {
    var p = person(EX[S.profEx]), me = p.id === D.ME;
    var list = sounds().filter(function (s) { return s.owner === p.id && (me || visible(s)); });
    var types = []; list.forEach(function (s) { if (types.indexOf(s.type) < 0) types.push(s.type); });
    types.sort(function (a, b) { return D.TYPES.indexOf(typeOf(a)) - D.TYPES.indexOf(typeOf(b)); });
    var chip = types.indexOf(S.profChip) >= 0 ? S.profChip : '', shown = chip ? list.filter(function (s) { return s.type === chip; }) : list;
    var head = types.length === 1 ? typeOf(types[0]).plural : 'Sounds';
    var chips = types.length > 1 ? '<div class="tabs mt16">' + types.map(function (t) { return '<button class="pill' + (chip === t ? ' is-on' : '') + '" data-act="profchip" data-t="' + t + '" aria-pressed="' + (chip === t) + '">' + typeOf(t).plural + ' ' + list.filter(function (s) { return s.type === t; }).length + '</button>'; }).join('') + '</div>' : '';
    var rows = shown.map(function (s) { var priv = s.audience !== 'public'; return soundRow(s, { aud: me && priv, line: priv && s.audience === 'only-me' ? 'Only you see this' : (me && priv ? 'Visible to ' + audLabel(s.audience).toLowerCase() : '') }); }).join('');
    var sw = '<div class="exs"><span class="sub">Example profile:</span><div class="seg2" role="group" aria-label="Example profile">' + ['artist', 'producer', 'vocalist'].map(function (k) { return '<button data-act="profex" data-v="' + k + '" aria-pressed="' + (S.profEx === k) + '">' + k[0].toUpperCase() + k.slice(1) + '</button>'; }).join('') + '</div></div><p class="cap mt8">No sounds, no section.</p>';
    var acts = me ? '<button class="btn btn--sm" data-act="toast" data-m="Editing is not part of this preview">Edit profile</button>' + (S.nav === 'A' ? '<a class="btn btn--sm btn--ghost" href="#library">Library</a><a class="btn btn--sm btn--ghost" href="#upload">' + ico('plus') + 'Upload</a>' : '') : '<button class="btn btn--sm" data-act="toast" data-m="Connection requests are not part of this preview">Connect</button><button class="btn btn--sm btn--ghost" data-act="toast" data-m="Messages are not part of this preview">Message</button>';
    main.innerHTML = '<div class="pg"><div class="ph">' + face(p, 144).replace(/width:144px;height:144px/, '').replace('class="pc ', 'class="ph__img pc ') + '<div style="min-width:0"><div class="ph__name"><span>' + esc(p.name) + '</span>' + (p.verified ? seal() : '') + '</div><p class="sub mt8">' + esc(p.spec + ' · ' + placeOf(p)) + '</p>' + (p.tagline ? '<p class="mt8">' + esc(p.tagline) + '</p>' : '') + '<div class="chips mt16">' + acts + '</div></div></div>' +
      (me ? sec('Featured', '', '<div class="feat"><div class="feat__art"><img src="' + ART.scenic + '" alt=""></div><div><div class="h2">Scenic</div><p class="sub mt8">Mixtape · 2026</p><button class="btn btn--sm btn--ghost mt16" data-act="nothing">Listen</button></div></div>') : '') +
      '<div class="mt24">' + sw + '</div>' +
      (list.length ? sec(head, '', chips + '<div class="list mt16" style="margin-top:12px">' + rows + '</div>') : '') +
      (me ? sec('Discography', '', '<div class="shelf"><div class="card"><div class="card__art"><img src="' + ART.scenic + '" alt=""></div><div class="card__t">Scenic</div><div class="card__s">Mixtape · 2026</div></div><div class="card"><div class="card__art"><img src="' + ART.amazing + '" alt=""></div><div class="card__t">Amazing</div><div class="card__s">Album · 2025</div></div></div><p class="cap mt16">Works: finished and released music</p>') : '') + '</div>';
    observeCanvases();
  }
  function viewStub(n) {
    var T = { home: 'Home', world: 'World', sessions: 'Sessions' };
    var extra = n === 'world' ? '<div class="globe"></div>' : '';
    main.innerHTML = '<div class="pg"><div class="pghead"><h1 class="h1">' + T[n] + '</h1></div><div class="stub">' + extra + '<p class="sub">Unchanged. Not part of this exploration.</p></div></div>';
  }

  /* ---------- shell, routing ---------- */
  function route() {
    var h = (location.hash || '#discover').slice(1) || 'discover';
    if (h.indexOf('sound-') === 0) return { n: 'sound', id: h.slice(6) };
    if (h.indexOf('collection-') === 0) return { n: 'collection', id: h.slice(11) };
    if (h.indexOf('profile-') === 0) return { n: 'profile', id: h.slice(8) };
    return { n: h };
  }
  var TABS = { A: [['home', 'Home', 'home'], ['discover', 'Discover', 'discover'], ['world', 'World', 'world'], ['sessions', 'Sessions', 'sessions'], ['profile', 'Profile', 'profile']], B: [['home', 'Home', 'home'], ['discover', 'Discover', 'discover'], ['world', 'World', 'world'], ['sounds', 'Sounds', 'sounds'], ['sessions', 'Sessions', 'sessions']] };
  function activeTab(n) {
    var B = S.nav === 'B';
    if (n === 'sounds' || n === 'sound' || n === 'upload') return B ? 'sounds' : 'discover';
    if (n === 'library' || n === 'collection') return B ? 'sounds' : 'profile';
    if (n === 'profile') return B ? '' : 'profile'; return n;
  }
  function layoutNow() { return innerWidth < 900 ? 'phone' : S.device; }
  function buildShell() {
    var lay = root.dataset.layout, nav = S.nav;
    if (lay === 'phone') {
      app.innerHTML = '<div class="content"><header class="topbar" id="topbar"></header><main class="scroll" id="main" tabindex="-1"></main><div class="mini" id="mini"></div><nav class="tabbar" id="tabbar" aria-label="Main"></nav></div>';
    } else {
      app.innerHTML = '<aside class="rail" id="rail"></aside><div class="content"><main class="scroll" id="main" tabindex="-1"></main><div class="mini" id="mini"></div></div>';
    }
    app.insertAdjacentHTML('beforeend', '<div class="scrim" id="scrim"></div><div class="sheet" id="sheet"></div><div class="toast" id="toast" role="status"></div>');
    main = $('#main'); topbar = $('#topbar'); tabbar = $('#tabbar'); rail = $('#rail'); miniEl = $('#mini'); sheetEl = $('#sheet'); scrimEl = $('#scrim'); toastEl = $('#toast');
    scrimEl.addEventListener('click', closeSheet);
  }
  function chrome() {
    var r = route(), at = activeTab(r.n), B = S.nav === 'B', desktop = root.dataset.layout === 'desktop', tabs = TABS[S.nav];
    if (desktop) {
      var items = [['home', 'Home', 'home'], ['discover', 'Discover', 'discover'], ['world', 'World', 'world']].concat(B ? [['sounds', 'Sounds', 'sounds']] : []).concat([['sessions', 'Sessions', 'sessions'], ['messages', 'Messages', 'messages']]);
      rail.innerHTML = '<div class="brand">' + markSvg() + 'OPUS</div>' + items.map(function (t) { return '<a href="#' + (t[0] === 'messages' ? 'home' : t[0]) + '"' + (t[0] === 'messages' ? ' data-act="toast" data-m="Messages are unchanged and not part of this preview"' : '') + ' class="' + (at === t[0] ? 'is-on' : '') + '"' + (at === t[0] ? ' aria-current="page"' : '') + '>' + ico(t[2]) + t[1] + '</a>'; }).join('') +
        '<div class="rail__sp"></div><a class="me" href="#profile" style="color:var(--text)">' + face(person(D.ME), 36) + '<b>Bogo</b></a><button class="ri" data-act="toast" data-m="More is unchanged and not part of this preview">' + ico('more') + 'More</button>';
    } else {
      tabbar.innerHTML = tabs.map(function (t) { return '<a href="#' + t[0] + '" class="' + (at === t[0] ? 'is-on' : '') + '"' + (at === t[0] ? ' aria-current="page"' : '') + '>' + ico(t[2]) + '<span>' + t[1] + '</span></a>'; }).join('');
      var deep = ['sound', 'collection', 'upload', 'library'].indexOf(r.n) >= 0 || (r.n === 'profile' && r.id);
      var titles = { sound: 'Sound', collection: 'Collection', upload: 'Upload', library: 'Your library' };
      var narrow = root.dataset.narrow === 'true';
      var plus = (!B && (r.n === 'discover' || r.n === 'profile' || r.n === 'sounds')) || (B && r.n === 'sounds');
      topbar.innerHTML = (deep ? '<button class="ib back" data-act="back" aria-label="Back">' + ico('back') + '</button><span class="topbar__t">' + (titles[r.n] || '') + '</span>' : '<span style="display:flex;width:28px;height:28px;align-items:center">' + markSvg() + '</span><span class="topbar__t"></span>') +
        (narrow ? '<button class="pill" data-act="preview">Preview</button>' : '') + (plus ? '<a class="ib" href="#upload" aria-label="Upload">' + ico('plus') + '</a>' : '') + (B && !deep ? '<a class="ib" href="#profile" aria-label="Profile">' + face(person(D.ME), 30) + '</a>' : '');
    }
  }
  function markSvg() { return '<svg class="mark" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M13 8.2a4.2 4.2 0 1 0 0 7.6"/></svg>'; }
  function renderRoute(keepScroll) {
    var r = route(); closeSheet();
    if (r.n === 'sounds' && S.nav === 'A') { S.scope = 'sounds'; r = { n: 'discover' }; }
    switch (r.n) {
      case 'discover': viewDiscover(); break;
      case 'sounds': viewSounds(); break;
      case 'sound': viewSound(r.id); break;
      case 'upload': viewUpload(); break;
      case 'library': viewLibrary(); break;
      case 'collection': viewCollection(r.id); break;
      case 'profile': if (r.id && EX_BY(r.id)) S.profEx = EX_BY(r.id); viewProfile(); break;
      case 'home': case 'world': case 'sessions': viewStub(r.n); break;
      default: viewDiscover();
    }
    chrome(); if (!keepScroll) main.scrollTop = 0; updateMini(); updatePlayState();
  }
  function EX_BY(id) { return id === 'bogo' ? 'artist' : id === 'dre' ? 'producer' : id === 'maya' ? 'vocalist' : ''; }
  function setLayout() {
    var narrow = innerWidth < 900, lay = narrow ? 'phone' : S.device, changed = root.dataset.layout !== lay || !main;
    root.dataset.narrow = narrow; root.dataset.frame = S.device; root.dataset.layout = lay; app.dataset.layout = lay;
    var st = $('.stage'), fit = 1; if (!narrow && S.device === 'phone') fit = Math.min(1, (st.clientHeight - 16) / 844); root.style.setProperty('--fit', fit);
    return changed;
  }
  function applyPrefs() { root.dataset.theme = S.theme; root.dataset.nav = S.nav; $$('[data-seg]').forEach(function (g) { var k = g.dataset.seg; $$('button', g).forEach(function (b) { b.setAttribute('aria-pressed', String(S[k] === b.dataset.v)); }); }); textRGB = rgbOfText(); }
  function fullRender(keepScroll) { setLayout(); applyPrefs(); buildShell(); renderRoute(keepScroll); bindApp(); }

  /* ---------- mini player + live state ---------- */
  function updateMini() {
    var cur = A2.current(), s = cur.id && sbyid(cur.id); if (!s) { miniEl.classList.remove('is-on'); miniEl.innerHTML = ''; miniEl.dataset.id = ''; return; }
    var pk = D.SBY[cur.id] ? cur.id : '';
    if (miniEl.dataset.id !== cur.id) {
      miniEl.dataset.id = cur.id;
      miniEl.innerHTML = '<div class="mini__art">' + artHtml(s) + '</div><div class="mini__t"><b>' + esc(s.title) + '</b><span>' + esc(person(s.owner).name) + '</span></div><div class="mini__wave"><canvas class="wf" data-id="' + cur.id + '" data-mode="strip"></canvas></div>' + playBtn(cur.id) + '<button class="ib" data-act="miniclose" aria-label="Close player">' + ico('x') + '</button><div class="mini__prog"></div>';
      miniEl.dataset.open = 'sound-' + cur.id;
    }
    miniEl.classList.add('is-on'); paintAll(cur.id);
  }
  function updatePlayState() {
    var cur = A2.current();
    $$('.play[data-play]', app).forEach(function (b) { var on = cur.playing && A2.real(b.dataset.play) === cur.id; b.classList.toggle('is-playing', on); b.setAttribute('aria-label', on ? 'Pause' : 'Play'); });
    $$('.snd', app).forEach(function (r) { r.classList.toggle('is-current', A2.real(r.dataset.sid) === cur.id); });
    $$('.pad', app).forEach(function (r) { r.classList.toggle('is-current', A2.real(r.dataset.play) === cur.id); });
  }
  function tickUI(cur) {
    var t = $('[data-time]', main); if (t) { var id = t.dataset.time; t.textContent = A2.real(id) === cur.id ? fmtDur(cur.pos) : '0:00'; }
    var pr = $('.mini__prog', miniEl); if (pr && cur.dur) pr.style.width = (cur.pos / cur.dur * 100) + '%';
  }
  A2.onstate(function (cur, kind) {
    updateMini(); updatePlayState(); paintAll();
    if (kind === 'end' && S.queue) { S.qi++; if (S.qi < S.queue.length) setTimeout(function () { A2.play(S.queue[S.qi], true); }, 150); else S.queue = null; }
    else if (kind === 'play' && S.queue && A2.real(S.queue[S.qi]) !== cur.id) S.queue = null;
  });

  /* ---------- events ---------- */
  function sessionSheet(label, id) {
    var rows = D.SESSIONS.filter(function (x) { return x.youIn; }).map(function (x) { return '<button class="srow" data-act="tosess" data-n="' + esc(x.live ? x.title : x.when.replace(/ PM$/, ' PM')) + '" data-lab="' + esc(label) + '"><span class="srow__t">' + (x.live ? 'Live now: ' + esc(x.title) + ' (you’re in)' : esc(x.title)) + '</span></button>'; }).join('');
    openSheet('Add to a Session', rows + '<button class="srow" data-act="newsess" data-lab="' + esc(label) + '">' + ico('plus') + '<span class="srow__t">Start a new Session</span></button>');
  }
  function colSheet(id) {
    var rows = S.cols.map(function (c) { var on = c.items.indexOf(id) >= 0; return '<button class="srow' + (on ? ' is-on' : '') + '" data-act="coltoggle" data-id="' + id + '" data-c="' + c.id + '"><span class="srow__t">' + esc(c.name) + '<small>' + pl(c.items.length, 'sound') + '</small></span>' + ico('check', 'chk') + '</button>'; }).join('');
    openSheet('Add to a collection', rows + '<button class="srow" data-act="newcol" data-id="' + id + '">' + ico('plus') + '<span class="srow__t">New collection</span></button>');
  }
  function menuSheet(id) {
    var s = sbyid(id);
    openSheet(s.title, '<button class="srow" data-act="addcol" data-id="' + id + '">' + ico('folder') + '<span class="srow__t">Add to a collection</span></button><button class="srow" data-act="addsess" data-id="' + id + '">' + ico('sessions') + '<span class="srow__t">Add to a Session</span></button><button class="srow" data-act="startsess" data-id="' + id + '">' + ico('plus') + '<span class="srow__t">Start a Session</span></button><button class="srow" data-act="share" data-id="' + id + '">' + ico('share') + '<span class="srow__t">Share</span></button><button class="srow" data-act="report">' + ico('dash') + '<span class="srow__t">Report</span></button>');
  }
  function shareSheet(id) {
    var s = sbyid(id), a = 'opuscollect.net/' + person(s.owner).handle + '/sounds/' + id;
    openSheet('Share', '<p class="sub">Anyone who may hear this sound can open it here.</p><div class="panel mt16" style="word-break:break-all;font-size:15px">' + a + '</div>', '<button class="btn" data-act="copy" data-a="' + a + '">' + ico('link') + 'Copy link</button>');
  }
  function newColSheet(addId) { openSheet('New collection', '<label class="lbl" for="nc-name" style="margin-top:4px">Name</label><input class="field" id="nc-name" placeholder="For example, Rainy day drums" autocomplete="off">', '<button class="btn" data-act="createcol" data-id="' + (addId || '') + '">Create</button>'); setTimeout(function () { var i = $('#nc-name'); if (i) i.focus(); }, 260); }
  function audSheet(id) {
    var s = sbyid(id);
    openSheet('Who can hear', D.AUDIENCES.map(function (a) { return '<button class="srow' + (s.audience === a.key ? ' is-on' : '') + '" data-act="setaud" data-id="' + id + '" data-v="' + a.key + '"><span class="srow__t">' + a.label + '<small>' + a.line + '</small></span>' + ico('check', 'chk') + '</button>'; }).join(''));
  }
  function previewSheet() {
    openSheet('Preview', '<p class="cap">Concept preview. Example people and sounds.</p><h4 class="lbl">Theme</h4><div class="seg2" role="group">' + ['dark', 'light'].map(function (v) { return '<button data-act="pv" data-k="theme" data-v="' + v + '" aria-pressed="' + (S.theme === v) + '">' + v[0].toUpperCase() + v.slice(1) + '</button>'; }).join('') + '</div><h4 class="lbl">Navigation</h4><div class="seg2" role="group">' + [['A', 'A Unified'], ['B', 'B Sounds tab']].map(function (v) { return '<button data-act="pv" data-k="nav" data-v="' + v[0] + '" aria-pressed="' + (S.nav === v[0]) + '">' + v[1] + '</button>'; }).join('') + '</div>');
  }
  var ACTS = {
    closesheet: closeSheet, back: function () { if (S.hist > 0) history.back(); else location.hash = 'discover'; },
    toast: function (el) { toast(el.dataset.m); }, nothing: function () {},
    try: function (el) { S.q = el.dataset.q; S.scope = 'all'; S.pinAll = false; var i = $('#dv-q'); if (i) i.value = S.q; updateDiscover(); },
    clearq: function () { S.q = ''; S.pinAll = false; var i = $('#dv-q'); i.value = ''; i.focus(); updateDiscover(); },
    clearsq: function () { S.sq = ''; var i = $('#sd-q'); i.value = ''; updateSounds(); },
    scope: function (el) { var v = el.dataset.scope, n = route().n; S.scope = v; S.pinAll = v === 'all'; if (n === 'discover' || (n === 'sounds' && S.nav === 'A')) updateDiscover(); else location.hash = 'discover'; },
    rmfact: function (el) { var P = parseQuery(S.q), f = P.facts[+el.dataset.i]; if (f) { S.q = S.q.replace(f.raw, ' ').replace(/\s+/g, ' ').trim(); var i = $('#dv-q'); if (i) i.value = S.q; updateDiscover(); } },
    rmsfact: function (el) { var P = parseQuery(S.sq), f = P.facts[+el.dataset.i]; if (f) { S.sq = S.sq.replace(f.raw, ' ').replace(/\s+/g, ' ').trim(); var i = $('#sd-q'); if (i) i.value = S.sq; updateSounds(); } },
    rmui: function (el) { delete S.ui[el.dataset.s][el.dataset.k]; refresh(); },
    clearall: function () { S.q = ''; S.sq = ''; Object.keys(S.ui).forEach(function (k) { S.ui[k] = {}; }); S.pinAll = false; var i = $('#dv-q'); if (i) i.value = ''; var j = $('#sd-q'); if (j) j.value = ''; refresh(); },
    clearui: function (el) { S.ui[el.dataset.s] = {}; refresh(); openFilters(el.dataset.s); },
    sort: function (el) { S.sort = el.dataset.v; refresh(); },
    tile: function (el) { var t = el.dataset.t; S.ui.sounds.types = [t]; refresh(); main.scrollTop = 0; },
    toggle: function (el) { var s = el.dataset.s, k = el.dataset.k; uiSet(s, k, !S.ui[s][k]); if (el.dataset.inline) el.setAttribute('aria-checked', String(!!S.ui[s][k])); refresh(); },
    pick: function (el) { openPicker(el.dataset.k, el.dataset.s, !!el.dataset.from); },
    filters: function (el) { openFilters(el.dataset.s); },
    pmulti: function (el) { var s = el.dataset.s, k = el.dataset.k, v = el.dataset.v, a = (S.ui[s][k] || []).slice(), i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); uiSet(s, k, a); el.classList.toggle('is-on'); refresh(); },
    psingle: function (el) { var s = el.dataset.s, k = el.dataset.k, v = el.dataset.v; if (k === 'price') v = +v; uiSet(s, k, S.ui[s][k] === v ? '' : v); refresh(); if (el.dataset.back) openFilters(s); else closeSheet(); },
    pclear: function (el) { var s = el.dataset.s; uiSet(s, el.dataset.k, ''); refresh(); closeSheet(); },
    pdone: function (el) {
      var s = el.dataset.s, k = $('.sheet__head h3', sheetEl).textContent;
      if (k === 'BPM') { var p = S.pend; uiSet(s, 'bpm', (p.min === 60 && p.max === 200 && !p.half) ? '' : { min: p.min, max: p.max, half: p.half }); }
      if (k === 'Key') { var q = S.pend; uiSet(s, 'key', q.note ? { note: q.note, mode: q.mode } : ''); }
      refresh(); if (el.dataset.back) openFilters(s); else closeSheet();
    },
    knote: function (el) { S.pend.note = el.dataset.v; $$('.keys12 button', sheetEl).forEach(function (b) { b.classList.toggle('is-on', b === el); }); },
    kmode: function (el) { S.pend.mode = el.dataset.v; $$('.seg2 button', sheetEl).forEach(function (b) { b.setAttribute('aria-pressed', String(b === el)); }); },
    libseg: function (el) { S.libSeg = el.dataset.v; viewSounds(); },
    menu: function (el) { menuSheet(el.dataset.id); }, share: function (el) { shareSheet(el.dataset.id); },
    addcol: function (el) { colSheet(el.dataset.id); }, addsess: function (el) { sessionSheet('Added', el.dataset.id); },
    tosess: function (el) { toast('Added to ' + el.dataset.n); closeSheet(); },
    newsess: function () { toast('Started a new Session'); closeSheet(); },
    startsess: function (el) { toast('Started a Session with ' + sbyid(el.dataset.id).title); closeSheet(); },
    request: function (el) { toast('Request sent to ' + person(sbyid(el.dataset.id).owner).name.split(' ')[0]); },
    download: function () { toast('Downloads are off in this preview'); },
    report: function () { toast('Thanks. Reports are not sent in this preview'); closeSheet(); },
    coltoggle: function (el) { var c = colOf(el.dataset.c), i = c.items.indexOf(el.dataset.id); if (i >= 0) c.items.splice(i, 1); else { c.items.push(el.dataset.id); toast('Added to ' + c.name); } el.classList.toggle('is-on', i < 0); $('small', el).textContent = pl(c.items.length, 'sound'); },
    newcol: function (el) { newColSheet(el.dataset.id); },
    createcol: function (el) { var n = ($('#nc-name').value || '').trim(); if (!n) { $('#nc-name').focus(); return; } var c = { id: 'c' + Date.now(), name: n, items: el.dataset.id ? [el.dataset.id] : [] }; S.cols.push(c); toast(el.dataset.id ? 'Added to ' + n : 'Created ' + n); closeSheet(); var r = route().n; if (r === 'library' || (r === 'sounds' && S.libSeg === 'library')) renderRoute(true); },
    copy: function (el) { var a = el.dataset.a; try { navigator.clipboard.writeText(a).then(function () { toast('Link copied'); }, function () { toast('Copy the address above'); }); } catch (e) { toast('Copy the address above'); } closeSheet(); },
    audience: function (el) { audSheet(el.dataset.id); },
    setaud: function (el) { sbyid(el.dataset.id).audience = el.dataset.v; toast('Who can hear: ' + audLabel(el.dataset.v)); closeSheet(); renderRoute(true); },
    owner: function (el) { var id = el.dataset.id; openSheet('Your sound', '<button class="srow" data-act="toast" data-m="Editing is not part of this preview"><span class="srow__t">Edit</span></button><button class="srow" data-act="toast" data-m="A new version would be added. Not part of this preview"><span class="srow__t">Replace audio<small>Adds a new version</small></span></button><button class="srow" data-act="confirmrm" data-id="' + id + '"><span class="srow__t">Remove</span></button>'); },
    confirmrm: function (el) { openSheet('Remove this sound?', '<p class="sub">It leaves your library and every collection. This is only an example.</p>', '<button class="btn btn--ghost" data-act="closesheet">Cancel</button><button class="btn" data-act="dorm" data-id="' + el.dataset.id + '">Remove</button>'); },
    dorm: function (el) { S.removed[el.dataset.id] = 1; if (A2.current().id === el.dataset.id) A2.stop(); S.saved.delete(el.dataset.id); S.cols.forEach(function (c) { c.items = c.items.filter(function (i) { return i !== el.dataset.id; }); }); closeSheet(); toast('Removed'); location.hash = 'library'; },
    playall: function () { var c = colOf(route().id); if (!c || !c.items.length) return; S.queue = c.items.slice(); S.qi = 0; A2.play(S.queue[0], true); S.queue = c.items.slice(); toast('Playing ' + c.name); },
    colsess: function () { sessionSheet('Brought into'); },
    coledit: function () { S.editCol = !S.editCol; viewCollection(route().id); },
    colmove: function (el) { var c = colOf(route().id), i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= c.items.length) return; var t = c.items[i]; c.items[i] = c.items[j]; c.items[j] = t; viewCollection(c.id); },
    colremove: function (el) { var c = colOf(route().id); c.items.splice(+el.dataset.i, 1); viewCollection(c.id); },
    colmenu: function () { openSheet('Collection', '<button class="srow" data-act="rename"><span class="srow__t">Rename</span></button><button class="srow" data-act="confirmdel"><span class="srow__t">Delete</span></button>'); },
    rename: function () { var c = colOf(route().id); openSheet('Rename', '<input class="field" id="rn-name" value="' + esc(c.name) + '" aria-label="Name">', '<button class="btn" data-act="dorename">Save</button>'); },
    dorename: function () { var n = $('#rn-name').value.trim(); if (!n) return; colOf(route().id).name = n; closeSheet(); toast('Renamed'); viewCollection(route().id); },
    confirmdel: function () { openSheet('Delete this collection?', '<p class="sub">The sounds stay where they are. Only the collection goes.</p>', '<button class="btn btn--ghost" data-act="closesheet">Cancel</button><button class="btn" data-act="dodel">Delete</button>'); },
    dodel: function () { var id = route().id; S.cols = S.cols.filter(function (c) { return c.id !== id; }); closeSheet(); toast('Collection deleted'); location.hash = 'library'; },
    profex: function (el) { S.profEx = el.dataset.v; S.profChip = ''; viewProfile(); },
    profchip: function (el) { S.profChip = S.profChip === el.dataset.t ? '' : el.dataset.t; viewProfile(); },
    miniclose: function () { S.queue = null; A2.stop(); },
    preview: previewSheet,
    pv: function (el) { S[el.dataset.k] = el.dataset.v; store(el.dataset.k, el.dataset.v); fullRender(true); previewSheet(); },
    /* upload */
    uptype: function (el) { S.up.type = el.dataset.t; var t = typeOf(S.up.type); S.up.perm = t.group === 'Songs in progress' ? 'collab' : 'free'; viewUpload(); },
    upnext: function () { if (S.up.step < 4) { S.up.step++; viewUpload(); main.scrollTop = 0; } },
    upback: function () { if (S.up.step > 1) { S.up.step--; viewUpload(); main.scrollTop = 0; } },
    upexample: function () {
      var u = S.up, pool = sounds().filter(function (s) { return s.type === u.type && !isMine(s); }), ex = pool[0] || sbyid('dusty-94');
      A2.make(ex.id); u.ex = ex.id; u.peaks = A2.peaks(ex.id); u.file = u.type === 'pack' ? 'Example pack' : 'example-' + ex.id + '.wav'; u.dur = ex.durationSec; u.files = u.type === 'pack' ? ['kick.wav', 'snare.wav', 'loop-a.wav'] : [];
      if (!u.title) u.title = ''; u.bpm = u.bpm || (ex.bpm || ''); u.key = u.key || ex.key || ''; u.genre = u.genre || ex.genre; u.mood = u.mood || ex.mood; u.inst = u.inst || ex.instrument; viewUpload();
    },
    upkey: function () { S.pend = { note: '', mode: '' }; var u = S.up, m = keyOf(u.key) || { note: '', mode: '' }; S.pend = { note: m.note, mode: m.mode };
      openSheet('Key', '<div class="keys12">' + NOTES.map(function (n) { return '<button data-act="upknote" data-v="' + n + '" class="' + (m.note === n ? 'is-on' : '') + '">' + n + '</button>'; }).join('') + '</div><div class="seg2 mt16" role="group"><button data-act="upkmode" data-v="major" aria-pressed="' + (m.mode === 'major') + '">Major</button><button data-act="upkmode" data-v="minor" aria-pressed="' + (m.mode === 'minor') + '">Minor</button></div>', '<button class="btn" data-act="upkdone">Done</button>'); },
    upknote: function (el) { S.pend.note = el.dataset.v; $$('.keys12 button', sheetEl).forEach(function (b) { b.classList.toggle('is-on', b === el); }); },
    upkmode: function (el) { S.pend.mode = el.dataset.v; $$('.seg2 button', sheetEl).forEach(function (b) { b.setAttribute('aria-pressed', String(b === el)); }); },
    upkdone: function () { var p = S.pend; S.up.key = p.note ? p.note + ' ' + (p.mode || 'minor') : ''; closeSheet(); viewUpload(); },
    uplook: function (el) { var a = S.up.looking, i = a.indexOf(el.dataset.v); if (i >= 0) a.splice(i, 1); else a.push(el.dataset.v); el.classList.toggle('is-on'); },
    upset: function (el) { S.up[el.dataset.f] = S.up[el.dataset.f] === el.dataset.v ? '' : el.dataset.v; viewUpload(); },
    tap: function () { var now = performance.now(), t = S.tapT; if (t.length && now - t[t.length - 1] > 2500) t.length = 0; t.push(now); if (t.length > 5) t.shift(); if (t.length > 1) { var bpm = Math.round(60000 / ((t[t.length - 1] - t[0]) / (t.length - 1))); S.up.bpm = Math.max(40, Math.min(220, bpm)); $('#up-bpm').value = S.up.bpm; } },
    upaud: function (el) { S.up.aud = el.dataset.v; viewUpload(); }, upperm: function (el) { S.up.perm = el.dataset.v; viewUpload(); },
    uprights: function () { S.up.rights = !S.up.rights; viewUpload(); },
    uppub: function () { var u = S.up; publishUp(u.aud || (typeOf(u.type).group === 'Songs in progress' ? 'only-me' : 'public')); },
    upkeep: function () { publishUp('only-me'); }
  };
  function bindApp() { /* delegated listeners are on document and bound once */ }
  document.addEventListener('click', function (e) {
    if (!app.contains(e.target)) { var pv = e.target.closest('[data-seg] button'); if (pv) { var g = pv.parentNode.dataset.seg; S[g] = pv.dataset.v; store(g, pv.dataset.v); fullRender(true); } return; }
    var t = e.target.closest('[data-play],[data-save],[data-act],[data-open],a[href^="#"]'); if (!t || !app.contains(t)) return;
    if (t.dataset.play) { e.preventDefault(); e.stopPropagation(); S.queue = null; A2.toggle(t.dataset.play); return; }
    if (t.dataset.save) { e.preventDefault(); e.stopPropagation(); var id = t.dataset.save, on; if (S.saved.has(id)) { S.saved.delete(id); on = false; } else { S.saved.add(id); on = true; } $$('[data-save="' + id + '"]').forEach(function (b) { b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', String(on)); }); toast(on ? 'Saved' : 'Removed from saved'); if (route().n === 'library' || (route().n === 'sounds' && S.libSeg === 'library')) { /* keep list stable until reload */ } return; }
    if (t.dataset.act) { e.preventDefault(); e.stopPropagation(); var f = ACTS[t.dataset.act]; if (f) f(t); if (t.tagName === 'A' && t.getAttribute('href') && t.dataset.act === 'toast') {} return; }
    if (t.dataset.open) { var o = t.dataset.open; if (o === 'sessions') location.hash = 'sessions'; else location.hash = o; return; }
  });
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.snd,.pad,.por,.card[data-open]')) { e.preventDefault(); e.target.click(); } });
  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t.id === 'dv-q') { S.q = t.value; if (!S.q) S.pinAll = false; updateDiscover(); }
    else if (t.id === 'sd-q') { S.sq = t.value; updateSounds(); }
    else if (t.id === 'up-title') { S.up.title = t.value; var b = $('[data-act=upnext]'); if (b) b.disabled = !t.value.trim(); }
    else if (t.id === 'up-bpm') S.up.bpm = t.value; else if (t.id === 'up-ctx') S.up.ctx = t.value;
    else if (t.id === 'f-creator') { uiSet('sounds', 'creator', t.value.trim()); refresh(); }
    else if (t.id === 'bp-a' || t.id === 'bp-b') { bpmFill(); $('#bp-x').value = ''; }
    else if (t.id === 'bp-x') { var v = +t.value; if (v >= 60 && v <= 200) { $('#bp-a').value = v; $('#bp-b').value = v; bpmFill(); } }
  });
  document.addEventListener('click', function (e) { if (e.target && e.target.id === 'bp-h') { S.pend.half = !S.pend.half; e.target.setAttribute('aria-checked', String(S.pend.half)); $('#bp-read').textContent = bpmLabel(S.pend); } });
  document.addEventListener('change', function (e) {
    if (e.target.id !== 'up-file') return; var fs = Array.prototype.slice.call(e.target.files || []); if (!fs.length) return; var u = S.up;
    u.file = fs[0].name; u.files = u.type === 'pack' ? fs.map(function (f) { return f.name; }) : []; u.ex = ''; u.dur = 0;
    A2.decode(fs[0]).then(function (r) { if (r) { u.peaks = r.peaks; u.dur = r.dur; } else { u.peaks = new Array(240).fill(0.03); } if (!u.title) u.title = fs[0].name.replace(/\.[^.]+$/, ''); if (route().n === 'upload') viewUpload(); });
  });
  /* seek on the big waveform */
  function seekFrom(e) { var w = e.target.closest('#pw'); if (!w) return false; var r = w.getBoundingClientRect(); A2.seek(w.dataset.sid, (e.clientX - r.left) / r.width); return true; }
  var dragging = false;
  document.addEventListener('pointerdown', function (e) { if (e.target.closest && e.target.closest('#pw')) { dragging = true; S.queue = null; seekFrom(e); } });
  document.addEventListener('pointermove', function (e) { if (dragging) { var w = $('#pw'); if (w) { var r = w.getBoundingClientRect(); A2.seek(w.dataset.sid, (e.clientX - r.left) / r.width); } } });
  document.addEventListener('pointerup', function () { dragging = false; });
  /* tap the strip under a playing row on phones to seek */
  document.addEventListener('click', function (e) { var st = e.target.closest && e.target.closest('.snd__strip'); if (st && app.contains(st)) { e.stopPropagation(); var r = st.getBoundingClientRect(), id = st.parentNode.dataset.sid; A2.seek(id, (e.clientX - r.left) / r.width); } }, true);

  window.addEventListener('hashchange', function () { S.hist++; if (route().n === 'discover') { S.scope = 'all'; S.pinAll = false; } renderRoute(); });
  var rz; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { var ch = setLayout(); if (ch) fullRender(true); else paintAll(); }, 120); });

  /* ---------- init ---------- */
  var sv = store('theme'); if (sv === 'light' || sv === 'dark') S.theme = sv;
  sv = store('nav'); if (sv === 'A' || sv === 'B') S.nav = sv;
  sv = store('device'); S.device = sv === 'phone' ? 'phone' : 'desktop';
  fullRender();
})();
