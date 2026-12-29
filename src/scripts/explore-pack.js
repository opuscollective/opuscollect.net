/* Places the pieces of Explore's surface (src/lib/explore-surface.ts). Written into the page after the first pieces, so
   they stand where they belong before anything is painted, and used again by src/scripts/explore-surface.ts for more of
   them and for a new width. Plain script, no imports. Heights are read, never guessed: a picture knows its shape.
   Every measure ends on one line: columns that stop short or run over give or take a little height from their pictures
   and waveforms (never more than a fifth), so there are no holes in the page. */
(function () {
  function columns(w) { return w < 620 ? 2 : w < 900 ? 3 : w < 1240 ? 4 : 5; }
  function measure(m) {
    var W = m.clientWidth, n = Math.min(columns(W), Math.max(2, m.children.length)), phone = W < 620, gx = phone ? 10 : 22, gy = phone ? 24 : 38, cw = (W - gx * (n - 1)) / n, all = [].slice.call(m.children), i, c;
    if (!W) return;
    all.forEach(function (el) { var x = el.querySelector('[data-flex]'); if (x) x.style.height = ''; });
    // One wide piece at most: over the columns on a desk, under them on a phone, where a wide picture first would be all there is.
    var wide = all.filter(function (el) { return el.hasAttribute('data-wide') && (phone || Number(el.dataset.wide) >= cw * 2); })[0], rest = all.filter(function (el) { return el !== wide; });
    var tops = [], cols = []; for (c = 0; c < n; c++) { tops.push(0); cols.push([]); }
    all.forEach(function (el) { el.style.width = (el === wide ? (phone ? W : cw * 2 + gx) : cw) + 'px'; });
    var size = new Map(); all.forEach(function (el) { size.set(el, el.offsetHeight); });
    var at = 0; if (wide && !phone) { at = Number(m.dataset.turn || 0) % 2 ? n - 2 : 0; tops[at] = tops[at + 1] = size.get(wide) + gy; }
    rest.forEach(function (el) { var b = 0; for (c = 1; c < n; c++) if (tops[c] < tops[b] - 8) b = c; cols[b].push(el); tops[b] += size.get(el) + gy; });
    // The line everything ends on: the one that asks the least of the pictures.
    var room = cols.map(function (l, k) { var g = 0; l.forEach(function (el) { var x = el.querySelector('[data-flex]'); if (x) g += x.offsetHeight; }); return { h: tops[k], lo: tops[k] - g * 0.17, hi: tops[k] + g * 0.22, g: g }; });
    var lo = Math.max.apply(null, room.map(function (r) { return r.lo; })), hi = Math.min.apply(null, room.map(function (r) { return r.hi; })), mid = room.reduce(function (s, r) { return s + r.h; }, 0) / n, end = lo <= hi ? Math.min(hi, Math.max(lo, mid)) : lo;
    cols.forEach(function (l, k) {
      var r = room[k], d = Math.max(r.lo, Math.min(r.hi, end)) - r.h, y = wide && !phone && (k === at || k === at + 1) ? size.get(wide) + gy : 0;
      l.forEach(function (el) { var x = el.querySelector('[data-flex]'), h = size.get(el); if (x && r.g) { var was = x.offsetHeight, add = d * was / r.g; x.style.height = was + add + 'px'; h += add; } el.style.transform = 'translate(' + k * (cw + gx) + 'px,' + y + 'px)'; y += h + gy; });
    });
    if (wide) wide.style.transform = phone ? 'translate(0,' + end + 'px)' : 'translate(' + at * (cw + gx) + 'px,0)';
    m.style.height = (phone && wide ? end + size.get(wide) : end - gy) + 'px'; m.setAttribute('data-set', '');
  }
  window.__xpack = function (root) { [].forEach.call((root || document).querySelectorAll('[data-measure]'), measure); };
  window.__xpack();
})();
