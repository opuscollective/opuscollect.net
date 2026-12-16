// Direction C, Signature Opus. Builds one HTML string from OP.P and mounts it.
(function () {
  var P = OP.P, own = OP.owner, E = OP.esc, ic = OP.ic;
  var live = P.live, avail = P.availability;
  var tabs = OP.tabs();
  var tab = tabs.length ? OP.state.tab : 'overview';
  var X = function (o) { return o && o.ex ? OP.ex() : ''; };
  var time = function (r) { return new Date(r.date).getTime(); };
  var relsOld = P.releases.slice().sort(function (a, b) { return time(a) - time(b); });
  var relsNew = relsOld.slice().reverse();
  var feat = P.releases.filter(function (r) { return r.id === P.featured; })[0] || null;
  var demos = own ? P.demos : P.demos.filter(function (d) { return d.audience === 'Public'; });
  var relMeta = function (r) { return r.kind + ' · ' + r.year; };

  // Which owner prompts show (at most three, by importance).
  var need = { photo: !P.photo, bio: !P.bio, feat: !feat && (P.releases.length || P.demos.length), demos: !P.demos.length, hl: !P.highlights.length };
  var show = {}, k = 0;
  ['photo', 'bio', 'feat', 'demos', 'hl'].forEach(function (o) { if (own && need[o] && k < 3) { show[o] = 1; k++; } });

  function prompt(label, why) {
    return '<a class="c-pr" href="#">' + ic('plus') + '<span class="c-pr__t"><b>' + label + '</b><small>' + why + '</small></span>' + ic('chev') + '</a>';
  }
  function h2(t, n) { return '<h2 class="c-h">' + t + (n != null ? '<span class="c-h__n">' + n + '</span>' : '') + '</h2>'; }
  function link(t, href) { return '<a class="c-lk" href="' + (href || '#') + '">' + t + ic('arrow') + '</a>'; }

  // Local time in a person's city, from fixed offsets relative to Birmingham (Central time), on the viewer's clock.
  var OFF = { Atlanta: 1, Nashville: 0, London: 6, Birmingham: 0 };
  function clock(city) {
    var d = new Date(Date.now() + (OFF[city] || 0) * 3600000);
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago' }).format(d);
  }

  /* ---------- header ---------- */
  function header() {
    var art = P.tone && P.tone.art;
    var avatar = '<div class="c-av' + (P.founder ? ' c-av--f' : '') + '">' + OP.pic(P.photo, 'face c-av__i', P.photo ? P.name : '') +
      (live ? '<i class="c-av__arc" aria-hidden="true"></i>' : '') +
      (show.photo ? '<a class="c-av__add" href="#" aria-label="Add a photo">' + ic('plus') + '</a>' : '') + '</div>';
    var nameSize = P.name.length > 34 ? ' style="font-size:44px"' : P.name.length > 22 ? ' style="font-size:56px"' : '';
    var bio = P.bio ? '<p class="c-bio' + (P.bio.length <= 40 ? ' c-bio--s' : '') + '">' + E(P.bio) + '</p>' : (show.bio ? '<a class="c-bio-add" href="#">' + ic('plus') + 'Write a short bio</a>' : '');
    var links = P.links.length ? '<div class="c-links">' + P.links.map(function (l) { return '<a href="' + E(l.url) + '" target="_blank" rel="noopener">' + ic(l.k) + E(l.label) + '</a>'; }).join('') + '</div>' : '';
    var who = (P.founder ? '<div class="c-fd">' + OP.founder() + '</div>' : '') +
      '<h1 class="c-name"' + nameSize + '><span>' + E(P.name) + '</span>' + (P.verified ? OP.verified() : '') + '</h1>' +
      '<p class="c-role"><b>' + E(P.role) + '</b> · <a href="#">' + E(P.city) + '</a></p>' + bio + links;
    var acts;
    if (own) {
      acts = '<a class="btn" href="#">Edit profile</a><a class="btn btn--ghost" href="#">Customize</a><a class="btn btn--ghost btn--icon" href="#" aria-label="Share">' + ic('share') + '</a><a class="btn btn--ghost btn--icon" href="#" aria-label="More">' + ic('more') + '</a>';
    } else {
      acts = (avail ? '<a class="btn c-prim" href="#"><span>Request<span class="c-x"> session</span></span></a><a class="btn btn--ghost" href="#">Connect</a>' : '<a class="btn c-prim" href="#">Connect</a>') +
        '<a class="btn btn--ghost c-msg" href="#" aria-label="Message"><span class="c-lbl">Message</span>' + ic('msg', 'c-mi') + '</a>' +
        '<a class="btn btn--ghost btn--icon c-shv" href="#" aria-label="Share">' + ic('share') + '</a><a class="btn btn--ghost btn--icon" href="#" aria-label="More">' + ic('more') + '</a>';
    }
    return '<header class="c-hd' + (P.founder ? ' c-hd--f' : '') + '">' + (art ? '<div class="c-hd__art" style="--art:' + art + '"></div>' : '') +
      '<div class="c-hd__g">' + avatar + '<div class="c-who">' + who + '</div><div class="c-acts">' + acts + '</div></div></header>';
  }

  /* ---------- the Line ---------- */
  function tick(o) {
    if (o.cover !== undefined) {
      return '<a class="c-tk c-tk--rel" href="#"><span class="c-tk__m">' + OP.pic(o.cover, '', o.t) + '</span><span class="c-tk__t">' + E(o.t) + '</span><span class="c-tk__s">' + E(o.s) + '</span></a>';
    }
    return '<span class="c-tk c-tk--dot"><span class="c-tk__t">' + E(o.t) + '</span><span class="c-tk__s">' + E(o.s) + (o.ex ? OP.ex() : '') + '</span></span>';
  }
  function faces(arr) { return '<span class="c-fcs">' + arr.map(function (f) { return OP.pic(f, 'face c-fc', ''); }).join('') + '</span>'; }
  function liveText() { return E(live.title) + ' · ' + E(live.kind) + ' · ' + live.people + ' creatives'; }
  function liveBtn() { return own ? '<a class="btn btn--sm" href="#">Open session</a>' : '<a class="btn btn--sm" href="#">Request to join</a>'; }
  function nowEnd() {
    if (live) {
      return '<div class="c-now c-now--live"><span class="c-now__wave" style="color:var(--now)">' + OP.wave(9, 60, { mode: 'line', h: 34, played: 1 }) + '</span><i class="c-now__dot"></i>' +
        '<div class="c-now__l"><div class="c-now__r1"><b>Creating now</b>' + faces(live.faces) + liveBtn() + '</div><span class="c-tk__s">' + liveText() + X(live) + '</span></div></div>';
    }
    if (avail) {
      return '<div class="c-now"><i class="c-now__dot c-now__dot--ok"></i><div class="c-now__l"><b class="c-tk__t">' + E(avail.status) + '</b><span class="c-tk__s">Next open ' + E(avail.next) + X(avail) + '</span></div></div>';
    }
    return '<div class="c-now"><i class="c-now__dot c-now__dot--open"></i><div class="c-now__l"><b class="c-tk__t">Now</b></div></div>';
  }
  function lineStrip() {
    var t = [];
    if (P.since) t.push(tick({ t: 'Creating since', s: String(P.since.v), ex: P.since.ex }));
    relsOld.forEach(function (r) { t.push(tick({ cover: r.cover, t: r.title, s: relMeta(r) })); });
    t.push(tick({ t: 'Joined Opus', s: P.onOpus }));
    var bar = live ? '<div class="c-lv"><i class="c-lv__d"></i><span class="c-lv__t"><b>Creating now</b><small>' + liveText() + '</small></span>' + liveBtn() + '</div>' : '';
    return bar + '<div class="c-ln' + (live ? ' c-ln--live' : '') + '" role="list" aria-label="Creation history"><div class="c-ln__tr"><i class="c-ln__rule"></i><div class="c-ln__ticks">' + t.join('') + '</div>' + nowEnd() + '<i class="c-ln__sp"></i></div></div>';
  }

  /* ---------- tabs ---------- */
  function tabRow() {
    if (!tabs.length) return '';
    return '<nav class="c-tabs" aria-label="Profile sections">' + tabs.map(function (t) {
      return '<a class="c-tab' + (t.empty ? ' c-tab--e' : '') + '" href="' + t.href + '"' + (t.on ? ' aria-current="page"' : '') + '>' + t.label + (t.empty ? ic('plus') : '') + '</a>';
    }).join('') + '</nav>';
  }

  /* ---------- pieces ---------- */
  function demoRow(d, roomy) {
    var sub = [d.looking || d.ver];
    var aud = own ? (d.audience === 'Only me' ? ic('lock', 'c-lockic') : '') + E(d.audience) : '';
    return '<div class="c-dm' + (roomy ? ' c-dm--r' : '') + '"><button class="c-pb" aria-label="Play ' + E(d.title) + '">' + ic('play') + '</button>' +
      '<span class="c-dm__t"><b>' + E(d.title) + X(d) + '</b><small>' + E(sub[0]) + (aud ? ' · <span class="c-aud">' + aud + '</span>' : '') + '</small></span>' +
      '<span class="c-dm__w">' + OP.wave(d.seed, 64, { mode: 'line', h: 26 }) + '</span><span class="c-dm__l num">' + E(d.len) + '</span></div>';
  }
  function demosSec(roomy) {
    if (!demos.length) return (show.demos || (own && roomy)) ? '<section class="c-sec">' + h2('Demos') + prompt('Upload a demo', 'Share unfinished music with the people you choose') + '</section>' : '';
    return '<section class="c-sec">' + h2('Demos', demos.length) + '<div class="c-dms">' + demos.map(function (d) { return demoRow(d, roomy); }).join('') + '</div></section>';
  }
  function featuredSec() {
    if (!feat) return show.feat ? '<section class="c-sec">' + prompt('Choose what to feature', 'Pin a release, Demo or video to the top') + '</section>' : '';
    var r = feat, tr = r.tracks.slice(0, 5);
    var meta = relMeta(r) + (r.count ? ' · ' + r.count + (r.count === 1 ? ' track' : ' tracks') : '') + (r.length ? ' · ' + r.length : '');
    var player = r.tracks.length ? '<div class="c-pl"><button class="c-play" aria-label="Play ' + E(r.tracks[0][0]) + '">' + ic('play') + '</button><div class="c-pl__w">' +
      OP.wave(5, 110, { mode: 'line', h: 44, played: 0.28 }) + '<div class="c-pl__t num"><span>1:14</span><span>' + E(r.tracks[0][0]) + ' · ' + E(r.tracks[0][1]) + '</span></div></div></div>' : '';
    var list = tr.length ? '<ol class="c-tl">' + tr.map(function (t, i) { return '<li><span class="num">' + (i + 1) + '</span><span class="c-tl__n">' + E(t[0]) + '</span><span class="num">' + E(t[1]) + '</span></li>'; }).join('') + '</ol>' : '';
    return '<section class="c-sec c-feat" style="--tone:' + r.tone + '"><div class="c-feat__c">' + OP.pic(r.cover, 'c-cov', r.title + ' cover') + '</div><div class="c-feat__t"><div class="c-feat__h"><span class="c-feat__k">Featured</span><h2 class="c-feat__n">' + E(r.title) + '</h2><p class="c-feat__m">' + E(meta) + '</p><p class="c-feat__a">' + E(P.name) + '</p></div>' +
      '<div class="c-feat__b">' + player + list + '<div class="c-feat__ls">' + (r.count > 5 ? link('All ' + r.count + ' tracks') : '') + link('View credits') + '</div></div></div></section>';
  }
  function shelf(list, big) {
    return '<div class="c-shelf' + (big ? ' c-shelf--big' : '') + '">' + list.map(function (r) {
      return '<a class="c-cv" href="#">' + OP.pic(r.cover, 'c-cov', r.title + ' cover') + '<b>' + E(r.title) + '</b><small>' + E(relMeta(r)) + '</small></a>';
    }).join('') + '</div>';
  }
  function moreSec() {
    var o = relsNew.filter(function (r) { return r !== feat; });
    return o.length ? '<section class="c-sec">' + h2('More music') + shelf(o) + '</section>' : '';
  }
  function hlSec() {
    if (!P.highlights.length) return show.hl ? '<section class="c-sec">' + h2('Highlights') + prompt('Add a highlight', 'A video, a photo or a moment worth keeping') + '</section>' : '';
    var icn = { Video: 'video', Photo: 'photo', Release: 'disc' };
    return '<section class="c-sec">' + h2('Highlights') + '<div class="c-hls">' + P.highlights.map(function (h) {
      return '<a class="c-hl" href="' + E(h.url || '#') + '"><span class="c-hl__p">' + (h.thumb ? '<img src="' + E(h.thumb) + '" alt="" loading="lazy">' : '<span class="c-hl__plate">' + ic(icn[h.kind] || 'disc') + '</span>') +
        (h.kind === 'Video' ? '<span class="c-hl__pl">' + ic('play') + '</span>' : '') + '</span><small>' + E([h.kind, h.source, h.meta].join(' · ')) + '</small><b>' + E(h.title) + X(h) + '</b></a>';
    }).join('') + '</div></section>';
  }
  function crRow(c, full) {
    return '<div class="c-cr' + (full ? ' c-cr--full' : '') + '"><span>' + OP.pic(null, 'c-mark', '') + '</span><span class="c-cr__m"><b>' + E(c.title) + X(c) + '</b><small>' + E(c.artist) + ' · ' + c.year + '</small></span><span class="c-cr__r">' + E(c.roles.join(', ')) + '</span>' + (full ? '<span class="c-cr__s">' + E(c.standing) + '</span>' : '') + '</div>';
  }
  function ownCredits() {
    return '<div class="c-crs">' + relsNew.map(function (r) {
      return '<div class="c-cr c-cr--rel"><span>' + OP.pic(r.cover, 'c-cov c-cov--52', r.title + ' cover') + '</span><span class="c-cr__m"><b>' + E(r.title) + '</b><small>' + E(relMeta(r)) + '</small><span class="c-cr__ro">' + E(r.roles.join(', ')) + '</span></span></div>';
    }).join('') + '</div>';
  }
  function creditPrev() {
    if (!P.credits.length) return '';
    return '<section class="c-sec">' + h2('Credits') + '<div class="c-crs">' + P.credits.slice(0, 3).map(function (c) { return crRow(c, false); }).join('') + '</div><div class="c-more">' + link('All credits', tabs.length ? OP.href({ tab: 'credits' }) : '#') + '</div></section>';
  }
  function creditsFull() {
    return '<section class="c-sec">' + h2('Credits') + '<div class="c-crs">' + P.credits.map(function (c) { return crRow(c, true); }).join('') + '</div></section>';
  }

  /* ---------- side blocks ---------- */
  function facts() {
    var f = [['Based in', P.city]];
    if (P.since) f.push(['Creating since', P.since.v + X(P.since)]);
    f.push(['On Opus since', P.onOpus]);
    if (P.genres.length) f.push(['Genres', P.genres.map(function (g) { return E(g.v); }).join(', ') + X(P.genres[0])]);
    return '<dl class="c-fx">' + f.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + (r[0] === 'Creating since' || r[0] === 'Genres' ? r[1] : E(r[1])) + '</dd>'; }).join('') + '</dl>';
  }
  function aboutBlock() {
    return '<section class="c-sb c-sb--about"><h3>About</h3><p class="c-spec">' + P.specialties.map(E).join(' · ') + '</p>' + facts() + (tabs.length ? '<div class="c-more">' + link('More in About', OP.href({ tab: 'about' })) + '</div>' : '') + '</section>';
  }
  function circleBlock() {
    var has = P.collaborators.length || P.groups.length || P.connections;
    if (!has) return '';
    var ppl = P.collaborators.map(function (c) {
      return '<div class="c-pp">' + OP.pic(c.photo, 'face c-pp__f', c.name) + '<span class="c-pp__m"><b>' + E(c.name) + X(c) + '</b><small>' + E(c.role) + ' · ' + c.works + (c.works === 1 ? ' work' : ' works') + ' together</small></span><span class="c-pp__c num"><small>' + E(c.city) + '</small><span>' + clock(c.city) + '</span></span></div>';
    }).join('');
    var grp = P.groups.map(function (g) {
      return '<div class="c-pp c-pp--g">' + OP.pic(null, 'c-mark c-mark--sq', '') + '<span class="c-pp__m"><b>' + E(g.name) + X(g) + '</b><small>' + E(g.kind) + ' · ' + E(g.city) + '</small></span></div>';
    }).join('');
    var con = '';
    if (P.connections) {
      con = '<div class="c-con">' + (!own && P.mutual.length ? '<span class="c-fcs c-fcs--s">' + P.mutual.map(function (m) { return OP.pic(m.photo, 'face c-fc', m.name); }).join('') + '</span>' : '') +
        '<span><b>' + P.connections + ' connections</b>' + X({ ex: P.connectionsEx }) + (!own && P.mutual.length ? '<small>You both know ' + P.mutual.map(function (m) { return E(m.name.split(' ')[0]); }).join(' and ') + '</small>' : '') + '</span></div>';
    }
    return '<section class="c-sb c-sb--circle"><h3>Circle</h3>' + (ppl ? '<div class="c-pps">' + ppl + '</div>' : '') + (grp ? '<div class="c-pps c-pps--g">' + grp + '</div>' : '') + con + '</section>';
  }
  function availBlock() {
    if (!avail) return '';
    return '<section class="c-sb c-sb--avail"><h3>Availability</h3><p class="c-av2"><i class="c-sage"></i><b>' + E(avail.status) + X(avail) + '</b></p><p class="c-av2s">' + E(avail.kinds) + '</p><p class="c-av2s">Next open ' + E(avail.next) + '</p><div class="c-more">' + link('See times') + '</div></section>';
  }
  function citiesBlock() {
    if (!P.cities.length) return '';
    return '<section class="c-sb c-sb--cities"><h3>Cities</h3><div class="c-cts">' + P.cities.map(function (c) { return '<a class="c-ct" href="#"><span>' + E(c) + '</span>' + ic('arrow') + '</a>'; }).join('') + '</div></section>';
  }
  function linksBlock() {
    if (!P.links.length) return '';
    return '<section class="c-sec">' + h2('Links') + '<div class="c-lks">' + P.links.map(function (l) {
      return '<a class="c-lkr" href="' + E(l.url) + '" target="_blank" rel="noopener">' + ic(l.k) + '<span><b>' + E(l.label) + '</b><small>' + E(l.handle) + '</small></span>' + ic('out') + '</a>';
    }).join('') + '</div></section>';
  }

  /* ---------- tab bodies ---------- */
  function overview() {
    var m = [];
    var sideOn = P.releases.length > 0 || own || P.collaborators.length > 0 || !!avail;
    if (!P.releases.length && P.credits.length) m.push(creditsFull());
    m.push(featuredSec(), moreSec(), demosSec(false), hlSec());
    if (P.releases.length) m.push(creditPrev());
    var main = '<div class="c-main">' + m.filter(Boolean).join('') + '</div>';
    if (!sideOn) return '<div class="c-body c-body--one">' + main + '</div>';
    return '<div class="c-body">' + main + '<aside class="c-side">' + aboutBlock() + circleBlock() + availBlock() + citiesBlock() + '</aside></div>';
  }
  function music() {
    var body = P.releases.length ? shelf(relsNew, true) : prompt('Add a release', 'Import from Spotify or add one by hand');
    return '<div class="c-body c-body--one"><div class="c-main"><section class="c-sec">' + h2('Music', P.releases.length || null) + body + '</section></div></div>';
  }
  function demosTab() {
    return '<div class="c-body c-body--one"><div class="c-main">' + demosSec(true) + '</div></div>';
  }
  function creditsTab() {
    var out = '';
    if (P.releases.length) out += '<section class="c-sec">' + h2('On ' + E(P.name) + '’s releases') + ownCredits() + '</section>';
    if (P.credits.length) out += '<section class="c-sec">' + h2('On other people’s releases') + '<div class="c-crs">' + P.credits.map(function (c) { return crRow(c, true); }).join('') + '</div></section>';
    if (!out) out = '<section class="c-sec">' + h2('Credits') + prompt('Add a credit', 'Say what you did on someone’s release') + '</section>';
    return '<div class="c-body c-body--one"><div class="c-main">' + out + '</div></div>';
  }
  function aboutTab() {
    var spec = '<dl class="c-fx c-fx--l"><dt>Specialties</dt><dd>' + P.specialties.map(E).join(', ') + '</dd></dl>';
    var bio = P.bio ? '<p class="c-bio-l">' + E(P.bio) + '</p>' : (own ? prompt('Write a short bio', 'A line or two, in your own words') : '');
    var f = facts().replace('<dl class="c-fx">', '<dl class="c-fx c-fx--l">');
    var m = bio + '<section class="c-sec">' + h2('Details') + '<div class="c-fxw">' + spec.replace('</dl>', '') + f.replace('<dl class="c-fx c-fx--l">', '') + '</div></section>' + linksBlock() +
      '<div class="c-sbs">' + circleBlock() + citiesBlock() + '</div>';
    return '<div class="c-body c-body--one"><div class="c-main">' + m + '</div></div>';
  }

  var body = tab === 'music' ? music() : tab === 'demos' ? demosTab() : tab === 'credits' ? creditsTab() : tab === 'about' ? aboutTab() : overview();
  OP.mount('<div class="c-w">' + header() + lineStrip() + tabRow() + body + '</div>', 'C · Signature Opus');
})();
