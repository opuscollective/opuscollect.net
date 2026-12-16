// Direction A, Editorial. Builds one HTML string from OP.P and mounts it.
(function () {
  var P = OP.P, owner = OP.owner, ic = OP.ic, esc = OP.esc, S = OP.state;
  var first = P.name.split(' ')[0];

  function exOf(o) { return o && o.ex ? OP.ex() : ''; }
  function plural(n, w) { return n + ' ' + w + (n === 1 ? '' : 's'); }
  function sentence(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  function relMeta(r) { return r.kind + ' · ' + r.year; }
  function playBtn(cls) { return '<span class="a-play ' + (cls || '') + '">' + ic('play') + '</span>'; }

  // ---- what the viewer may see, and which owner prompts show (at most three on Overview)
  var feat = P.releases.filter(function (r) { return r.id === P.featured; })[0] || null;
  var demos = P.demos.filter(function (d) { return owner || d.audience === 'Public'; });
  var need = [];
  if (!P.photo) need.push('photo');
  if (!P.bio) need.push('bio');
  if (!feat) need.push('feature');
  if (!P.demos.length) need.push('demos');
  if (!P.highlights.length) need.push('highlights');
  var pr = {};
  if (owner) need.slice(0, 3).forEach(function (k) { pr[k] = 1; });
  var PROMPTS = {
    photo: ['Add a photo', 'Your face is the first thing people see'],
    bio: ['Write a short bio', 'A line in your own words'],
    feature: ['Choose what to feature', 'Pin a release, Demo or video'],
    demos: ['Upload a demo', 'Unfinished music, shared on your terms'],
    highlights: ['Add a highlight', 'A video, photo or release worth a look'],
    release: ['Add a release', 'Bring in your discography'],
    credit: ['Add a credit', 'Songs you worked on for other people'],
    about: ['Write your bio', 'A line in your own words']
  };
  function prompt(k, extra) {
    var p = PROMPTS[k];
    return '<a class="a-prompt ' + (extra || '') + '" href="#">' + ic('plus') + '<b>' + p[0] + '</b><span>' + p[1] + '</span>' + ic('chev', 'a-prompt__go') + '</a>';
  }

  function sec(title, body, o) {
    o = o || {};
    return '<section class="a-sec ' + (o.cls || '') + '"' + (o.id ? ' id="' + o.id + '"' : '') + '><div class="a-sec__h"><h2>' + title + (o.count ? '<small>' + o.count + '</small>' : '') + '</h2>' + (o.more || '') + '</div>' + body + '</section>';
  }

  // ---- header
  function live() {
    if (!P.live) return '';
    var L = P.live;
    return '<div class="a-live"><i class="a-live__dot"></i><b>Creating now</b><span class="a-live__t">' + esc(L.title) + '</span><span class="a-live__m">' + esc(L.kind) + ' · ' + plural(L.people, 'creative') + '</span>' +
      '<span class="a-faces">' + L.faces.map(function (f) { return OP.pic(f, 'face', ''); }).join('') + '</span>' +
      '<a class="a-live__go" href="#">' + (owner ? 'Open session' : 'Request to join') + '</a>' + OP.ex() + '</div>';
  }
  function links() {
    if (!P.links.length) return '';
    return '<p class="a-links">' + P.links.map(function (l) { return '<a href="#">' + ic(l.k) + l.label + '</a>'; }).join('') + '</p>';
  }
  function actions() {
    var h = '<div class="a-act">';
    if (owner) {
      h += '<a class="btn a-act__main" href="#">Edit profile</a><a class="btn btn--ghost a-act__cz" href="' + OP.href({ sheet: 'customize' }) + '" aria-label="Customize">' + ic('sliders') + '<span>Customize</span></a>' +
        '<a class="btn btn--ghost btn--icon" href="#" aria-label="Share">' + ic('share') + '</a>';
    } else {
      if (P.availability) h += '<a class="btn a-act__main" href="#"><span class="a-lg">Request session</span><span class="a-sm">Request</span></a><a class="btn btn--ghost" href="#">Connect</a>';
      else h += '<a class="btn a-act__main" href="#">Connect</a>';
      h += '<a class="btn btn--ghost a-act__msg" href="#" aria-label="Message">' + ic('msg') + '<span>Message</span></a><a class="btn btn--ghost btn--icon a-act__share" href="#" aria-label="Share">' + ic('share') + '</a>';
    }
    return h + '<a class="btn btn--ghost btn--icon" href="#" aria-label="More">' + ic('more') + '</a></div>';
  }
  function plate() {
    var n = P.photos.length;
    if (!n) return owner && pr.photo ? '<div class="a-hd__r a-hd__r--p">' + prompt('photo') + '</div>' : '';
    var light = P.photos.indexOf('img/bogo-scenic.jpg') > -1 ? 'img/bogo-scenic.jpg' : P.photos[0];
    var dark = P.photos.indexOf('img/bogo-seated.jpg') > -1 ? 'img/bogo-seated.jpg' : P.photos[0];
    return '<figure class="a-hd__r a-plate"><div class="a-plate__img">' + OP.pic(light, 'a-plate__p a-plate__p--l', 'Photograph of ' + P.name) + OP.pic(dark, 'a-plate__p a-plate__p--d', 'Photograph of ' + P.name) + '</div><figcaption>Photograph · 1 of ' + n + '</figcaption></figure>';
  }
  function header() {
    var hasR = P.photos.length || (owner && pr.photo);
    var av = '<span class="a-av' + (P.founder ? ' a-av--f' : '') + (P.live ? ' a-av--live' : '') + '">' + OP.pic(P.photo, 'face a-av__i', P.name) + '</span>';
    var bio = P.bio ? '<p class="a-bio">' + esc(P.bio) + '</p>' : (owner && pr.bio ? prompt('bio', 'a-prompt--bio') : '');
    return '<header class="a-wrap a-hd' + (hasR ? '' : ' a-hd--solo') + '"><div class="a-hd__l">' + live() +
      '<div class="a-id">' + av + (P.founder ? OP.founder() : '') + '</div>' +
      '<h1 class="a-name">' + esc(P.name) + (P.verified ? OP.verified() : '') + '</h1>' +
      '<p class="a-role"><b>' + esc(P.role) + '</b> · <span>' + esc(P.city) + '</span></p>' + bio + links() + actions() + '</div>' + plate() + '</header>';
  }
  function tabsRow(list) {
    if (!list.length) return '';
    return '<nav class="a-tabs" aria-label="Profile"><div class="a-wrap a-tabs__in">' + list.map(function (t) {
      return '<a href="' + t.href + '"' + (t.on ? ' aria-current="page"' : '') + (t.empty ? ' class="is-empty"' : '') + '>' + t.label + (t.empty ? '<i>+</i>' : '') + '</a>';
    }).join('') + '</div></nav>';
  }

  // ---- overview sections
  function featured() {
    if (!feat) return owner && pr.feature ? '<div class="a-wrap a-featp">' + prompt('feature') + '</div>' : '';
    var r = feat, tr = r.tracks.slice(0, 6), rows = Math.ceil(tr.length / 2);
    var list = tr.length ? '<ol class="a-tl" style="--rows:' + rows + '">' + tr.map(function (t, i) {
      return '<li><span class="a-tl__n num">' + (i + 1) + '</span><span class="a-tl__t">' + esc(t[0]) + '</span><span class="a-tl__l num">' + t[1] + '</span></li>'; }).join('') + '</ol>' +
      (r.count > 6 ? '<a class="a-tl__all" href="' + OP.href({ tab: 'music' }) + '">All ' + r.count + ' tracks</a>' : '') : '';
    var meta = [relMeta(r)]; if (r.count) meta.push(plural(r.count, 'track')); if (r.length) meta.push(r.length);
    return '<div class="a-wrap"><section class="a-feat">' + OP.pic(r.cover, 'a-cover a-feat__c', r.title + ' cover') +
      '<div class="a-feat__b"><span class="a-feat__k">Featured</span><h2 class="a-feat__t">' + esc(r.title) + '</h2><p class="a-feat__m">' + meta.join(' · ') + '</p><p class="a-feat__a">' + esc(P.name) + '</p>' + list +
      '<div class="a-feat__go"><a class="btn" href="#">' + ic('play') + 'Listen</a><a class="btn btn--ghost" href="' + OP.href({ tab: 'credits' }) + '">View credits</a></div></div></section>' +
      '<div class="a-rule">' + OP.wave(5, 140, { mode: 'line', h: 36, played: 0 }) + '</div></div>';
  }
  function covers(list, big) {
    return list.map(function (r) { return '<a class="a-rel" href="#">' + OP.pic(r.cover, 'a-cover', r.title + ' cover') + '<b>' + esc(r.title) + '</b><span>' + relMeta(r) + '</span></a>'; }).join('');
  }
  function more() {
    var l = P.releases.filter(function (r) { return r !== feat; });
    return l.length ? sec('More music', '<div class="a-row a-rel-grid">' + covers(l) + '</div>', { count: l.length > 1 ? l.length : '' }) : '';
  }
  function demoRow(d, roomy) {
    return '<div class="a-demo' + (roomy ? ' a-demo--r' : '') + '">' + playBtn() + '<div class="a-demo__t"><b>' + esc(d.title) + '</b>' + exOf(d) + '<span>' + esc(d.looking || d.ver) + '</span></div>' +
      '<div class="a-demo__w">' + OP.wave(d.seed, 80, { h: 28 }) + '</div>' +
      (owner ? '<span class="a-demo__a">' + (d.audience === 'Only me' ? ic('lock') : '') + d.audience + '</span>' : '') + '<span class="a-demo__l num">' + d.len + '</span></div>';
  }
  function demosSec() {
    if (!demos.length) return owner && pr.demos ? '<section class="a-sec">' + prompt('demos') + '</section>' : '';
    return sec('Demos', '<div class="a-demos">' + demos.map(function (d) { return demoRow(d); }).join('') + '</div>', { count: demos.length > 1 ? demos.length : '', more: demos.length > 3 ? '<a href="' + OP.href({ tab: 'demos' }) + '">All demos</a>' : '' });
  }
  var KIC = { Video: 'video', Photo: 'photo', Release: 'disc' };
  function highlights() {
    var H = P.highlights;
    if (!H.length) return owner && pr.highlights ? '<section class="a-sec">' + prompt('highlights') + '</section>' : '';
    var cards = H.map(function (h) {
      return '<a class="a-hl" href="#"><span class="a-hl__m">' + (h.thumb ? OP.pic(h.thumb, 'a-hl__i', h.title) : '<span class="a-hl__i a-hl__blank">' + ic(KIC[h.kind] || 'video') + '</span>') + '</span>' +
        '<span class="a-hl__k">' + [h.kind, h.source, h.meta].filter(Boolean).join(' · ') + exOf(h) + '</span><b>' + esc(h.title) + '</b></a>';
    }).join('');
    return sec('Highlights', '<div class="a-hls a-hls--' + Math.min(H.length, 3) + '">' + cards + '</div>');
  }
  function worksWith() {
    if (!P.collaborators.length && !P.groups.length) return '';
    var people = P.collaborators.map(function (c) {
      return '<a class="a-ww" href="#">' + OP.pic(c.photo, 'face', c.name) + '<b>' + esc(c.name) + '</b><span>' + esc(c.role) + '</span><span>' + esc(c.city) + '</span></a>'; }).join('');
    var groups = P.groups.map(function (g) {
      return '<a class="a-grp" href="#"><span class="a-grp__m blank"><i class="oc"></i></span><span><b>' + esc(g.name) + '</b><small>' + esc(g.kind) + ' · ' + esc(g.city) + '</small></span></a>'; }).join('');
    var allEx = P.collaborators.length && P.collaborators.every(function (c) { return c.ex; });
    return sec('Works with' + (allEx ? OP.ex() : ''), (people ? '<div class="a-wws a-row">' + people + '</div>' : '') + (groups ? '<div class="a-grps">' + groups + '</div>' : ''));
  }
  function creditRow(c) {
    return '<div class="a-cr">' + OP.pic(null, 'a-cr__m', '') + '<div class="a-cr__t"><b>' + esc(c.title) + '</b>' + exOf(c) + '<span>' + esc(c.artist) + ' · ' + c.year + '</span></div><span class="a-cr__r">' + esc(c.roles.join(', ')) + '</span><span class="a-cr__s">' + c.standing + '</span></div>';
  }
  function creditsPrev(all) {
    if (!P.credits.length) return '';
    var l = all ? P.credits : P.credits.slice(0, 3);
    return sec('Credits', '<div class="a-crs">' + l.map(creditRow).join('') + '</div>', { more: !all && P.credits.length > 3 || (!all && P.releases.length) ? '<a href="' + OP.href({ tab: 'credits' }) + '">All credits</a>' : '' });
  }
  function photos() {
    var n = P.photos.length; if (!n) return '';
    var show = P.photos.slice(0, 4);
    return sec('Photographs', '<div class="a-row a-ph">' + show.map(function (p, i) {
      return '<a class="a-ph__i" href="#">' + OP.pic(p, '', 'Photograph ' + (i + 1)) + (i === 3 && n > 4 ? '<span class="a-ph__more">+' + (n - 4) + '</span>' : '') + '</a>'; }).join('') + '</div>', { count: n > 1 ? n : '' });
  }
  function side() {
    var h = '', since = P.since && P.since.v ? P.since : null;
    var fl = '<dl class="a-facts"><div><dt>Specialties</dt><dd>' + esc(sentence(P.specialties)) + '</dd></div>' +
      (since ? '<div><dt>Creating since</dt><dd>' + since.v + exOf(since) + '</dd></div>' : '') +
      '<div><dt>On Opus since</dt><dd>' + esc(P.onOpus) + '</dd></div>' +
      (P.genres.length ? '<div><dt>Genres</dt><dd>' + esc(P.genres.map(function (g) { return g.v; }).join(', ')) + exOf(P.genres[0]) + '</dd></div>' : '') + '</dl>';
    var conn = '';
    if (P.connections) {
      conn = '<p class="a-conn"><b>' + plural(P.connections, 'connection') + '</b>' + (P.connectionsEx ? OP.ex() : '') + '</p>';
      if (!owner && P.mutual.length) conn += '<p class="a-mut"><span class="a-faces">' + P.mutual.map(function (m) { return OP.pic(m.photo, 'face', m.name); }).join('') + '</span>You both know ' + esc(sentence(P.mutual.map(function (m) { return m.name; }))) + '</p>';
    }
    h += sec('About', fl + conn, { cls: 'a-sec--s' });
    var A = P.availability;
    if (A) h += sec('Availability', '<p class="a-av-s"><i class="a-sage"></i><b>' + A.status + '</b>' + OP.ex() + '</p><p class="a-av-k">' + esc(A.kinds) + '</p><p class="a-av-n">Next open: ' + A.next + '</p>' + (owner ? '' : '<a class="a-link" href="#">See times</a>'), { cls: 'a-sec--s' });
    if (P.cities.length) h += sec('Cities', '<div class="a-cities">' + P.cities.map(function (c) { return '<a href="#"><span>' + esc(c) + '</span>' + ic('arrow') + '</a>'; }).join('') + '</div>', { cls: 'a-sec--s' });
    return h;
  }
  function overview() {
    var lead = !P.releases.length;   // credits lead when there are no releases of their own
    var cr = creditsPrev(lead && !owner);
    var main = lead ? cr + (P.releases.length ? '' : '') : '';
    main += more() + demosSec() + highlights() + worksWith() + (lead ? '' : cr) + photos();
    return featured() + '<div class="a-wrap a-cols"><div class="a-main">' + main + '</div><aside class="a-side">' + side() + '</aside></div>';
  }

  // ---- other tabs
  function musicTab() {
    if (!P.releases.length) return '<div class="a-wrap a-pad">' + prompt('release') + '</div>';
    return '<div class="a-wrap a-pad">' + sec('Music', '<div class="a-music">' + covers(P.releases) + '</div>', { count: P.releases.length, cls: 'a-sec--first' }) + '</div>';
  }
  function demosTab() {
    if (!demos.length) return '<div class="a-wrap a-pad">' + prompt('demos') + '</div>';
    return '<div class="a-wrap a-pad">' + sec('Demos', '<div class="a-demos a-demos--r">' + demos.map(function (d) { return demoRow(d, true); }).join('') + '</div>', { count: demos.length, cls: 'a-sec--first' }) + '</div>';
  }
  function creditsTab() {
    var h = '';
    if (P.releases.length) h += sec('On ' + esc(first) + '’s releases', '<div class="a-crs">' + P.releases.map(function (r) {
      return '<div class="a-cr">' + OP.pic(r.cover, 'a-cr__m a-cr__m--c', r.title) + '<div class="a-cr__t"><b>' + esc(r.title) + '</b><span>' + relMeta(r) + '</span></div><span class="a-cr__r a-cr__r--w">' + esc(r.roles.join(', ')) + '</span></div>'; }).join('') + '</div>', { cls: 'a-sec--first' });
    if (P.credits.length) h += sec('On other people’s releases', '<div class="a-crs">' + P.credits.map(creditRow).join('') + '</div>', { cls: P.releases.length ? '' : 'a-sec--first' });
    if (!h) h = prompt('credit');
    else if (owner && !P.credits.length) h += '<div class="a-gap">' + prompt('credit') + '</div>';
    return '<div class="a-wrap a-pad">' + h + '</div>';
  }
  function aboutTab() {
    var since = P.since && P.since.v ? P.since : null;
    var h = P.bio ? '<blockquote class="a-quote">' + esc(P.bio) + '</blockquote>' : (owner ? prompt('about') : '');
    h += '<dl class="a-facts a-facts--w"><div><dt>Specialties</dt><dd>' + esc(P.specialties.join(', ')) + '</dd></div><div><dt>Based in</dt><dd>' + esc(P.city) + '</dd></div>' +
      (since ? '<div><dt>Creating since</dt><dd>' + since.v + exOf(since) + '</dd></div>' : '') + '<div><dt>On Opus since</dt><dd>' + esc(P.onOpus) + '</dd></div>' +
      (P.genres.length ? '<div><dt>Genres</dt><dd>' + esc(P.genres.map(function (g) { return g.v; }).join(', ')) + exOf(P.genres[0]) + '</dd></div>' : '') + '</dl>';
    var rest = '';
    if (P.links.length) rest += sec('Links', '<div class="a-lk">' + P.links.map(function (l) { return '<a href="#">' + ic(l.k) + '<b>' + l.label + '</b><span>' + esc(l.handle) + '</span>' + ic('out') + '</a>'; }).join('') + '</div>', { cls: 'a-sec--s' });
    if (P.cities.length) rest += sec('Cities', '<div class="a-cities">' + P.cities.map(function (c) { return '<a href="#"><span>' + esc(c) + '</span>' + ic('arrow') + '</a>'; }).join('') + '</div>', { cls: 'a-sec--s' });
    if (P.groups.length) rest += sec('Groups', '<div class="a-grps">' + P.groups.map(function (g) { return '<a class="a-grp" href="#"><span class="a-grp__m blank"><i class="oc"></i></span><span><b>' + esc(g.name) + '</b><small>' + esc(g.kind) + ' · ' + esc(g.city) + '</small></span></a>'; }).join('') + '</div>', { cls: 'a-sec--s' });
    return '<div class="a-wrap a-pad"><div class="a-about"><div>' + h + '</div><div class="a-about__s">' + rest + '</div></div></div>';
  }

  var tabs = OP.tabs(), body;
  if (!tabs.length || S.tab === 'overview') body = overview();
  else body = { music: musicTab, demos: demosTab, credits: creditsTab, about: aboutTab }[S.tab]();
  OP.mount(header() + tabsRow(tabs) + '<div class="a-panel">' + body + '</div>', 'A · Editorial');
})();
