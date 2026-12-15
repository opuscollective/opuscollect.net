// Direction B, Atmospheric: the page is lit by the featured artwork. Concept only.
(function () {
  var P = OP.P, owner = OP.owner, esc = OP.esc, ic = OP.ic;
  var val = function (x) { return x && typeof x === 'object' && 'v' in x ? x.v : x; };
  var tag = function (x) { return x && x.ex ? OP.ex() : ''; };
  var rel = P.releases.filter(function (r) { return r.id === P.featured; })[0] || null;
  var lit = !!(rel && rel.glow);
  var tabs = OP.tabs();
  var tab = tabs.length ? OP.state.tab : 'overview';
  var first = P.name.split(' ')[0];
  var isLimited = OP.state.who === 'limited';
  var demos = P.demos.filter(function (d) { return owner || d.audience === 'Public'; });
  var tone = (P.tone && P.tone.art) || '#888888';

  function a(cls, inner, label) { return '<a class="' + cls + '" href="#"' + (label ? ' aria-label="' + esc(label) + '"' : '') + '>' + inner + '</a>'; }
  function h2(t, extra) { return '<h2 class="b-h">' + t + (extra || '') + '</h2>'; }
  function prompt(label, reason) {
    return '<a class="b-prompt" href="#"><span class="b-prompt__ic">' + ic('plus') + '</span><span class="b-prompt__t"><b>' + esc(label) + '</b><small>' + esc(reason) + '</small></span>' + ic('chev', 'b-prompt__go') + '</a>';
  }
  var PROMPTS = {
    photo: ['Add a photo', 'People connect with a face'],
    bio: ['Write a short bio', 'A few words in your own voice'],
    demos: ['Upload a demo', 'Unfinished music, heard only by who you choose'],
    highlights: ['Add a highlight', 'A video, a photo or a release worth a look'],
    music: ['Add a release', 'Search a song or paste a link'],
    credits: ['Add a credit', 'Songs you worked on']
  };

  // Which owner prompts show on Overview: the first three that apply, in order of importance.
  var want = [];
  if (owner) {
    if (!P.photo) want.push('photo');
    if (!P.bio) want.push('bio');
    if (!rel) want.push('featured');
    if (!demos.length) want.push('demos');
    if (!P.highlights.length) want.push('highlights');
    want = want.slice(0, 3);
  }
  function has(k) { return want.indexOf(k) > -1; }

  /* ---------- header ---------- */
  function avatar() {
    var img = P.photo ? '<img class="face b-av__img" src="' + P.photo + '" alt="' + esc(P.name) + '">' : OP.pic(null, 'face b-av__img', P.name);
    return '<div class="b-av' + (P.founder ? ' is-founder' : '') + (P.live ? ' is-live' : '') + '">' + img + '</div>';
  }
  function liveRow() {
    var l = P.live; if (!l) return '';
    return '<div class="b-live"><span class="b-live__dot"></span><b>Creating now</b><span class="b-live__t">' + esc(l.title) + '</span>' + tag(l) +
      '<span class="b-live__m">' + esc(l.kind) + ' · ' + l.people + ' creatives</span>' +
      '<span class="faces b-live__f">' + l.faces.map(function (f) { return OP.pic(f, 'face', ''); }).join('') + '</span>' +
      a('btn btn--sm b-live__go', owner ? 'Open session' : 'Request to join') + '</div>';
  }
  function links() {
    if (!P.links.length) return '';
    return '<div class="b-links">' + P.links.map(function (l) { return '<a class="b-pill" href="#">' + ic(l.k) + esc(l.label) + '</a>'; }).join('') + '</div>';
  }
  function actions() {
    if (owner) {
      return '<div class="b-acts">' + a('btn b-primary', 'Edit profile') +
        '<a class="btn b-ghost b-cz" href="' + OP.href({ sheet: 'customize' }) + '" aria-label="Customize">' + ic('sliders') + '<span>Customize</span></a>' +
        a('btn btn--icon b-ghost', ic('share'), 'Share') + a('btn btn--icon b-ghost', ic('more'), 'More') + '</div>';
    }
    var av = !!P.availability;
    return '<div class="b-acts">' +
      a('btn b-primary', av ? 'Request<span class="b-lg">&nbsp;session</span>' : 'Connect') +
      (av ? a('btn b-ghost', 'Connect') : '') +
      '<a class="btn b-ghost b-msg" href="#" aria-label="Message">' + ic('msg') + '<span>Message</span></a>' +
      a('btn btn--icon b-ghost b-sharebtn', ic('share'), 'Share') + a('btn btn--icon b-ghost', ic('more'), 'More') + '</div>';
  }
  function header() {
    return '<header class="b-hd">' + avatar() +
      '<div class="b-nm">' + (P.founder ? OP.founder() : '') + '<h1 class="b-name"><span>' + esc(P.name) + '</span>' + (P.verified ? OP.verified() : '') + '</h1></div>' +
      '<div class="b-meta"><p class="b-role"><span>' + esc(P.role) + '</span> · <span class="b-city">' + esc(P.city) + '</span></p>' + liveRow() +
      (P.bio ? '<p class="b-bio">' + esc(P.bio) + '</p>' : '') + links() + '</div>' + actions() + '</header>';
  }

  /* ---------- tabs ---------- */
  function tabRow() {
    if (!tabs.length) return '';
    return '<div class="b-tabsbar" id="b-tabsbar"><div class="b-in"><nav class="b-tabs" aria-label="Profile sections">' + tabs.map(function (t) {
      return '<a href="' + t.href + '"' + (t.on ? ' aria-current="page"' : '') + (t.empty ? ' class="is-empty"' : '') + '>' + t.label + (t.empty ? ic('plus', 'b-tabs__plus') : '') + '</a>';
    }).join('') + '</nav></div></div>';
  }

  /* ---------- featured ---------- */
  function featured() {
    if (!rel) {
      if (!has('featured')) return '';
      return '<section class="b-feat b-feat--empty"><div class="b-feat__in"><div class="b-feat__pic"><span class="blank b-feat__cover">' + '<i class="oc"></i></span></div>' +
        '<div class="b-feat__head"><p class="b-feat__lab">Featured</p><h2 class="b-feat__title">Choose what to feature</h2><p class="b-feat__meta">A release, a Demo, a video or a collaboration</p></div>' +
        '<div class="b-player"><span class="b-flat"></span></div>' +
        '<div class="b-feat__acts">' + a('btn btn--sm b-feat__btn', 'Choose') + '</div></div></section>';
    }
    var trk = rel.tracks || [];
    var meta = [rel.kind, rel.year, rel.count ? rel.count + (rel.count === 1 ? ' track' : ' tracks') : null, rel.length || null, P.name].filter(Boolean).join(' · ');
    var t0 = trk[0];
    return '<section class="b-feat"><div class="b-feat__lit" style="background-image:url(' + rel.glow + ')"></div><div class="b-feat__in">' +
      '<div class="b-feat__pic">' + OP.pic(rel.cover, 'b-feat__cover', rel.title) + '</div>' +
      '<div class="b-feat__head"><p class="b-feat__lab">Featured</p><h2 class="b-feat__title">' + esc(rel.title) + '</h2><p class="b-feat__meta">' + esc(meta) + '</p></div>' +
      (t0 ? '<div class="b-player"><button class="b-playbtn" aria-label="Play ' + esc(t0[0]) + '">' + ic('play') + '</button><div class="b-player__w">' +
        '<div class="desk b-wv">' + OP.wave(5, 120, { h: 56, played: 0.3 }) + '</div><div class="phone b-wv">' + OP.wave(5, 64, { h: 44, played: 0.3 }) + '</div>' +
        '<div class="b-player__t num"><span>1:14</span><span>' + esc(t0[0]) + ' · ' + t0[1] + '</span></div></div></div>' : '') +
      (trk.length ? '<div class="b-trk"><ol>' + trk.slice(0, 4).map(function (t, i) { return '<li><span class="num">' + (i + 1) + '</span><span class="b-trk__n">' + esc(t[0]) + '</span><span class="num">' + t[1] + '</span></li>'; }).join('') + '</ol>' +
        (trk.length > 4 ? '<a class="b-trk__all" href="#">All ' + trk.length + ' tracks</a>' : '') + '</div>' : '') +
      '<div class="b-feat__acts">' + a('btn btn--sm b-ghost b-feat__btn', 'View credits') + (rel.on && rel.on[0] ? a('btn btn--sm b-ghost b-feat__btn', 'On ' + esc(rel.on[0]) + ic('out')) : '') + '</div>' +
      '</div></section>';
  }

  /* ---------- shelves ---------- */
  function cover(r, cls) { return OP.pic(r.cover, cls, r.title); }
  function shelf() {
    var list = P.releases.filter(function (r) { return !rel || r.id !== rel.id; });
    if (!list.length) return '';
    return '<section class="b-sec">' + h2(rel ? 'More from ' + esc(first) : 'Music') + '<div class="b-shelf">' + list.map(function (r) {
      return '<a class="b-rel" href="#"><span class="b-rel__pic" ' + (r.cover ? 'style="--g:' + r.tone + '"' : '') + '>' + cover(r, 'b-cov') + '</span><b>' + esc(r.title) + '</b><small>' + r.kind + ' · ' + r.year + '</small></a>';
    }).join('') + '</div></section>';
  }
  function demoRows(list, roomy) {
    return '<div class="b-demos' + (roomy ? ' is-roomy' : '') + '">' + list.map(function (d, i) {
      var sub = [d.looking, owner ? (d.audience === 'Only me' ? '@lock Only me' : d.audience) : null].filter(Boolean).join(' · ').replace('@lock', '').trim();
      var lock = owner && d.audience === 'Only me' ? ic('lock', 'b-lock') : '';
      return '<div class="b-demo"><button class="b-dplay' + (i === 0 ? ' is-on' : '') + '" aria-label="Play ' + esc(d.title) + '">' + ic('play') + '</button>' +
        '<div class="b-demo__t"><b>' + esc(d.title) + tag(d) + '</b><small>' + lock + esc(sub) + '</small></div>' +
        '<div class="b-demo__w">' + OP.wave(d.seed, 72, { h: 30, played: i === 0 ? 0.45 : 0 }) + '</div><span class="b-demo__l num">' + d.len + '</span></div>';
    }).join('') + '</div>';
  }
  function demoSec() {
    if (demos.length) return '<section class="b-sec">' + h2('Demos') + demoRows(demos) + '</section>';
    if (has('demos')) return '<section class="b-sec">' + h2('Demos') + prompt.apply(null, PROMPTS.demos) + '</section>';
    return '';
  }
  function hlCard(h) {
    var pic = h.thumb ? '<img class="b-hl__img" src="' + h.thumb + '" alt="" loading="lazy">' :
      '<span class="b-hl__plate">' + ic(h.kind === 'Photo' ? 'photo' : h.kind === 'Release' ? 'disc' : 'video') + (h.kind === 'Video' ? '<span class="b-hl__play">' + ic('play') + '</span>' : '') + '</span>';
    return '<a class="b-hl" href="#"><span class="b-hl__pic">' + pic + '<span class="b-hl__chip">' + h.kind + '</span></span><b>' + esc(h.title) + tag(h) + '</b><small>' + esc(h.source) + ' · ' + esc(h.meta) + '</small></a>';
  }
  function hlSec() {
    if (P.highlights.length) return '<section class="b-sec">' + h2('Highlights') + '<div class="b-hls">' + P.highlights.map(hlCard).join('') + '</div></section>';
    if (has('highlights')) return '<section class="b-sec">' + h2('Highlights') + prompt.apply(null, PROMPTS.highlights) + '</section>';
    return '';
  }
  function circle(c) {
    return '<a class="b-ppl" href="#">' + OP.pic(c.photo, 'face b-ppl__f', c.name) + '<b>' + esc(c.name) + '</b><small>' + esc(c.role) + ' · ' + esc(c.city) + '</small></a>';
  }
  function groupRow(g) {
    return '<a class="b-grp" href="#"><span class="blank b-grp__t"><i class="oc"></i></span><span><b>' + esc(g.name) + '</b><small>' + esc(g.kind) + ' · ' + esc(g.city) + '</small></span></a>';
  }
  function withSec() {
    if (!P.collaborators.length && !P.groups.length) return '';
    var ex = (P.collaborators[0] && P.collaborators[0].ex) || (P.groups[0] && P.groups[0].ex);
    return '<section class="b-sec">' + h2('Works with', ex ? OP.ex() : '') +
      (P.collaborators.length ? '<div class="b-people">' + P.collaborators.map(circle).join('') + '</div>' : '') +
      (P.groups.length ? '<div class="b-grps">' + P.groups.map(groupRow).join('') + '</div>' : '') + '</section>';
  }

  /* ---------- credits ---------- */
  function ownCredits() {
    return P.releases.filter(function (r) { return r.roles.length; }).map(function (r) {
      return '<a class="b-crd" href="#">' + cover(r, 'b-crd__c') + '<span class="b-crd__t"><b>' + esc(r.title) + '</b><small>' + r.kind + ' · ' + r.year + '</small></span><span class="b-crd__r">' + esc(r.roles.join(', ')) + '</span></a>';
    }).join('');
  }
  function otherCredits(n) {
    return P.credits.slice(0, n || 99).map(function (c) {
      return '<a class="b-crd" href="#">' + OP.pic(null, 'b-crd__c', c.title) + '<span class="b-crd__t"><b>' + esc(c.title) + tag(c) + '</b><small>' + esc(c.artist) + ' · ' + c.year + '</small></span><span class="b-crd__r">' + esc(c.roles.join(', ')) + '</span><span class="b-crd__s">' + c.standing + '</span></a>';
    }).join('');
  }
  var leadCredits = !rel && !P.releases.length && P.credits.length;
  function creditLead() {
    return '<section class="b-sec">' + h2('Credits') + '<div class="b-crds">' + otherCredits() + '</div></section>';
  }

  /* ---------- foot ---------- */
  function foot() {
    var rows = [];
    if (P.specialties.length > 1) rows.push(['Specialties', P.specialties.join(' · ')]);
    if (P.since) rows.push(['Creating since', val(P.since) + tag(P.since)]);
    rows.push(['On Opus since', P.onOpus]);
    if (P.genres.length) rows.push(['Genres', P.genres.map(val).join(', ') + tag(P.genres[0])]);
    if (P.connections) rows.push(['Connections', P.connections + ' connections' + (P.connectionsEx ? OP.ex() : '')]);
    if (rows.length < 3 && !P.availability && (leadCredits || !P.credits.length)) return '';
    var know = !owner && P.mutual.length ? '<p class="b-know"><span class="faces">' + P.mutual.map(function (m) { return OP.pic(m.photo, 'face', ''); }).join('') + '</span>You both know ' + P.mutual.map(function (m) { return esc(m.name); }).join(' and ') + '</p>' : '';
    var left = '<div><h2 class="b-h">About</h2><dl class="b-facts">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl>' + know + '</div>';
    var av = P.availability, right = '';
    if (av) right += '<div class="b-avail"><h2 class="b-h">Availability' + tag(av) + '</h2><p class="b-avail__s"><i></i>' + esc(av.status) + '</p><p class="b-avail__k">' + esc(av.kinds) + '</p><p class="b-avail__k">Next open: ' + esc(av.next) + '</p><a class="b-link" href="#">See times' + ic('arrow') + '</a></div>';
    if (P.credits.length && !leadCredits) right += '<div class="b-fcred"><h2 class="b-h">Credits</h2><div class="b-crds">' + otherCredits(3) + '</div></div>';
    return '<section class="b-sec b-foot' + (right ? '' : ' is-one') + '">' + left + (right ? '<div class="b-foot__r">' + right + '</div>' : '') + '</section>';
  }

  function overview() {
    var o = '';
    if (owner && (has('photo') || has('bio'))) o += '<div class="b-prompts">' + (has('photo') ? prompt.apply(null, PROMPTS.photo) : '') + (has('bio') ? prompt.apply(null, PROMPTS.bio) : '') + '</div>';
    o += featured();
    if (leadCredits) o += creditLead();
    o += shelf() + demoSec() + hlSec() + withSec() + foot();
    return o;
  }

  /* ---------- other tabs ---------- */
  function musicTab() {
    if (!P.releases.length) return '<section class="b-sec">' + prompt.apply(null, PROMPTS.music) + '</section>';
    return '<section class="b-sec">' + h2('Music') + '<div class="b-grid">' + P.releases.map(function (r) {
      return '<a class="b-rel b-rel--lg" href="#"><span class="b-rel__pic" ' + (r.cover ? 'style="--g:' + r.tone + '"' : '') + '>' + cover(r, 'b-cov') + '</span><b>' + esc(r.title) + '</b><small>' + r.kind + ' · ' + r.year + '</small></a>';
    }).join('') + '</div></section>';
  }
  function demosTab() {
    if (!demos.length) return '<section class="b-sec">' + prompt.apply(null, PROMPTS.demos) + '</section>';
    return '<section class="b-sec">' + h2('Demos') + demoRows(demos, true) + '</section>';
  }
  function creditsTab() {
    var o = ownCredits(), c = otherCredits();
    if (!o && !c) return '<section class="b-sec">' + prompt.apply(null, PROMPTS.credits) + '</section>';
    return (o ? '<section class="b-sec">' + h2('On ' + esc(first) + '’s releases') + '<div class="b-crds">' + o + '</div></section>' : '') +
      (c ? '<section class="b-sec">' + h2('On other people’s releases', P.credits[0].ex ? OP.ex() : '') + '<div class="b-crds">' + c + '</div></section>' : '');
  }
  function aboutTab() {
    var o = '';
    o += P.bio ? '<section class="b-sec"><p class="b-bio b-bio--lg">' + esc(P.bio) + '</p></section>' : (owner ? '<section class="b-sec">' + prompt.apply(null, PROMPTS.bio) + '</section>' : '');
    var rows = [['Specialties', P.specialties.join(' · ')], ['Based in', esc(P.city)]];
    if (P.since) rows.push(['Creating since', val(P.since) + tag(P.since)]);
    rows.push(['On Opus since', P.onOpus]);
    if (P.genres.length) rows.push(['Genres', P.genres.map(val).join(', ') + tag(P.genres[0])]);
    o += '<section class="b-sec">' + h2('Facts') + '<dl class="b-facts b-facts--lg">' + rows.map(function (r) { return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>'; }).join('') + '</dl></section>';
    if (P.links.length) o += '<section class="b-sec">' + h2('Links') + '<div class="b-lrows">' + P.links.map(function (l) { return '<a class="b-lrow" href="#">' + ic(l.k) + '<b>' + esc(l.label) + '</b><span>' + esc(l.handle) + '</span>' + ic('out', 'b-lrow__o') + '</a>'; }).join('') + '</div></section>';
    if (P.cities.length) o += '<section class="b-sec">' + h2('Cities') + '<div class="b-cities">' + P.cities.map(function (c) { return '<span>' + ic('pin') + esc(c) + '</span>'; }).join('') + '</div></section>';
    if (P.groups.length) o += '<section class="b-sec">' + h2('Groups', P.groups[0].ex ? OP.ex() : '') + '<div class="b-grps">' + P.groups.map(groupRow).join('') + '</div></section>';
    return o;
  }

  var body = { overview: overview, music: musicTab, demos: demosTab, credits: creditsTab, about: aboutTab }[tab]();
  // A limited visitor with nothing but credits still gets the header and credits as the lead.
  if (!tabs.length && !owner && isLimited && !body) body = '';

  var style = '--b-tone:' + tone + ';';
  var html = (lit ? '<div class="b-light" aria-hidden="true"><div class="b-light__img" style="background-image:url(' + rel.glow + ')"></div></div>' : '') +
    '<div class="b-in b-top">' + header() + '</div>' + '<div id="b-sent"></div>' + tabRow() +
    '<div class="b-in b-body' + (tabs.length ? '' : ' b-body--solo') + '">' + body + '</div>';
  OP.mount('<div class="b-root' + (lit ? ' is-lit' : '') + '" style="' + style + '">' + html + '</div>', 'B · Atmospheric');

  // Sticky tab row: transparent at rest over the light, solid once it is stuck.
  var bar = document.getElementById('b-tabsbar');
  if (bar) {
    var tick = function () { bar.classList.toggle('is-stuck', bar.getBoundingClientRect().top <= parseFloat(getComputedStyle(bar).top) + 0.5 && window.scrollY > 40); };
    window.addEventListener('scroll', function () { requestAnimationFrame(tick); }, { passive: true });
    window.addEventListener('resize', tick); tick();
  }
})();
