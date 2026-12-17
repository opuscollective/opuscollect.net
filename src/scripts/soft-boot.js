/*
 * One continuous app, part 1 (src/scripts/soft-nav.ts is part 2). Inline in the head (BaseLayout), first, for signed-in members.
 *
 * Opus pages are separate documents whose scripts set themselves up once per load. When a member moves between places
 * without a reload (soft-nav.ts swaps <main>), the page they left must stop listening and the page they reach must set
 * itself up again. This file keeps the book that makes that safe:
 *
 *  - It knows which scripts belong to the page (inside <main>, or after the #shell-end mark) and which to the shell.
 *  - A listener a page script puts on something that outlives the page (window, document, the bars) is noted.
 *    Registered from the page's own script: taken away when the member leaves. Registered from shared code on the
 *    page's behalf: kept (shared code often guards itself with "already wired"), and replaced when the same line
 *    registers again on a later visit, so nothing is ever doubled.
 *  - Intervals, long timeouts and animation frames a page script started stop with the page.
 *  - Sound a page started is paused when the page is left.
 *
 * Nothing here changes what a script does on an ordinary page load.
 */
(function () {
  if (window.__soft) return;
  var doc = document;
  var S = (window.__soft = { on: false, epoch: 0, count: 0, pages: null, regs: [], timers: [], audio: [], guarded: false });
  if (doc.cookie.split('; ').indexOf('opus_in=1') < 0) return;
  if (!window.fetch || !window.DOMParser || !history.pushState || !window.EventTarget) return;
  S.on = true;

  var ET = EventTarget.prototype, add = ET.addEventListener, rem = ET.removeEventListener;
  var origin = location.origin;
  var pathOf = function (u) { return u.indexOf(origin) === 0 ? u.slice(origin.length).split('?')[0].split('#')[0] : u; };
  S.pathOf = pathOf;
  // Frames of scripts written into the page (this one too) carry the address the document was loaded from, whatever
  // the address bar says later.
  var self = pathOf(location.href);

  /** The scripts that belong to the page in this document, as the server sent it. */
  S.scan = function (d) {
    d = d || doc;
    var out = [], end = d.getElementById('shell-end'), main = d.getElementById('main'), all = d.querySelectorAll('script');
    for (var i = 0; i < all.length; i++) {
      var s = all[i];
      if ((main && main.contains(s)) || (end && end.compareDocumentPosition(s) & 4)) out.push(s);
    }
    return out;
  };

  /**
   * Who is calling: null for the shell; for a script of the page that is showing, whether the call sits in the page's
   * own file, and where; `{ stale: true }` for a script of a page the member has already left (something it was
   * waiting for came back late).
   */
  function who() {
    if (doc.readyState === 'loading') return null;
    if (!S.pages) { S.pages = S.scan().filter(function (s) { return s.src; }).map(function (s) { return pathOf(s.src); }); S.exact = S.pages.slice(); S.pages.forEach(function (p) { S.ever[p] = 1; }); }
    if (!S.pages.length && !S.count) return null;
    var st = String(new Error().stack || ''), re = /((?:https?|blob):[^\s()]+?):(\d+):(\d+)/g, m, top = null, topPath = '', page = false, stale = false;
    while ((m = re.exec(st))) {
      var full = m[1].indexOf(origin) === 0 ? m[1].slice(origin.length).split('#')[0] : m[1], p = full.split('?')[0];
      if (p === self) continue; // this script and others written into the page
      if (!top) { top = p + ':' + m[2] + ':' + m[3]; topPath = p; }
      if (S.exact.indexOf(full) > -1) { page = true; break; }
      if (S.ever[p]) stale = true; // a page script, but not this page's copy of it
    }
    return page ? { own: S.pages.indexOf(topPath) > -1, key: top } : stale ? { stale: true } : null;
  }
  S.ever = {}; S.exact = [];
  /** True when the code running now belongs to a page that has been left. */
  S.stale = function () { var w = who(); return !!(w && w.stale); };

  var lasting = function (t) {
    if (t === window || t === doc || t === doc.documentElement || t === doc.body) return true;
    if (!(t instanceof Node)) return true; // media queries, the visual viewport
    if (!t.isConnected) return false;
    var main = doc.getElementById('main');
    return !main || !main.contains(t);
  };

  ET.addEventListener = function (type, fn, opts) {
    if (fn && lasting(this)) {
      var w = who();
      if (w && w.stale) return; // a page that was left has nothing more to listen for
      if (w) {
        if (type === 'beforeunload') S.guarded = true; // a page that warns before leaving is left by a real navigation
        var key = w.key + '|' + type, self = this;
        if (!w.own) S.regs = S.regs.filter(function (r) { if (r.own || r.key !== key || r.t !== self || r.e >= S.epoch) return true; try { rem.call(r.t, r.type, r.fn, r.opts); } catch (e) {} return false; });
        S.regs.push({ t: this, type: type, fn: fn, opts: opts, own: w.own, key: key, e: S.epoch });
        // A page reached without a load never sees these two fire: answer them once, as a load would have.
        if (S.count && typeof fn === 'function' && doc.readyState === 'complete' && ((this === window && type === 'load') || (this === doc && type === 'DOMContentLoaded'))) {
          var e0 = S.epoch;
          tmo.call(window, function () { if (e0 === S.epoch) fn.call(self, new Event(type)); }, 0);
        }
      }
    }
    return add.call(this, type, fn, opts);
  };

  var ivl = window.setInterval, tmo = window.setTimeout, raf = window.requestAnimationFrame;
  window.setInterval = function () {
    var w = who();
    if (w && w.stale) return 0;
    var id = ivl.apply(window, arguments);
    if (w) {
      if (!w.own) S.timers = S.timers.filter(function (t) { if (t.own || t.key !== w.key || t.e >= S.epoch) return true; clearInterval(t.id); return false; });
      S.timers.push({ id: id, own: w.own, key: w.key, e: S.epoch });
    }
    return id;
  };
  window.setTimeout = function (fn, ms) {
    var id = tmo.apply(window, arguments);
    if (ms >= 1500) { var w = who(); if (w && w.own) S.timers.push({ id: id, own: true, key: w.key, e: S.epoch }); }
    return id;
  };
  if (raf) window.requestAnimationFrame = function (cb) {
    var w = who();
    if (!w || !w.own) return raf.call(window, cb);
    var e = S.epoch;
    return raf.call(window, function (t) { if (e === S.epoch) cb(t); });
  };

  var A = window.Audio;
  if (A) {
    window.Audio = function (src) { var a = arguments.length ? new A(src) : new A(); S.audio.push(a); return a; };
    window.Audio.prototype = A.prototype;
  }

  /** Just before that: a page that does something as it is left (pagehide) does it now. Only this visit's listeners. */
  S.leave = function () {
    var ev; try { ev = new PageTransitionEvent('pagehide', { persisted: false }); } catch (e) { ev = new Event('pagehide'); }
    S.regs.slice().forEach(function (r) { if (r.t === window && r.type === 'pagehide' && r.e === S.epoch) { try { (typeof r.fn === 'function' ? r.fn : r.fn.handleEvent).call(window, ev); } catch (e) {} } });
  };

  /** The member is leaving this page without a load: what it started stops. */
  S.reset = function () {
    S.regs = S.regs.filter(function (r) { if (!r.own) return true; try { rem.call(r.t, r.type, r.fn, r.opts); } catch (e) {} return false; });
    S.timers = S.timers.filter(function (t) { if (!t.own) return true; clearInterval(t.id); return false; });
    var stop = function (a) { try { if (!a.paused) a.pause(); } catch (e) {} };
    S.audio.forEach(stop);
    doc.querySelectorAll('main audio, main video').forEach(stop);
    S.epoch++; S.guarded = false;
  };
})();
