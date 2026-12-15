// Opus identity exploration: helpers for the concept pages (theme, icons, waveform, globe).
(function () {
  var q = new URLSearchParams(location.search);
  document.documentElement.dataset.theme = q.get('t') === 'dark' ? 'dark' : 'light';

  var IC = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    demos: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    sessions: '<path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>',
    messages: '<path d="M20 12a8 8 0 0 1-11.8 7L4 20l1-4.2A8 8 0 1 1 20 12z"/>',
    network: '<circle cx="9" cy="9" r="3.2"/><path d="M3 19c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><circle cx="17" cy="8" r="2.4"/><path d="M17 13c2.2 0 3.6 1.4 4 4"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    more: '<circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/>',
    play: '<path d="M8 5.5v13l11-6.5z" fill="currentColor" stroke="none"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    works: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
    services: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.5h6v2M3.5 12.5h17"/>',
    studios: '<path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6"/>',
    groups: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19c.5-3 2.7-4.5 5.5-4.5s5 1.500 5.500 4.500M13 14.800c.9-.2 1.900-.3 3-.3 2.800 0 5 1.500 5.500 4.500"/>',
    cities: '<path d="M12 21s7-6.200 7-11a7 7 0 1 0-14 0c0 4.800 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'
  };
  document.querySelectorAll('[data-ic]').forEach(function (el) {
    el.outerHTML = '<svg class="ic ' + (el.className || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[el.dataset.ic] + '</svg>';
  });

  // Deterministic peaks: stands in for a measured waveform.
  function peaks(n, seed) {
    var s = seed || 7, out = [];
    function r() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < n; i++) {
      var t = i / n;
      var env = 0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.02)), 0.6);
      var beat = 0.5 + 0.5 * Math.abs(Math.sin(t * (22 + (seed || 7) % 23) + (seed || 7)));
      var q0 = 0.3 + ((seed || 7) % 7) / 14, drop = (t > q0 && t < q0 + 0.08) ? 0.3 : 1;
      out.push(Math.max(0.04, env * beat * drop * (0.55 + 0.45 * r())));
    }
    return out;
  }
  // <svg data-wave="bars|line|mirror" data-n="120" data-seed="3" data-played="0.3">
  document.querySelectorAll('svg[data-wave]').forEach(function (svg) {
    var n = +svg.dataset.n || 120, p = peaks(n, +svg.dataset.seed || 7), played = +svg.dataset.played || 0;
    var W = 1000, H = 100, kind = svg.dataset.wave, h = '';
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('preserveAspectRatio', 'none');
    if (kind === 'line') {
      var d = 'M0 50';
      for (var i = 0; i < n; i++) { var x = (i + 0.5) / n * W, a = p[i] * 46 * (i % 2 ? -1 : 1); d += ' L' + x.toFixed(1) + ' ' + (50 + a).toFixed(1); }
      d += ' L' + W + ' 50';
      h = '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke"/>';
    } else {
      var bw = W / n;
      for (var j = 0; j < n; j++) {
        var hh = Math.max(1.5, p[j] * 96), on = j / n < played;
        h += '<rect x="' + (j * bw + bw * 0.2).toFixed(1) + '" y="' + ((H - hh) / 2).toFixed(1) + '" width="' + (bw * 0.6).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="' + (bw * 0.3).toFixed(1) + '" class="' + (on ? 'on' : 'off') + '"/>';
      }
    }
    svg.innerHTML = h;
  });

  // Dotted globe, orthographic. <svg data-globe data-lat data-lng> with window.LAND and optional window.CITIES.
  document.querySelectorAll('svg[data-globe]').forEach(function (svg) {
    var lat0 = +svg.dataset.lat * Math.PI / 180, lng0 = +svg.dataset.lng * Math.PI / 180, R = 500, C = 520;
    svg.setAttribute('viewBox', '0 0 1040 1040');
    function proj(lat, lng, k) {
      var f = lat * Math.PI / 180, l = lng * Math.PI / 180 - lng0;
      var x = Math.cos(f) * Math.sin(l), y = Math.cos(lat0) * Math.sin(f) - Math.sin(lat0) * Math.cos(f) * Math.cos(l);
      var z = Math.sin(lat0) * Math.sin(f) + Math.cos(lat0) * Math.cos(f) * Math.cos(l);
      return [C + R * (k || 1) * x, C - R * (k || 1) * y, z];
    }
    var h = '<circle cx="' + C + '" cy="' + C + '" r="' + R + '" class="g-sphere"/>';
    // graticule
    for (var la = -60; la <= 60; la += 30) { var d = '', pn = false; for (var lo = -180; lo <= 180; lo += 4) { var q1 = proj(la, lo); if (q1[2] > 0) { d += (pn ? 'L' : 'M') + q1[0].toFixed(1) + ' ' + q1[1].toFixed(1); pn = true; } else pn = false; } h += '<path d="' + d + '" class="g-grat"/>'; }
    for (var lo2 = -180; lo2 < 180; lo2 += 30) { var d2 = '', pen = false; for (var la2 = -88; la2 <= 88; la2 += 4) { var q2 = proj(la2, lo2); if (q2[2] > 0) { d2 += (pen ? 'L' : 'M') + q2[0].toFixed(1) + ' ' + q2[1].toFixed(1); pen = true; } else pen = false; } h += '<path d="' + d2 + '" class="g-grat"/>'; }
    (window.LAND || []).forEach(function (p) { var q3 = proj(p[0], p[1]); if (q3[2] > 0.02) h += '<circle cx="' + q3[0].toFixed(1) + '" cy="' + q3[1].toFixed(1) + '" r="' + (1.3 + 1.5 * q3[2]).toFixed(2) + '" class="g-dot" opacity="' + (0.25 + 0.75 * q3[2]).toFixed(2) + '"/>'; });
    var cities = window.CITIES || [], home = cities[0];
    cities.slice(1).forEach(function (c) {
      var a = [home.lat * Math.PI / 180, home.lng * Math.PI / 180], b = [c.lat * Math.PI / 180, c.lng * Math.PI / 180];
      function v(p) { return [Math.cos(p[0]) * Math.cos(p[1]), Math.cos(p[0]) * Math.sin(p[1]), Math.sin(p[0])]; }
      var A = v(a), B = v(b), om = Math.acos(A[0] * B[0] + A[1] * B[1] + A[2] * B[2]), d3 = '', pen2 = false;
      for (var i = 0; i <= 60; i++) {
        var t = i / 60, s1 = Math.sin((1 - t) * om) / Math.sin(om), s2 = Math.sin(t * om) / Math.sin(om);
        var X = s1 * A[0] + s2 * B[0], Y = s1 * A[1] + s2 * B[1], Z = s1 * A[2] + s2 * B[2];
        var q4 = proj(Math.asin(Z) * 180 / Math.PI, Math.atan2(Y, X) * 180 / Math.PI, 1 + 0.22 * om / Math.PI * Math.sin(Math.PI * t) * 2);
        if (q4[2] > -0.15) { d3 += (pen2 ? 'L' : 'M') + q4[0].toFixed(1) + ' ' + q4[1].toFixed(1); pen2 = true; } else pen2 = false;
      }
      h += '<path d="' + d3 + '" class="g-arc"/>';
    });
    cities.forEach(function (c, i) {
      var q5 = proj(c.lat, c.lng); if (q5[2] < 0.05) return;
      h += '<circle cx="' + q5[0].toFixed(1) + '" cy="' + q5[1].toFixed(1) + '" r="' + (i ? 5 : 8) + '" class="g-city' + (i ? '' : ' g-home') + '"/>';
      if (!i) h += '<circle cx="' + q5[0].toFixed(1) + '" cy="' + q5[1].toFixed(1) + '" r="20" class="g-ring"/>';
      var dx = c.dx == null ? 12 : c.dx, dy = c.dy == null ? -10 : c.dy;
      h += '<text x="' + (q5[0] + dx).toFixed(1) + '" y="' + (q5[1] + dy).toFixed(1) + '" class="g-label"' + (dx < 0 ? ' text-anchor="end"' : '') + '>' + c.name + (c.n ? '<tspan class="g-n">  ' + c.n + '</tspan>' : '') + '</text>';
    });
    svg.innerHTML = h;
  });
})();
