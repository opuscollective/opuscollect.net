/* Opus Sound Library concept: synthesised audio. No files, no network. Buffers are rendered in JS from a recipe,
   peaks are measured from the rendered samples, playback goes through one shared AudioContext. */
(function () {
  var SR = 22050, PEAKS = 240, TAU = Math.PI * 2;
  var D = window.DATA;
  var bufs = {}, peaks = {}, subs = [], tickers = [], waiters = [], queue = [], busy = false;
  var ctx = null, master = null, src = null, wall0 = 0, off = 0, raf = 0;
  var cur = { id: null, playing: false, pos: 0, dur: 0, loop: false };

  function hash(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { var a = seed || 1; return function () { a |= 0; a = a + 0x6D2B79F5 | 0; var t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  var NOTE = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function parseKey(k) { var m = /^([A-G]#?)\s*(major|minor)/.exec(k || ''); return m ? { root: NOTE[m[1]], minor: m[2] === 'minor' } : { root: 0, minor: true }; }
  function mtof(m) { return 440 * Math.pow(2, (m - 69) / 12); }
  function real(id) { var s = D.SBY[id]; return s && s.type === 'pack' && s.packItems ? s.packItems[0] : id; }

  /* ---- voices: each writes into C.buf starting at sample i0. Envelopes use running products and sines use
     rotation oscillators, so a sound renders in a few milliseconds. ---- */
  function Dc(k) { return Math.exp(-k / SR); }
  function kick(C, i0, vol) {
    var buf = C.buf, n = C.n, ph = 0, e1 = 1, e2 = 1, d1 = Dc(30), d2 = Dc(8), L = 0.38 * SR | 0, i = i0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } ph += TAU * (46 + 100 * e1) / SR; buf[i] += Math.sin(ph) * e2 * vol; e1 *= d1; e2 *= d2; }
  }
  function snare(C, i0, vol) {
    var buf = C.buf, n = C.n, p = 0, e1 = 1, e2 = 1, d1 = Dc(20), d2 = Dc(28), L = 0.2 * SR | 0, i = i0, w = TAU * 188 / SR, ph = 0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var x = C.r() * 2 - 1, hp = x - p * 0.6; p = x; ph += w; buf[i] += (hp * e1 * 0.55 + Math.sin(ph) * e2 * 0.5) * vol; e1 *= d1; e2 *= d2; }
  }
  function hat(C, i0, vol, open) {
    var buf = C.buf, n = C.n, p = 0, e = 1, d = Dc(open ? 16 : 75), L = (open ? 0.2 : 0.05) * SR | 0, i = i0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var x = C.r() * 2 - 1; buf[i] += (x - p) * e * vol * 0.4; p = x; e *= d; }
  }
  function osc(f) { var w = TAU * f / SR; return { c: Math.cos(w), s: Math.sin(w), x: 0, y: 1 }; }
  function step(o) { var x = o.x * o.c + o.y * o.s; o.y = o.y * o.c - o.x * o.s; o.x = x; return x; }
  function bass(C, i0, len, m, vol) {
    var buf = C.buf, n = C.n, o = osc(mtof(m)), o2 = osc(mtof(m) * 2), e = 1, d = Dc(2.2), L = (len + 0.08) * SR | 0, i = i0, a = 0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR, g = (a < 1 ? (a += 1 / (0.006 * SR)) : 1) * e * (t > len ? Math.max(0, 1 - (t - len) / 0.08) : 1); buf[i] += (step(o) + 0.25 * step(o2)) * Math.min(1, g) * vol; e *= d; }
  }
  function pluck(C, i0, len, m, vol) {
    var buf = C.buf, n = C.n, f = mtof(m), N = Math.max(2, Math.round(SR / f)), line = new Float32Array(N), prev = 0, k;
    for (k = 0; k < N; k++) { prev = prev * 0.5 + (C.r() * 2 - 1) * 0.5; line[k] = prev; }
    var idx = 0, L = (len + 0.45) * SR | 0, i = i0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var a = line[idx], b = line[idx + 1 < N ? idx + 1 : 0]; line[idx] = 0.4975 * (a + b); idx = idx + 1 < N ? idx + 1 : 0; buf[i] += a * vol * 0.9; }
  }
  function keys(C, i0, len, m, vol) {
    var buf = C.buf, n = C.n, f = mtof(m), o = osc(f), o2 = osc(f * 2), e = 1, e2 = 1, d = Dc(1.7), d2 = Dc(6), L = (len + 0.2) * SR | 0, i = i0, at = 0.008 * SR;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR, g = Math.min(1, j / at) * e * (t > len ? Math.max(0, 1 - (t - len) / 0.2) : 1); buf[i] += (step(o) + 0.4 * e2 * step(o2)) * g * vol * 0.55; e *= d; e2 *= d2; }
  }
  function saw(ph) { return 2 * (ph - Math.floor(ph)) - 1; }
  function pad(C, i0, len, m, vol, atk) {
    var buf = C.buf, n = C.n, f = mtof(m), lp = 0, L = (len + 0.35) * SR | 0, p1 = 0, p2 = 0, i = i0;
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR; p1 += f * 1.003 / SR; p2 += f * 0.997 / SR; var g = Math.min(1, t / atk) * (t > len ? Math.max(0, 1 - (t - len) / 0.35) : 1); lp += 0.09 * ((saw(p1) + saw(p2)) * 0.5 - lp); buf[i] += lp * g * vol; }
  }
  function synth(C, i0, len, m, vol) {
    var buf = C.buf, n = C.n, f = mtof(m), lp = 0, ph = 0, L = (len + 0.1) * SR | 0, i = i0, e = 1, e2 = 1, d = Dc(7), d2 = Dc(1.5);
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR; ph += f / SR; lp += (0.04 + 0.35 * e) * (saw(ph) - lp); buf[i] += lp * Math.min(1, t / 0.004) * (t > len ? Math.max(0, 1 - (t - len) / 0.1) : 1) * e2 * vol; e *= d; e2 *= d2; }
  }
  function brass(C, i0, len, m, vol) {
    var buf = C.buf, n = C.n, f = mtof(m), lp = 0, ph = 0, L = (len + 0.12) * SR | 0, i = i0, e = 1, d = Dc(14);
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR; ph += f / SR; lp += (0.03 + 0.25 * (1 - e)) * (saw(ph) - lp); buf[i] += lp * Math.min(1, t / 0.03) * (t > len ? Math.max(0, 1 - (t - len) / 0.12) : 1) * vol; e *= d; }
  }
  function vox(C, i0, len, m, vol, vowel) {
    var buf = C.buf, n = C.n, f = mtof(m), ph = 0, F = vowel ? [700, 1150] : [320, 850], f1 = 2 * Math.sin(Math.PI * F[0] / SR), f2 = 2 * Math.sin(Math.PI * F[1] / SR);
    var l1 = 0, b1 = 0, l2 = 0, b2 = 0, L = (len + 0.2) * SR | 0, q = 0.16, i = i0, vib = osc(5.4);
    for (var j = 0; j < L; j++, i++) { if (i >= n) { if (!C.wrap) break; i -= n; } var t = j / SR; ph += f * (1 + 0.006 * step(vib) * Math.min(1, t / 0.4)) / SR; var x = saw(ph);
      l1 += f1 * b1; var h1 = x - l1 - q * b1; b1 += f1 * h1; l2 += f2 * b2; var h2 = x - l2 - q * b2; b2 += f2 * h2;
      buf[i] += (b1 + 0.55 * b2) * Math.min(1, t / 0.09) * (t > len ? Math.max(0, 1 - (t - len) / 0.2) : 1) * vol * 0.6; }
  }
  function put(C, i, v) { if (i >= C.n) { if (!C.wrap) return false; i %= C.n; } C.buf[i] += v; return true; }

  /* ---- musical helpers ---- */
  function chords(s, key) {
    var base = 48 + key.root, jazz = s.genre === 'Jazz', out;
    if (jazz) out = key.minor ? [[2, [0, 3, 7, 10]], [7, [0, 4, 7, 10]], [0, [0, 3, 7, 10]], [0, [0, 3, 7, 10]]] : [[2, [0, 3, 7, 10]], [7, [0, 4, 7, 10]], [0, [0, 4, 7, 11]], [0, [0, 4, 7, 11]]];
    else out = key.minor ? [[0, [0, 3, 7]], [8, [0, 4, 7]], [3, [0, 4, 7]], [10, [0, 4, 7]]] : [[0, [0, 4, 7]], [7, [0, 4, 7]], [9, [0, 3, 7]], [5, [0, 4, 7]]];
    return out.map(function (c) { return { root: base + c[0], notes: c[1].map(function (x) { return base + c[0] + x; }) }; });
  }
  function scale(key) { var iv = key.minor ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]; var o = []; for (var oct = 0; oct < 3; oct++) iv.forEach(function (x) { o.push(60 + key.root + x + 12 * (oct - 1)); }); return o; }

  function drumPattern(C, s, bars, step, density) {
    var g = s.genre, bpm = s.bpm, h = hash(s.id) % 3, i, b, st, K, SN, HT, swing = (g === 'R&B' || g === 'Soul' || g === 'Jazz') ? 0.16 : (g === 'Hip-hop' ? 0.08 : 0);
    if (bpm >= 130 || g === 'Trap') { K = [[0, 7, 10, 14], [0, 3, 10], [0, 6, 7, 11]][h]; SN = [8]; HT = 'trap'; }
    else if (g === 'House') { K = [0, 4, 8, 12]; SN = [4, 12]; HT = 'house'; }
    else if (g === 'Afrobeats') { K = [[0, 3, 6, 10, 13], [0, 3, 7, 10], [0, 6, 10, 13]][h]; SN = [4, 12]; HT = 'shaker'; }
    else { K = [[0, 6, 10], [0, 7, 10], [0, 3, 10]][h]; SN = [4, 12]; HT = 'eighths'; }
    for (b = 0; b < bars; b++) for (st = 0; st < 16; st++) {
      var t = Math.round(((b * 16 + st) + (st % 2 ? swing : 0)) * step), v;
      if (K.indexOf(st) >= 0) kick(C, t, 0.95 * density);
      if (SN.indexOf(st) >= 0) snare(C, t, 0.7 * density);
      if (HT === 'trap') { if (st % 2 === 0 || (st % 4 === 3 && C.r() < 0.5)) hat(C, t, 0.35 + C.r() * 0.35, false); }
      else if (HT === 'house') { if (st % 4 === 2) hat(C, t, 0.55, true); else if (st % 2 === 1) hat(C, t, 0.2, false); }
      else if (HT === 'shaker') { hat(C, t, (st % 4 === 0 ? 0.4 : 0.2) + C.r() * 0.1, false); }
      else if (st % 2 === 0) hat(C, t, st % 4 === 0 ? 0.5 : 0.3, st === 14 && b % 2 === 1);
    }
  }
  function bassLine(C, s, key, ch, bars, step, vol) {
    for (var b = 0; b < bars; b++) { var c = ch[b % 4], r0 = c.root - 24 + (c.root - 24 < 28 ? 12 : 0);
      [0, 6, 10].forEach(function (st) { bass(C, Math.round((b * 16 + st) * step), step / SR * (st === 10 ? 4 : 5), st === 10 ? r0 + (key.minor ? 7 : 7) : r0, vol); }); }
  }
  function chordStabs(C, ch, bars, step, vol, inst, arp) {
    for (var b = 0; b < bars; b++) { var c = ch[b % 4];
      if (arp) { var seq = [0, 1, 2, 1, 3 % c.notes.length, 2, 1, 2]; for (var k = 0; k < 8; k++) { var m = c.notes[seq[k] % c.notes.length] + 12; var t = Math.round((b * 16 + k * 2) * step); if (inst === 'Guitar') pluck(C, t, step / SR * 3, m, vol); else if (inst === 'Synth') synth(C, t, step / SR * 1.6, m, vol * 0.8); else keys(C, t, step / SR * 3, m, vol); } }
      else [0, 6].forEach(function (st) { c.notes.forEach(function (m) { var t = Math.round((b * 16 + st) * step); if (inst === 'Strings') pad(C, t, step / SR * 12, m, vol * 0.5, 0.2); else if (inst === 'Brass') brass(C, t, step / SR * 4, m, vol * 0.5); else if (inst === 'Guitar') pluck(C, t + (m % 3) * 40, step / SR * 5, m, vol * 0.8); else keys(C, t, step / SR * 5, m, vol * 0.7); }); });
    }
  }
  function lead(C, s, key, bars, step, vol, inst) {
    var sc = scale(key), pos = 9, sets = [[0, 4, 8, 12], [0, 3, 6, 10], [0, 6, 8, 12], [0, 2, 8, 11]];
    for (var b = 0; b < bars; b++) { var set = sets[Math.floor(C.r() * 4)]; set.forEach(function (st) { pos = Math.max(3, Math.min(sc.length - 4, pos + Math.floor(C.r() * 5) - 2)); var m = sc[pos], t = Math.round((b * 16 + st) * step);
      if (inst === 'Vocals') vox(C, t, step / SR * 5, m - 12, vol * 0.8, C.r() < 0.5); else if (inst === 'Guitar') pluck(C, t, step / SR * 3, m, vol); else if (inst === 'Synth') synth(C, t, step / SR * 3, m, vol); else keys(C, t, step / SR * 3, m, vol * 0.9); }); }
  }
  function oneshot(C, s) {
    var l = s.title.toLowerCase(), key = parseKey(s.key), m = 48 + key.root + 12;
    if (s.instrument === 'Drums') { if (l.indexOf('kick') >= 0) kick(C, 0, 1); else if (l.indexOf('snare') >= 0) snare(C, 0, 1); else hat(C, 0, 1.6, true); }
    else if (s.instrument === 'Bass') bass(C, 0, 0.45, m - 24, 1.1);
    else if (s.instrument === 'Guitar') pluck(C, 0, 0.2, m, 1);
    else keys(C, 0, 0.35, m, 1);
  }

  function renderBuf(id) {
    var s = D.SBY[id], dur = s.type === 'oneshot' ? 0.6 : s.bars * 4 * 60 / s.bpm, n = Math.round(dur * SR);
    var C = { buf: new Float32Array(n), n: n, wrap: s.loop, r: rng(hash(id)) }, key = parseKey(s.key), ch = chords(s, key), bars = s.bars, step = s.bpm ? 60 / s.bpm / 4 * SR : 0, t = s.type, inst = s.instrument;
    if (t === 'oneshot') oneshot(C, s);
    else if (t === 'drums') { drumPattern(C, s, bars, step, 1); }
    else if (t === 'beat' || t === 'remix') { drumPattern(C, s, bars, step, 0.8); bassLine(C, s, key, ch, bars, step, inst === 'Bass' ? 0.9 : 0.6); chordStabs(C, ch, bars, step, 0.5, inst === 'Bass' ? 'Keys' : inst, false); }
    else if (t === 'demo' || t === 'verse') { drumPattern(C, s, bars, step, 0.6); bassLine(C, s, key, ch, bars, step, 0.55); chordStabs(C, ch, bars, step, 0.4, inst === 'Vocals' ? 'Keys' : inst === 'Drums' ? 'Keys' : inst, false); if (t === 'demo' || inst === 'Vocals') lead(C, s, key, bars, step, 0.45, inst === 'Drums' ? 'Keys' : inst); }
    else if (t === 'melody') {
      if (inst === 'Guitar' || inst === 'Synth') { chordStabs(C, ch, bars, step, 0.6, inst, true); }
      else if (inst === 'Strings' || inst === 'Brass') { chordStabs(C, ch, bars, step, 0.6, inst, false); }
      else { chordStabs(C, ch, bars, step, 0.6, 'Keys', false); lead(C, s, key, bars, step, 0.4, 'Keys'); }
    }
    else if (t === 'sample') { chordStabs(C, ch, bars, step, 0.6, inst === 'Bass' ? 'Keys' : inst, inst === 'Keys' || inst === 'Guitar'); if (inst === 'Bass') bassLine(C, s, key, ch, bars, step, 0.8); for (var q = 0; q < n / SR * 14; q++) put(C, Math.floor(C.r() * n), (C.r() - 0.5) * 0.12); }
    else if (t === 'vocal') { var cb = 0; for (var b = 0; b < bars; b++) ch[b % 4].notes.slice(0, 3).forEach(function (m, k) { vox(C, Math.round((b * 16 + k * 1.5) * step), step / SR * 13, m + 12, 0.5, k === 1); }); }
    else if (t === 'stem') { bassLine(C, s, key, ch, bars, step, 0.6); chordStabs(C, ch, bars, step, 0.5, 'Synth', true); }
    var mx = 0, i; for (i = 0; i < n; i++) { var a = Math.abs(C.buf[i]); if (a > mx) mx = a; }
    var gain = mx > 0 ? 0.9 / mx : 1; for (i = 0; i < n; i++) C.buf[i] *= gain;
    if (!s.loop) { var fade = Math.min(n >> 3, 400); for (i = 0; i < fade; i++) C.buf[n - 1 - i] *= i / fade; }
    return { data: C.buf, dur: dur, loop: s.loop };
  }
  function measure(data) {
    var out = new Array(PEAKS), per = data.length / PEAKS;
    for (var p = 0; p < PEAKS; p++) { var a = Math.floor(p * per), b = Math.floor((p + 1) * per), m = 0; for (var i = a; i < b; i++) { var v = Math.abs(data[i]); if (v > m) m = v; } out[p] = m; }
    return out;
  }
  function make(id) {
    id = real(id);
    if (!bufs[id]) { bufs[id] = renderBuf(id); peaks[id] = measure(bufs[id].data); }
    return bufs[id];
  }

  /* peaks, lazily and one at a time so lists stay fast */
  function request(id) {
    id = real(id);
    if (peaks[id] || queue.indexOf(id) >= 0) return;
    queue.unshift(id); pump();
  }
  function pump() {
    if (busy || !queue.length) return; busy = true;
    var run = function () { var id = queue.shift(); try { if (!peaks[id]) make(id); } catch (e) { peaks[id] = new Array(PEAKS).fill(0.02); }
      waiters.forEach(function (w) { w(id); }); busy = false; if (queue.length) pump(); };
    (window.requestIdleCallback ? function (f) { requestIdleCallback(f, { timeout: 120 }); } : function (f) { setTimeout(f, 8); })(run);
  }

  /* ---- playback ---- */
  function emit(kind) { subs.forEach(function (f) { try { f(cur, kind); } catch (e) { console.error(e); } }); }
  function stopSource() { if (src) { try { src.onended = null; src.stop(); } catch (e) {} try { src.disconnect(); } catch (e) {} src = null; } }
  function ensureCtx() {
    if (!ctx) { try { var AC = window.AudioContext || window.webkitAudioContext; ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); } catch (e) { ctx = null; } }
    if (ctx && ctx.state === 'suspended') { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  }
  function startAt(id, pos, once) {
    var b = make(id); ensureCtx(); stopSource();
    cur.id = id; cur.dur = b.dur; cur.once = !!once; cur.loop = b.loop && !once; cur.pos = pos % b.dur; cur.playing = true; off = cur.pos; wall0 = performance.now();
    if (ctx) { try { var ab = ctx.createBuffer(1, b.data.length, SR); ab.copyToChannel(b.data, 0); src = ctx.createBufferSource(); src.buffer = ab; src.loop = cur.loop; src.connect(master); src.start(0, cur.pos); } catch (e) { src = null; } }
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); emit('play');
  }
  function tick() {
    if (!cur.playing) return;
    var p = off + (performance.now() - wall0) / 1000;
    if (cur.loop) p = p % cur.dur; else if (p >= cur.dur) { endNow(); return; }
    cur.pos = p; tickers.forEach(function (f) { f(cur); }); raf = requestAnimationFrame(tick);
  }
  function endNow() { stopSource(); cur.playing = false; cur.pos = 0; emit('end'); }
  var api = {
    play: function (id, once) { id = real(id); if (cur.id === id) { startAt(id, cur.pos >= cur.dur - 0.05 ? 0 : cur.pos, once == null ? cur.once : once); } else startAt(id, 0, once); },
    pause: function () { if (!cur.playing) return; var p = cur.pos; stopSource(); cur.playing = false; cur.pos = p; cancelAnimationFrame(raf); emit('pause'); },
    toggle: function (id) { id = real(id); if (cur.id === id && cur.playing) api.pause(); else api.play(id); },
    seek: function (id, f) { id = real(id); var b = make(id); f = Math.max(0, Math.min(0.999, f)); startAt(id, f * b.dur, cur.id === id ? cur.once : false); },
    stop: function () { stopSource(); cancelAnimationFrame(raf); cur.playing = false; cur.id = null; cur.pos = 0; emit('stop'); },
    onstate: function (f) { subs.push(f); }, ontick: function (f) { tickers.push(f); }, onpeaks: function (f) { waiters.push(f); },
    current: function () { return cur; }, peaks: function (id) { return peaks[real(id)] || null; }, request: request, real: real, make: make,
    /* decode a user file (upload step 2); returns { peaks, dur } or null */
    decode: function (file) {
      return new Promise(function (res) {
        try { ensureCtx(); if (!ctx) return res(null); var fr = new FileReader(); fr.onload = function () { ctx.decodeAudioData(fr.result, function (ab) { res({ peaks: measure(ab.getChannelData(0)), dur: ab.duration }); }, function () { res(null); }); }; fr.onerror = function () { res(null); }; fr.readAsArrayBuffer(file); } catch (e) { res(null); }
      });
    },
    measure: measure, addSound: function () {}
  };
  window.Audio2 = api;
})();
