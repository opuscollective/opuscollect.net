/* Places Explore's third round before anything is painted, and again at a new width. Plain script, no imports.
   The lattice (g): two shapes only, upright 4:5 and wide 8:5, in blocks that always close, so there is never a hole.
   The rows (i): pictures at one height from edge to edge, whole; a row is never taller than its smallest file can carry. */
(function () {
  function lattice(ul) {
    var W = ul.clientWidth, phone = W < 640, n = phone ? 3 : W < 1000 ? 4 : W < 1400 ? 5 : W < 1800 ? 6 : 7, gap = phone ? 2 : 3, cw = (W - gap * (n - 1)) / n, row = 1, b = 0, turn = 0, out = [];
    if (!W) return;
    var all = [].slice.call(ul.children); all.forEach(function (el, i) { if (!el.dataset.i) el.dataset.i = String(i); }); all.sort(function (a, z) { return a.dataset.i - z.dataset.i; });
    var last = all.filter(function (el) { return el.hasAttribute('data-last'); })[0], q = all.filter(function (el) { return el !== last && !el.hidden; });
    function put(el, c, r, cs, rs) { el.style.gridColumn = c + ' / span ' + cs; el.style.gridRow = r + ' / span ' + rs; el.dataset.shape = cs === 2 && rs === 1 ? 'wide' : cs > 1 ? 'big' : 'one'; out.push(el); }
    function pull(l, ok, far) { for (var i = 0; i < Math.min(l.length, far); i++) if (ok(l[i])) return l.splice(i, 1)[0]; return null; }
    var big = function (e) { return e.hasAttribute('data-big'); }, wide = function (e) { return e.hasAttribute('data-wide'); }, one = function (e) { return !e.hasAttribute('data-long'); };
    function small(l) { return pull(l, one, 99) || l.shift(); }
    /* One large tile and what stands beside it. Beside it, on a wide screen, one wide tile now and then. */
    function block(l, lead, side) {
      var at = side ? n - 1 : 1, from = side ? 1 : 3, m = n - 2; put(lead, at, row, 2, 2);
      for (var r = 0; r < 2; r++) for (var c = 0; c < m; c++) { if (m > 1 && c === (turn % 2 ? m - 2 : 0) && r === turn % 2) { var w = pull(l, wide, 8); if (w && l.length >= 1) { put(w, from + c, row + r, 2, 1); c++; continue; } if (w) l.unshift(w); } put(small(l), from + c, row + r, 1, 1); }
      row += 2; turn++;
    }
    function run(l, end) {
      var need = 1 + (n - 2) * 2;
      while (l.length >= n) {
        var k = b++ % 4;
        if (k % 2 === 0 && l.length >= need) { var lead = pull(l, big, 12); if (lead) { block(l, lead, k === 2); continue; } }
        if (k === 1 || k === 3) { var w = l.length >= n - 1 ? pull(l, wide, 9) : null; if (w) { var s = k === 3 ? n - 1 : 1; for (var c = 1; c <= n; c++) { if (c === s) { put(w, c, row, 2, 1); c++; } else put(small(l), c, row, 1, 1); } row++; continue; } }
        for (var i = 1; i <= n; i++) put(small(l), i, row, 1, 1); row++;
      }
      if (!end || !l.length) return l;
      /* What is left stands on one line; the last tile, or the last of them, takes the rest of it. */
      var c2 = 1; while (l.length) { put(l.shift(), c2, row, 1, 1); c2++; } if (last) { last.style.gridColumn = c2 + ' / -1'; last.style.gridRow = row + ' / span 1'; last.dataset.shape = n + 1 - c2 > 1 ? 'wide' : 'one'; out.push(last); last.dataset.set = ''; } return [];
    }
    if (last) delete last.dataset.set;
    var seg = [], i = 0;
    for (; i < q.length; i++) {
      if (!q[i].dataset.edit) { seg.push(q[i]); continue; }
      seg = run(seg, false); var title = q[i], set = []; while (q[i + 1] && q[i + 1].dataset.set === title.dataset.edit) set.push(q[++i]);
      var room = (n - 2) * 2; if (set.length < room) { set = set.concat(seg.splice(0, room - set.length)); while (set.length < room && q[i + 1] && !q[i + 1].dataset.edit) set.push(q[++i]); }
      if (set.length < room) { title.hidden = true; seg = seg.concat(set); continue; }
      title.hidden = false; block(set, title, turn % 2 === 1); seg = set.concat(seg); // what the edit had left over comes next
    }
    run(seg, true);
    if (last && last.dataset.set === undefined) { last.style.gridColumn = '1 / -1'; last.style.gridRow = String(row); last.dataset.shape = 'line'; out.push(last); }
    ul.style.gridTemplateColumns = 'repeat(' + n + ', minmax(0, 1fr))'; ul.style.gridAutoRows = last && last.dataset.shape === 'line' ? '' : cw * 1.25 + 'px'; ul.style.setProperty('--ch', cw * 1.25 + 'px'); ul.style.gridTemplateRows = 'repeat(' + (row - 1) + ', ' + cw * 1.25 + 'px)'; ul.dataset.n = n;
    // The keyboard and a screen reader meet them in the order they stand.
    out.sort(function (a, z) { return parseInt(a.style.gridRow) - parseInt(z.style.gridRow) || parseInt(a.style.gridColumn) - parseInt(z.style.gridColumn); });
    var moved = out.some(function (el, i) { return ul.children[i] !== el; }); if (moved) out.forEach(function (el) { ul.appendChild(el); });
  }
  function rows(box) {
    var W = box.clientWidth, phone = W < 640, gap = phone ? 2 : 4, large = box.dataset.jrow === 'l', want = phone ? (large ? 300 : 168) : (large ? Math.min(520, W * 0.36) : Math.min(300, W * 0.2)), l = [].slice.call(box.children), i = 0, lines = [];
    if (!W) return;
    // On a phone three tall pictures don't share a line; on a desk they do.
    while (i < l.length) { var g = [], sum = 0, low = 1e9; while (i < l.length) { var r = +l[i].dataset.r; g.push(l[i]); sum += r; low = Math.min(low, +l[i].dataset.h); i++; if ((W - gap * (g.length - 1)) / sum <= Math.min(want * 1.12, low)) break; } lines.push(g); }
    var end = lines[lines.length - 1]; if (lines.length > 1 && W / end.reduce(function (s, e) { return s + +e.dataset.r; }, 0) > Math.min(want * 1.5, Math.min.apply(null, end.map(function (e) { return +e.dataset.h; })))) { lines.pop(); lines[lines.length - 1] = lines[lines.length - 1].concat(end); }
    lines.forEach(function (g) {
      var sum = g.reduce(function (s, e) { return s + +e.dataset.r; }, 0), full = (W - gap * (g.length - 1)) / sum, most = Math.min.apply(null, g.map(function (e) { return +e.dataset.h; })), h = Math.min(full, most), cut = g.length === 1 ? Math.min(h, want * (phone ? 1.6 : 1.4)) : h;
      // Files too small to reach the other edge stop where they are sharp, and what they are called stands beside them.
      g.forEach(function (e) { e.style.flex = '0 0 auto'; e.style.width = (h * +e.dataset.r - .01) + 'px'; e.style.setProperty('--h', cut + 'px'); e.toggleAttribute('data-short', h < full * .98 && e === g[g.length - 1]); });
    });
    box.style.gap = (phone ? 14 : 18) + 'px ' + gap + 'px'; box.dataset.set = '';
  }
  window.__xpack3 = function (root) { root = root || document; [].forEach.call(root.querySelectorAll('[data-lattice]'), lattice); [].forEach.call(root.querySelectorAll('[data-jrow]'), rows); };
  window.__xpack3();
})();
