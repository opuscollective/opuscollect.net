// Profile exploration: what every direction shares (state from the address, the app shell, icons, badges, waveform,
// the tab list and the owner's Customize sheet). Concept pages only: nothing here is loaded by the app.
window.OP = (function () {
  // The address carries the switches. Where a host drops the query string (a sandboxed preview frame), the last
  // choice is kept for the tab instead, and a switch reloads the page.
  var KEY = 'op.profile.q', kept = '';
  try { kept = sessionStorage.getItem(KEY) || ''; } catch (e) { kept = (window.name || '').indexOf('op:') === 0 ? window.name.slice(3) : ''; }
  var q = new URLSearchParams(location.search.length > 1 ? location.search : kept);
  var state = {
    theme: q.get('t') === 'light' ? 'light' : 'dark',            // dark is Opus's default
    view: q.get('v') === 'owner' ? 'owner' : 'visitor',
    who: q.get('who') === 'limited' ? 'limited' : 'bogo',
    data: q.get('d') === 'real' ? 'real' : 'full',               // real = his profile exactly as it is today
    live: q.get('live') === '1',
    tab: q.get('tab') || 'overview',
    sheet: q.get('sheet') || '',
    bar: q.get('bar') !== '0'
  };
  var root = document.documentElement;
  root.dataset.theme = state.theme; root.dataset.view = state.view; root.dataset.who = state.who;
  var owner = state.view === 'owner';
  var P = state.who === 'limited' ? OP_DATA.limited : OP_DATA[state.data];
  if (!state.live) P.live = null;

  function href(change) {
    var n = new URLSearchParams(q.toString());
    Object.keys(change).forEach(function (k) { if (change[k] === null) n.delete(k); else n.set(k, change[k]); });
    return location.pathname + '?' + n.toString();
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  var IC = {
    home: '<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    discover: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
    world: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
    demos: '<path d="M9 18V6l10-2v12"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/>',
    sessions: '<path d="M4 10v4M8 6v12M12 3v18M16 7v10M20 10v4"/>',
    messages: '<path d="M20 12a8 8 0 0 1-11.800 7L4 20l1-4.200A8 8 0 1 1 20 12z"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', back: '<path d="M15 5l-7 7 7 7"/>',
    more: '<circle cx="5" cy="12" r="1.300" fill="currentColor"/><circle cx="12" cy="12" r="1.300" fill="currentColor"/><circle cx="19" cy="12" r="1.300" fill="currentColor"/>',
    play: '<path d="M8 5.500v13l11-6.500z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>', out: '<path d="M8 16L16 8M9 8h7v7"/>', plus: '<path d="M12 5v14M5 12h14"/>',
    chev: '<path d="M9 6l6 6-6 6"/>', share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', pin: '<path d="M12 21s7-6.200 7-11a7 7 0 1 0-14 0c0 4.800 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    cal: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3z"/>',
    photo: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
    disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.500"/>',
    people: '<circle cx="9" cy="9" r="3.200"/><path d="M3 19c.600-3.200 3-5 6-5s5.400 1.800 6 5"/><circle cx="17" cy="8" r="2.400"/><path d="M17 13c2.200 0 3.600 1.400 4 4"/>',
    msg: '<path d="M20 12a8 8 0 0 1-11.800 7L4 20l1-4.200A8 8 0 1 1 20 12z"/>',
    instagram: '<rect x="4" y="4" width="16" height="16" rx="4.500"/><circle cx="12" cy="12" r="3.600"/><circle cx="16.600" cy="7.400" r=".900" fill="currentColor" stroke="none"/>',
    spotify: '<circle cx="12" cy="12" r="9"/><path d="M7.500 10c3.200-1 6.400-.700 9.200.800M8.200 13c2.500-.700 4.900-.500 7 .700M9 15.800c1.800-.500 3.500-.300 5 .500"/>',
    soundcloud: '<path d="M3 16v-3M6 17v-6M9 17V9M12 17V7c3.500-1 6 1 6.200 4 1.700 0 2.800 1.200 2.800 3s-1.200 3-2.800 3H12"/>',
    sliders: '<path d="M5 7h9M18 7h1M5 12h2M11 12h8M5 17h10M19 17h0"/><circle cx="16" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="17" r="2"/>'
  };
  function ic(name, cls) { return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (IC[name] || '') + '</svg>'; }

  // Verified: the blue seal with the white check. Founder: gold lettering beside the OC mark. Both unchanged from the app.
  function verified() { return '<svg class="vf" viewBox="0 0 24 24" role="img" aria-label="Verified"><path fill="#2f7cf6" d="M12 1.800l2.500 1.900 3.100-.300 1.200 2.900 2.900 1.200-.300 3.100L23.300 13l-1.900 2.500.300 3.100-2.900 1.200-1.200 2.900-3.100-.300L12 24.200l-2.500-1.900-3.100.300-1.200-2.900-2.900-1.200.300-3.100L.700 13l1.900-2.400-.300-3.100 2.900-1.200 1.200-2.900 3.100.300z" transform="translate(0 -1)"/><path d="M7.600 12.200l3 3 5.800-6" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>'; }
  function founder() { return '<span class="fd"><i class="oc"></i>Founder</span>'; }
  function ex() { return '<span class="ex">Example</span>'; }

  // Deterministic peaks: stand in for a measured waveform (the app measures the real file at upload).
  function peaks(n, seed) {
    var s = seed || 7, out = [];
    function r() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < n; i++) {
      var t = i / n, env = 0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.02)), 0.6);
      var beat = 0.5 + 0.5 * Math.abs(Math.sin(t * (22 + (seed || 7) % 23) + (seed || 7)));
      var q0 = 0.3 + ((seed || 7) % 7) / 14, drop = (t > q0 && t < q0 + 0.08) ? 0.3 : 1;
      out.push(Math.max(0.04, env * beat * drop * (0.55 + 0.45 * r())));
    }
    return out;
  }
  // wave(seed, n, { played: 0..1, h: px, mode: 'bars' | 'line' }) -> an svg that stretches to its box (class "wv").
  // The played part takes currentColor, the rest is .wv__rest (styled per direction).
  function wave(seed, n, o) {
    o = o || {}; n = n || 96; var h = o.h || 40, pk = peaks(n, seed), played = o.played == null ? 0 : o.played, out = '';
    if (o.mode === 'line') {
      var d = '', dp = '';
      pk.forEach(function (p, i) { var x = (i + 0.5) * 4, y = (h / 2 - (i % 2 ? 1 : -1) * p * (h / 2 - 1)).toFixed(1); var seg = (i ? 'L' : 'M') + x + ' ' + y; d += seg; if (i / n <= played) dp += seg; });
      return '<svg class="wv wv--line" viewBox="0 0 ' + n * 4 + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><path class="wv__rest" d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/>' + (dp ? '<path class="wv__on" d="' + dp + '" fill="none" stroke="currentColor" vector-effect="non-scaling-stroke"/>' : '') + '</svg>';
    }
    pk.forEach(function (p, i) { var bh = Math.max(2, p * h); out += '<rect class="' + (i / n < played ? 'wv__on' : 'wv__rest') + '" x="' + (i * 4) + '" y="' + ((h - bh) / 2).toFixed(1) + '" width="2" height="' + bh.toFixed(1) + '" rx="1"/>'; });
    return '<svg class="wv" viewBox="0 0 ' + n * 4 + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' + out + '</svg>';
  }

  // A picture for anything: the image, else the quiet Opus mark on a neutral tile. Never initials.
  function pic(src, cls, alt) { return src ? '<img class="' + (cls || '') + '" src="' + src + '" alt="' + esc(alt || '') + '" loading="lazy">' : '<span class="' + (cls || '') + ' blank" role="img" aria-label="' + esc(alt || '') + '"><i class="oc"></i></span>'; }

  // The tab list. Visitors only get tabs that have something in them; owners get all five, empty ones marked.
  function tabs() {
    var all = [
      { id: 'overview', label: 'Overview', n: 1 },
      { id: 'music', label: 'Music', n: P.releases.length, add: 'Add a release' },
      { id: 'demos', label: 'Demos', n: P.demos.filter(function (d) { return owner || d.audience === 'Public'; }).length, add: 'Upload a demo' },
      { id: 'credits', label: 'Credits', n: P.credits.length + P.releases.filter(function (r) { return r.roles.length > 1; }).length, add: 'Add a credit' },
      { id: 'about', label: 'About', n: (P.bio || P.specialties.length > 1 || P.links.length) ? 1 : 0, add: 'Write your bio' }
    ];
    var list = all.filter(function (t) { return owner || t.n > 0; });
    if (!owner && list.length < 3) return [];      // a profile with one or two things is one page, no tab bar
    if (!list.some(function (t) { return t.id === state.tab; })) state.tab = 'overview';
    list.forEach(function (t) { t.href = href({ tab: t.id === 'overview' ? null : t.id }); t.on = t.id === state.tab; t.empty = t.n === 0; });
    return list;
  }

  var RAIL = [['home', 'Home'], ['discover', 'Discover'], ['world', 'World'], ['demos', 'Demos'], ['sessions', 'Sessions'], ['messages', 'Messages']];
  // mount(html): puts the direction's page inside the member shell (desktop rail, phone top bar and tab bar) and adds
  // the preview switcher, the "Design preview" tag and the Customize sheet. The direction styles everything inside <main class="pf">.
  function mount(html, name) {
    var me = owner ? { n: P.name, p: P.photo } : { n: 'Signed-in member', p: null };
    var rail = '<nav class="rail desk" aria-label="Opus"><a class="brand" href="#"><i class="oc"></i><span class="wordmark">OPUS COLLECTIVE</span></a>' +
      RAIL.map(function (r) { return '<a href="#">' + ic(r[0]) + '<span>' + r[1] + '</span></a>'; }).join('') +
      '<span class="sp"></span><a href="#"' + (owner ? ' aria-current="page"' : '') + '>' + pic(me.p, 'face rail__me', '') + '<span>' + esc(me.n) + '</span></a><a href="#">' + ic('menu') + '<span>More</span></a></nav>';
    var top = '<header class="top phone"><a href="#" aria-label="Back">' + ic('back') + '</a><span class="top__t"></span><span class="sp"></span><a href="#" aria-label="Share">' + ic('share') + '</a><a href="#" aria-label="More">' + ic('more') + '</a></header>';
    var bar = '<nav class="tabbar phone" aria-label="Opus">' + [['home', 'Home'], ['discover', 'Discover'], ['world', 'World'], ['demos', 'Demos'], ['sessions', 'Sessions']].map(function (r) { return '<a href="#">' + ic(r[0]) + '<span>' + r[1] + '</span></a>'; }).join('') + '</nav>';
    var sw = !state.bar ? '' : '<div class="sw" role="group" aria-label="Preview switches"><a class="sw__one" href="index.html">All three</a><b>' + esc(name) + '</b>' +
      seg('t', [['dark', 'Dark'], ['light', 'Light']], state.theme) + seg('v', [['visitor', 'Visitor'], ['owner', 'Owner']], state.view) +
      seg('who', [['bogo', 'Bogo'], ['limited', 'Limited profile']], state.who) +
      (state.who === 'bogo' ? seg('d', [['full', 'With examples'], ['real', 'As it is today']], state.data) + seg('live', [['0', 'Offline'], ['1', 'In a Session']], state.live ? '1' : '0') : '') +
      (owner ? '<a class="sw__one" href="' + href({ sheet: state.sheet ? null : 'customize' }) + '">Customize</a>' : '') + '</div>';
    document.body.insertAdjacentHTML('afterbegin', sw + rail + top + '<main class="pf" id="pf">' + html + '</main>' + bar + (owner && state.sheet === 'customize' ? customize() : '') +
      '<div class="preview">Design preview' + (P.example ? ' · example member, invented' : state.data === 'full' ? ' · items tagged Example are invented' : ' · his profile as it is') + '</div>');
    if (state.bar) root.dataset.bar = '1';
    document.body.addEventListener('click', function (e) {
      var a = e.target.closest('a'); if (!a) return; var h = a.getAttribute('href') || '';
      if (h === '#') { e.preventDefault(); return; }
      var i = h.indexOf('?'); if (i < 0 || h.slice(0, i) !== location.pathname) return;
      e.preventDefault(); var qs = h.slice(i + 1);
      try { sessionStorage.setItem(KEY, qs); } catch (err) { window.name = 'op:' + qs; }
      if (location.protocol === 'http:' && location.hostname === 'localhost') location.href = h; else location.reload();
    });
  }
  function seg(key, opts, cur) {
    return '<span class="sw__seg">' + opts.map(function (o) { var c = {}; c[key] = o[0]; return '<a href="' + href(c) + '"' + (o[0] === cur ? ' aria-current="true"' : '') + '>' + o[1] + '</a>'; }).join('') + '</span>';
  }

  // The owner's Customize sheet: the same five choices in every direction (the direction decides how they show).
  function customize() {
    var lights = [['Featured artwork', P.releases[0] && P.releases[0].cover, true], ['A photo', P.photos[1], false], ['None', null, false]];
    var order = ['Featured', 'Demos', 'Music', 'Credits', 'Highlights', 'Works with'];
    return '<div class="cz" role="dialog" aria-label="Customize profile"><div class="cz__in"><div class="cz__head"><h2>Customize</h2><a class="btn btn--sm" href="' + href({ sheet: null }) + '">Done</a></div>' +
      '<h3>Light</h3><p class="cz__note">Where the page takes its colour from. Type and controls stay black and white.</p><div class="cz__opts">' +
      lights.map(function (l) { return '<span class="cz__opt"' + (l[2] ? ' aria-current="true"' : '') + '>' + pic(l[1], 'cz__sw', '') + l[0] + '</span>'; }).join('') + '</div>' +
      '<h3>Header photograph</h3><div class="cz__photos">' + P.photos.slice(0, 5).map(function (p, i) { return '<img src="' + p + '" alt=""' + (i === 0 ? ' aria-current="true"' : '') + '>'; }).join('') + '<span class="cz__add">' + ic('plus') + '</span></div>' +
      '<h3>Featured</h3><div class="cz__row">' + pic(P.releases[0] && P.releases[0].cover, 'cz__sw', '') + '<span><b>' + esc(P.releases[0] ? P.releases[0].title : 'Nothing yet') + '</b><small>A release, Demo, video, collaboration or highlight</small></span><a class="btn btn--sm btn--ghost" href="#">Change</a></div>' +
      '<h3>Section order</h3><ol class="cz__order">' + order.map(function (o) { return '<li><span class="cz__grip"></span>' + o + '<i class="cz__tog" aria-checked="true"></i></li>'; }).join('') + '</ol>' +
      '<p class="cz__note">Layout, type, spacing and contrast are Opus’s and are the same on every profile.</p></div></div>';
  }

  return { state: state, P: P, owner: owner, href: href, esc: esc, ic: ic, verified: verified, founder: founder, ex: ex, wave: wave, pic: pic, tabs: tabs, mount: mount };
})();
