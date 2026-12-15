// Opus Home and Discover: interactive design preview. Illustrative content only; nothing here talks to the app.
(function () {
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var IMG = window.IMG_BASE || '../img/';
  var store = { get: function (k, d) { try { return localStorage.getItem('opus.pv.' + k) || d; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem('opus.pv.' + k, v); } catch (e) {} } };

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
    pause: '<path d="M8 5.5v13M16 5.500v13" stroke-width="3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    works: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
    services: '<rect x="3.5" y="7.5" width="17" height="12" rx="2"/><path d="M9 7.5V5.5h6v2M3.5 12.5h17"/>',
    studios: '<path d="M4 20V9l8-5 8 5v11M9 20v-6h6v6"/>',
    groups: '<circle cx="8" cy="9" r="3"/><circle cx="16" cy="9" r="3"/><path d="M2.5 19c.5-3 2.700-4.500 5.500-4.500s5 1.500 5.500 4.500M13 14.800c.9-.2 1.900-.3 3-.3 2.800 0 5 1.500 5.500 4.500"/>',
    cities: '<path d="M12 21s7-6.200 7-11a7 7 0 1 0-14 0c0 4.800 7 11 7 11z"/><circle cx="12" cy="10" r="2.500"/>',
    chev: '<path d="M9 6l6 6-6 6"/>', down: '<path d="M6 9l6 6 6-6"/>', up: '<path d="M6 15l6-6 6 6"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M5 19l1.500-1.500M17.500 6.500L19 5"/>',
    user: '<circle cx="12" cy="8.500" r="3.800"/><path d="M4.500 20c1-3.800 4-5.500 7.500-5.500s6.500 1.700 7.500 5.500"/>'
  };
  function ic(n, cls) { return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + IC[n] + '</svg>'; }

  function peaks(n, seed) {
    var s = seed || 7, out = [];
    function r() { s = (s * 16807) % 2147483647; return s / 2147483647; }
    for (var i = 0; i < n; i++) {
      var t = i / n, env = 0.25 + 0.75 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.02)), 0.6);
      var beat = 0.5 + 0.5 * Math.abs(Math.sin(t * (22 + seed % 23) + seed)), q0 = 0.3 + (seed % 7) / 14, drop = (t > q0 && t < q0 + 0.08) ? 0.3 : 1;
      out.push(Math.max(0.05, env * beat * drop * (0.55 + 0.45 * r())));
    }
    return out;
  }
  function wave(n, seed, played) {
    var p = peaks(n, seed), W = 1000, bw = W / n, h = '';
    for (var j = 0; j < n; j++) {
      var hh = Math.max(2, p[j] * 96);
      h += '<rect x="' + (j * bw + bw * 0.2).toFixed(1) + '" y="' + ((100 - hh) / 2).toFixed(1) + '" width="' + (bw * 0.6).toFixed(1) + '" height="' + hh.toFixed(1) + '" rx="' + (bw * 0.3).toFixed(1) + '" class="' + (j / n < played ? 'on' : 'off') + '"/>';
    }
    return '<svg class="wv" viewBox="0 0 1000 100" preserveAspectRatio="none" data-n="' + n + '">' + h + '</svg>';
  }

  // ------------------------------------------------------------------ preview data (invented; labelled on screen)
  var P = {
    noa: { n: 'Noa Calder', r: 'Vocalist', c: 'Atlanta', i: 'vocalist' }, dre: { n: 'Dre Halston', r: 'Producer', c: 'London', i: 'producer' },
    imani: { n: 'Imani Cole', r: 'Songwriter', c: 'Lagos', i: 'recording-artist' }, kai: { n: 'Kai Mercer', r: 'DJ', c: 'Atlanta', i: 'dj' },
    sam: { n: 'Sam Okoye', r: 'Mixing Engineer', c: 'Atlanta', i: 'mixing-engineer' }, lena: { n: 'Lena Brooks', r: 'Songwriter', c: 'Birmingham', i: 'songwriter' },
    bogo: { n: 'Bogo', r: 'Recording Artist', c: 'Birmingham', i: 'bogo-profile' }
  };
  function face(k, cls) { return '<img class="face ' + (cls || '') + '" src="' + IMG + P[k].i + '.jpg" alt="">'; }
  function faces(ks) { return '<span class="faces">' + ks.map(function (k) { return face(k); }).join('') + '</span>'; }
  function btn(label, f, attr) { return '<button class="btn' + (f ? ' f' : '') + '" ' + (attr || '') + '>' + label + '</button>'; }

  var IT = {
    scenic: { type: 'demo', shape: 'sq', img: 'scenic-cover', t: 'Scenic II', k: 'Demo', seed: 11, len: '2:41', sub: 'Version 3 · Only you', note: ['imani', 'Imani Cole sent a contribution', 'Listen'] },
    untitled: { type: 'demo', shape: 'sq', img: 'songwriter', t: 'Untitled 12.09', k: 'Demo', seed: 29, len: '1:12', sub: 'Version 1 · Connections' },
    dre: { type: 'profile', shape: 'round', img: 'producer', t: 'Dre Halston', k: 'Profile', who: 'dre' },
    thu: { type: 'session', shape: 'sq', img: 'scenic-room', t: 'Thursday session', k: 'Session' },
    live: { type: 'live', shape: 'sq', img: 'scenic-room', t: 'Late Night Recording', k: 'Live now' },
    studio: { type: 'studio', shape: 'sq', img: 'studio-control-room', t: 'Control Room A', k: 'Studio' },
    bham: { type: 'city', shape: 'sq', img: 'skyline-1920', t: 'Birmingham', k: 'World' },
    upload: { type: 'upload', shape: 'sq', img: null, t: 'Upload demo', k: 'Start', icon: 'plus' },
    you: { type: 'you', shape: 'round', img: null, t: 'Your profile', k: 'Start', icon: 'user' },
    fw: { type: 'event', shape: 'sq', img: 'event-feedback-wednesday', t: 'Feedback Wednesday', k: 'From Opus', contain: true }
  };
  var ACCT = {
    populated: { strip: ['scenic', 'dre', 'thu', 'studio', 'untitled', 'bham'], head: 'Jump back in', requests: 3, sessions: ['kai', 'thu'], foryou: true, network: true, hello: 'Good evening, Bogo' },
    session: { strip: ['live', 'scenic', 'dre', 'studio', 'untitled', 'bham'], head: 'Jump back in', requests: 3, sessions: ['thu'], foryou: true, network: true, hello: 'Good evening, Bogo', inSession: true },
    nomusic: { strip: ['upload', 'dre', 'thu', 'studio', 'bham'], head: 'Jump back in', requests: 2, sessions: ['kai', 'thu'], foryou: true, network: true, hello: 'Good evening, Bogo' },
    'new': { strip: ['you', 'upload', 'bham', 'fw'], head: 'Start here', requests: 0, sessions: [], foryou: 'city', network: false, hello: 'Welcome to Opus, Bogo' }
  };

  var st = { acct: store.get('acct', 'populated'), theme: store.get('theme', 'dark'), sel: 0, tab: 'requests', scope: 'All', q: '', playing: false, played: 0.34, minimized: false };
  if (!ACCT[st.acct]) st.acct = 'populated';

  // ------------------------------------------------------------------ Jump back in: what each kind of place offers
  function panel(id) {
    var it = IT[id], h = '';
    function head(sub) { return '<div class="jp-h"><div class="jp-t">' + it.t + '</div><div class="d">' + sub + '</div></div>'; }
    if (it.type === 'demo') {
      h = head('Demo · ' + it.sub) + '<div class="jp-player"><button class="disc" data-play aria-label="Play or pause">' + ic(st.playing ? 'pause' : 'play') + '</button><div class="jp-wv" data-seed="' + it.seed + '">' + wave(96, it.seed, st.played) + '</div><span class="tm num">' + it.len + '</span></div>' +
        '<div class="acts">' + btn('Open', true) + btn('New version') + btn('Start a session') + '</div>' +
        (it.note ? '<div class="jp-note">' + face(it.note[0]) + '<span>' + it.note[1] + '</span>' + btn(it.note[2]) + '</div>' : '');
    } else if (it.type === 'profile') {
      h = head('Producer · London · 3:42 AM there') + '<div class="jp-line">' + faces(['noa', 'sam']) + '<span>You both know Noa Calder and Sam Okoye</span></div>' +
        '<div class="acts">' + btn('Message', true) + btn('Request session') + btn('View profile') + '</div><div class="jp-note"><span>Asked you for a session, Thursday 7:00 PM</span>' + btn('Answer') + '</div>';
    } else if (it.type === 'session') {
      h = head('Thursday 17 December · 7:00 PM · Remote') + '<div class="jp-line">' + faces(['bogo', 'dre']) + '<span>You and Dre Halston · Working on Scenic II</span></div>' +
        '<div class="acts">' + btn('Open session', true) + btn('Invite') + btn('Message Dre') + '</div>';
    } else if (it.type === 'live') {
      h = '<div class="jp-h"><span class="live">Live · 24m</span><div class="jp-t">' + it.t + '</div><div class="d">You are hosting · 3 of 6 in · Unlocked · Public</div></div>' +
        '<div class="jp-people">' + ['bogo', 'dre', 'lena'].map(function (k) { return '<span class="pp">' + face(k) + P[k].n + '</span>'; }).join('') + '</div>' +
        '<div class="acts">' + btn('Return to session', true) + btn('Invite') + btn('Lock') + btn('Leave') + '</div>';
    } else if (it.type === 'studio') {
      h = head('Studio · Birmingham, Alabama · Open until 11:00 PM') + '<div class="jp-line"><span>You opened this studio on Sunday</span></div>' +
        '<div class="acts">' + btn('Request booking', true) + btn('Open a session here') + btn('View studio') + '</div>';
    } else if (it.type === 'city') {
      h = head('Your city · 9:42 PM') + '<div class="jp-line">' + faces(['lena', 'kai', 'sam']) + '<span>People and studios near you</span></div>' +
        '<div class="acts">' + btn('Open in World', true) + btn('People') + btn('Studios') + '</div>';
    } else if (it.type === 'upload') {
      h = head('Share an unfinished song. Only you can hear it until you choose otherwise.') + '<div class="jp-flat"></div><div class="acts">' + btn('Upload demo', true) + btn('Add a link') + '</div>';
    } else if (it.type === 'you') {
      h = head('Add a photo and what you do, so the right people find you.') + '<div class="acts">' + btn('Finish profile', true) + btn('See my page') + '</div>';
    } else if (it.type === 'event') {
      h = head('From Opus · Tomorrow, 8:00 PM · Bring one unfinished song') + '<div class="acts">' + btn('See details', true) + btn('Remind me') + '</div>';
    }
    return h;
  }

  function tile(id, i) {
    var it = IT[id], on = i === st.sel;
    var pic = it.img ? '<img src="' + IMG + it.img + '.jpg" alt=""' + (it.contain ? ' class="contain"' : '') + '>' : '<span class="ph">' + ic(it.icon) + '</span>';
    return '<button class="jt ' + it.shape + (on ? ' on' : '') + (it.type === 'live' ? ' is-live' : '') + '" role="option" aria-selected="' + on + '" data-i="' + i + '" tabindex="' + (on ? 0 : -1) + '"><span class="pic">' + pic + '</span><span class="t">' + it.t + '</span><span class="d">' + it.k + '</span></button>';
  }

  function reqRows(n) {
    var rows = [
      ['noa', 'Noa Calder', 'Vocalist, Atlanta · wants to connect', 'Accept', true],
      ['dre', 'Dre Halston', 'Asked for a session, Thursday 7:00 PM', 'Answer'],
      ['imani', 'Imani Cole', 'Sent a contribution to Scenic II', 'Listen']
    ].slice(0, n);
    return rows.map(function (r) { return '<div class="row">' + face(r[0]) + '<div><div class="t">' + r[1] + '</div><div class="d">' + r[2] + '</div></div>' + btn(r[3], r[4]) + '</div>'; }).join('');
  }
  function sesRows(list) {
    return list.map(function (k) {
      if (k === 'kai') return '<div class="row">' + face('kai', 'ring') + '<div><div class="t">Late Night Recording</div><div class="d">Kai Mercer · 3 of 6 in</div><span class="live">Live · 24m</span></div>' + btn('Ask to join') + '</div>';
      return '<div class="row"><div class="date">THU<b>17</b></div><div><div class="t">Session with Dre Halston</div><div class="d">7:00 PM · Remote</div></div>' + btn('Open') + '</div>';
    }).join('');
  }
  function person(k, why) { return '<a class="person">' + face(k) + '<div class="t">' + P[k].n + '</div><div class="d">' + P[k].r + '</div><div class="why">' + why + '</div></a>'; }
  function plate(img, k, t, d, cls) { return '<a class="plate ' + (cls || '') + '"><img src="' + IMG + img + '.jpg" alt=""><div class="c"><div class="k">' + k + '</div><div class="pt">' + t + '</div><div class="pd">' + d + '</div></div></a>'; }

  function lineHtml(a) {
    var ticks = a.network ? '<div class="night"></div><div class="tick x" style="left:10%"><b>Los Angeles</b><span>7:42 PM</span></div><div class="tick you" style="left:27%"><b>Birmingham</b><span>9:42 PM</span></div><div class="tick x" style="left:40%"><b>Atlanta</b><span>10:42 PM</span></div><div class="tick" style="left:72%"><b>London</b><span>3:42 AM</span></div><div class="tick x" style="left:88%"><b>Lagos</b><span>4:42 AM</span></div>'
      : '<div class="night"></div><div class="tick you" style="left:27%"><b>Birmingham</b><span>9:42 PM</span></div>';
    return '<section class="wl"><div class="cap"><span>' + (a.network ? 'Your network, by the clock' : 'Your network will appear here, by the clock') + '</span><a>World</a></div><div class="track">' + ticks + '</div></section>';
  }

  function home() {
    var a = ACCT[st.acct], h = '';
    if (st.sel >= a.strip.length) st.sel = 0;
    h += '<div class="amb"><i></i><i></i></div>';
    h += '<div class="bar"><div class="find" data-go="discover">' + ic('search') + 'Search Opus</div><span class="sp"></span><span class="dot">' + ic('bell') + '</span></div>';
    h += '<div class="hello"><h1 class="h1">' + a.hello + '</h1></div>';
    h += '<div class="sec"><h2>' + a.head + '</h2></div>';
    h += '<div class="strip" role="listbox" aria-label="' + a.head + '" aria-orientation="horizontal">' + a.strip.map(tile).join('') + '</div>';
    h += '<div class="jp" aria-live="polite"><div class="jp-in">' + panel(a.strip[st.sel]) + '</div></div>';
    // Requests and Sessions: two columns where there is room, one switch on phones
    var hasR = a.requests > 0, hasS = a.sessions.length > 0;
    if (hasR || hasS) {
      h += '<div class="agenda" data-tab="' + (hasR ? st.tab : 'sessions') + '">';
      if (hasR && hasS) h += '<div class="seg" role="tablist"><button role="tab" data-tab="requests">Requests <span>' + a.requests + '</span></button><button role="tab" data-tab="sessions">Sessions <span>' + a.sessions.length + '</span></button></div>';
      if (hasR) h += '<section class="ag ag-r"><div class="sec"><h2>Requests</h2><a>' + a.requests + '</a></div><div class="rows">' + reqRows(a.requests) + '</div></section>';
      if (hasS) h += '<section class="ag ag-s"><div class="sec"><h2>Sessions</h2><a>All</a></div><div class="rows">' + sesRows(a.sessions) + '</div></section>';
      h += '</div>';
    }
    if (a.foryou) {
      h += '<div class="sec"><h2>For you</h2><a data-go="discover">Discover</a></div><div class="shelf snap">' +
        (a.foryou === 'city' ? person('lena', 'In Birmingham') + person('kai', 'Recording Artist like you') + person('sam', 'New on Opus')
          : person('sam', 'Works with Dre Halston') + person('lena', 'In Birmingham') + person('kai', 'Shares your genres') + person('imani', 'Sent you a contribution')) + '</div>';
    }
    h += '<div class="sec"><h2>From Opus</h2></div><div class="plates snap">' + plate('event-feedback-wednesday', 'Tomorrow, 8:00 PM', 'Feedback Wednesday', 'Bring one unfinished song.', 'ev') + plate('event-king-of-the-hill', 'Saturday', 'King of the Hill', 'One beat. Everyone writes to it.', 'ev') + '</div>';
    var mine = [['user', 'Profile', ''], ['works', 'Works', a.acctWorks || (st.acct === 'new' || st.acct === 'nomusic' ? 'Add' : '12')], ['network', 'Network', a.network ? '48' : 'Find people'], ['services', 'Services', st.acct === 'new' ? '' : '2'], ['studios', 'Studios', ''], ['groups', 'Groups', st.acct === 'new' ? '' : '1'], ['cities', 'Cities', st.acct === 'new' ? '1' : '3']];
    h += '<div class="sec"><h2>My Opus</h2></div><div class="mine snap">' + mine.map(function (m) { return '<a class="mi">' + ic(m[0]) + '<b>' + m[1] + '</b><span>' + m[2] + '</span></a>'; }).join('') + '</div>';
    h += lineHtml(a);
    return h;
  }

  function setAmbient(first) {
    var a = ACCT[st.acct], it = IT[a.strip[st.sel]], layers = $$('.amb i');
    if (!layers.length) return;
    var src = it.img ? 'url(' + IMG + 'glow-' + it.img + '.jpg)' : 'none';
    var cur = layers[0].classList.contains('on') ? 0 : 1, next = first ? 0 : 1 - cur;
    layers[next].style.backgroundImage = src; layers[next].classList.add('on'); if (!first) layers[cur].classList.remove('on');
    $('.amb').classList.toggle('none', !it.img);
  }
  function select(i, focus) {
    var a = ACCT[st.acct]; if (i < 0 || i >= a.strip.length || i === st.sel) return;
    st.sel = i; st.playing = false;
    $$('.jt').forEach(function (b, j) { var on = j === i; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on) { if (focus) b.focus({ preventScroll: true }); b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' }); } });
    var jp = $('.jp-in'); jp.classList.add('out');
    setTimeout(function () { jp.innerHTML = panel(a.strip[i]); jp.classList.remove('out'); }, 140);
    setAmbient(false);
  }

  // ------------------------------------------------------------------ Discover
  var SCOPES = ['All', 'Creatives', 'Demos', 'Sessions', 'Services', 'Studios', 'Groups'];
  var CTX = { All: [], Creatives: ['Specialty', 'City', 'In a Session now', 'Verified'], Demos: ['Open to collaborate', 'Wants feedback', 'Genre'], Sessions: ['Live now', 'This week', 'Remote', 'In person'], Services: ['Mixing', 'Mastering', 'Production', 'Writing'], Studios: ['Open now', 'Near Birmingham', 'Has a booth'], Groups: ['Bands', 'Collectives', 'Labels'] };
  var INDEX = [
    ['Creatives', 'Dre Halston', 'Producer · London', 'producer', 1], ['Creatives', 'Noa Calder', 'Vocalist · Atlanta', 'vocalist', 1], ['Creatives', 'Lena Brooks', 'Songwriter · Birmingham', 'songwriter', 1], ['Creatives', 'Sam Okoye', 'Mixing Engineer · Atlanta', 'mixing-engineer', 1], ['Creatives', 'Kai Mercer', 'DJ · Atlanta', 'dj', 1], ['Creatives', 'Imani Cole', 'Songwriter · Lagos', 'recording-artist', 1],
    ['Demos', 'Porch Light', 'Lena Brooks · Needs a vocalist', 'songwriter', 0], ['Demos', 'Glass', 'Sam Okoye · Needs a writer', 'mixing-engineer', 0], ['Demos', 'After Hours', 'Kai Mercer · Wants feedback', 'dj', 0], ['Demos', 'Lagos, 4 AM', 'Imani Cole · Needs a producer', 'recording-artist', 0],
    ['Sessions', 'Late Night Recording', 'Kai Mercer · Live · 3 of 6 in', 'dj', 0], ['Sessions', 'Writing room', 'Lena Brooks · Friday 8:00 PM', 'songwriter', 0],
    ['Services', 'Mixing, per song', 'Sam Okoye · Paid', 'mixing-engineer', 0], ['Studios', 'Control Room A', 'Birmingham, Alabama', 'studio-control-room', 0], ['Studios', 'The Scenic Room', 'Birmingham, Alabama', 'scenic-room', 0]
  ];
  var thin = function () { return st.acct === 'new'; };

  function results() {
    var q = st.q.trim().toLowerCase(), groups = {}, h = '';
    INDEX.forEach(function (r) { if ((st.scope === 'All' || st.scope === r[0]) && (!q || (r[1] + ' ' + r[2]).toLowerCase().indexOf(q) >= 0)) (groups[r[0]] = groups[r[0]] || []).push(r); });
    Object.keys(groups).forEach(function (g) {
      h += '<div class="sec"><h2>' + g + '</h2><a>' + groups[g].length + '</a></div><div class="rows">' + groups[g].map(function (r) { return '<div class="row"><img class="' + (r[4] ? 'face' : 'sq') + '" src="' + IMG + r[3] + '.jpg" alt=""><div><div class="t">' + r[1] + '</div><div class="d">' + r[2] + '</div></div>' + ic('chev', 'go') + '</div>'; }).join('') + '</div>';
    });
    return h || '<div class="end">Nothing on Opus for “' + st.q.replace(/[<&]/g, '') + '” yet.</div>';
  }
  function track(n, t, who, want, len, seed, k) {
    return '<div class="trk"><span class="no num">' + n + '</span><button class="disc sm" aria-label="Play">' + ic('play') + '</button><div class="tt"><div class="t">' + t + '</div><div class="d">' + who + '</div></div>' + wave(54, seed, 0) + '<span class="want">' + want + '</span><span class="tm num">' + len + '</span></div>';
  }
  function editorial() {
    var h = '', sc = st.scope, all = sc === 'All', t = thin();
    if (all || sc === 'Studios') h += '<a class="lead"><img src="' + IMG + 'studio-control-room.jpg" alt=""><div class="c"><div class="k">Collection · Picked by Opus</div><div class="lt">Rooms in<br>Birmingham</div><div class="pd">' + (t ? 'Two rooms to start. More as studios join.' : 'Four rooms where the city records.') + '</div><span class="btn f">Explore</span></div></a>';
    if (all || sc === 'Creatives') {
      h += '<div class="sec"><h2>New on Opus</h2>' + (t ? '' : '<a>See all</a>') + '</div><div class="newon">' +
        '<a class="feat"><img src="' + IMG + 'vocalist.jpg" alt=""><div class="c"><div class="k">Joined this week</div><div class="ft">Noa Calder</div><div class="pd">Vocalist · Atlanta</div></div></a><div class="rows">' +
        (t ? ['lena'] : ['lena', 'sam', 'kai', 'imani']).map(function (k) { return '<div class="row">' + face(k) + '<div><div class="t">' + P[k].n + '</div><div class="d">' + P[k].r + ' · ' + P[k].c + '</div></div>' + btn('Connect') + '</div>'; }).join('') + '</div></div>';
    }
    if ((all || sc === 'Demos') && !t) h += '<div class="sec"><h2>Open to collaborate</h2><a>See all</a></div><div class="trks">' + track('01', 'Porch Light', 'Lena Brooks', 'Needs a vocalist', '2:58', 5) + track('02', 'Glass', 'Sam Okoye', 'Needs a writer', '3:20', 17) + track('03', 'After Hours', 'Kai Mercer', 'Wants feedback', '4:02', 23) + track('04', 'Lagos, 4 AM', 'Imani Cole', 'Needs a producer', '1:47', 31) + '</div>';
    if (all || sc === 'Demos' || sc === 'Services') {
      h += '<div class="sec"><h2>Looking for someone</h2></div><div class="asks">' +
        '<a class="ask">' + face('imani') + '<div><div class="q">A producer for “Lagos, 4 AM”</div><div class="d">Imani Cole · Afro-fusion · Listen first</div></div>' + ic('chev', 'go') + '</a>' +
        (t ? '' : '<a class="ask">' + face('kai') + '<div><div class="q">A mix for a four-track EP <span class="tag">Paid</span></div><div class="d">Kai Mercer · Services</div></div>' + ic('chev', 'go') + '</a>') + '</div>';
    }
    if (all) h += '<div class="sec"><h2>This week from Opus</h2></div><div class="posters">' + '<a class="poster"><span class="art"><img src="' + IMG + 'event-feedback-wednesday.jpg" alt=""></span><div class="t">Feedback Wednesday</div><div class="d">Tomorrow, 8:00 PM · Bring one unfinished song</div></a>' +
      '<a class="poster"><span class="art"><img src="' + IMG + 'event-king-of-the-hill.jpg" alt=""></span><div class="t">King of the Hill</div><div class="d">Saturday · One beat, everyone writes to it</div></a></div>';
    if ((all || sc === 'Sessions') && !t) h += '<div class="sec"><h2>Rooms you can join</h2><a>Sessions</a></div><div class="rooms">' +
      '<a class="room"><span class="live">Live · 24m</span><div class="rt">Late Night Recording</div><div class="d">Kai Mercer · 3 of 6 in</div><div class="rf">' + faces(['kai', 'sam', 'lena']) + btn('Ask to join') + '</div></a>' +
      '<a class="room"><span class="when">Friday · 8:00 PM</span><div class="rt">Writing room</div><div class="d">Lena Brooks · 2 of 4 in</div><div class="rf">' + faces(['lena', 'noa']) + btn('Ask to join') + '</div></a></div>';
    if (sc === 'Groups') h += '<div class="end">No public groups yet.</div>';
    return h + '<div class="end">' + (t ? 'Opus is in early access. That’s everything public right now.' : 'That’s everything public right now.') + '</div>';
  }
  function discover() {
    var h = '<div class="bar"><span class="sp"></span><span class="dot">' + ic('bell') + '</span></div><div class="hello"><h1 class="h1">Discover</h1></div>';
    h += '<label class="bigfind">' + ic('search') + '<input id="q" type="search" autocomplete="off" placeholder="Search people, music, sessions, studios" value="' + st.q.replace(/"/g, '&quot;') + '"></label>';
    h += '<div class="chips scope" role="tablist">' + SCOPES.map(function (s) { return '<button class="chip" role="tab" aria-pressed="' + (s === st.scope) + '" data-scope="' + s + '">' + s + '</button>'; }).join('') + '</div>';
    h += '<div class="chips ctx">' + CTX[st.scope].map(function (c) { return '<button class="chip line">' + c + '</button>'; }).join('') + '</div>';
    h += '<div id="dv-body">' + (st.q.trim() ? results() : editorial()) + '</div>';
    return h;
  }

  // ------------------------------------------------------------------ shell
  function route() { return location.hash === '#discover' ? 'discover' : 'home'; }
  function sessionUi() {
    var on = !!ACCT[st.acct].inSession, rail = $('#rail-ses'), barEl = $('#sesbar');
    var inner = '<span class="live">In Session</span><b>Late Night Recording</b><span class="d">3 participants · 24m</span>';
    rail.hidden = !on; barEl.hidden = !on;
    if (!on) return;
    rail.innerHTML = '<div class="rs-top">' + inner + '</div><div class="rs-faces">' + faces(['bogo', 'dre', 'lena']) + '</div><div class="rs-foot">' + btn('Return', true) + btn('Leave') + '</div>';
    barEl.className = 'sesbar' + (st.minimized ? ' min' : '');
    barEl.innerHTML = st.minimized ? '<button class="sb-min" data-min aria-label="Show session"><span class="live">In Session</span>' + ic('up') + '</button>'
      : '<span class="sb-dot"></span><div class="sb-t"><b>Late Night Recording</b><span class="d">In Session · 3 participants</span></div>' + btn('Return', true) + '<button class="sb-x" data-min aria-label="Minimize">' + ic('down') + '</button>';
  }
  function render() {
    var r = route();
    document.documentElement.dataset.theme = st.theme;
    document.body.dataset.route = r; document.body.dataset.acct = st.acct;
    $('#view').innerHTML = r === 'discover' ? discover() : home();
    $('.top .ttl').textContent = r === 'discover' ? 'Discover' : 'Home';
    $$('[data-nav]').forEach(function (a) { if (a.dataset.nav === r) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    $('#acct').value = st.acct;
    sessionUi();
    if (r === 'home') setAmbient(true);
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-i],[data-play],[data-tab],[data-scope],[data-go],[data-min],[data-nav],#theme'); if (!t) return;
    if (t.id === 'theme') { st.theme = st.theme === 'dark' ? 'light' : 'dark'; store.set('theme', st.theme); document.documentElement.dataset.theme = st.theme; return; }
    if (t.dataset.i != null) return select(+t.dataset.i);
    if (t.hasAttribute('data-play')) { st.playing = !st.playing; t.innerHTML = ic(st.playing ? 'pause' : 'play'); return; }
    if (t.dataset.tab) { st.tab = t.dataset.tab; $('.agenda').dataset.tab = st.tab; return; }
    if (t.dataset.scope) { st.scope = t.dataset.scope; render(); return; }
    if (t.dataset.go) { location.hash = '#' + t.dataset.go; return; }
    if (t.hasAttribute('data-min')) { st.minimized = !st.minimized; sessionUi(); return; }
    if (t.dataset.nav) { e.preventDefault(); if (t.dataset.nav === 'home' || t.dataset.nav === 'discover') location.hash = '#' + t.dataset.nav; }
  });
  document.addEventListener('keydown', function (e) {
    var b = e.target.closest && e.target.closest('.jt'); if (!b) return;
    var n = ACCT[st.acct].strip.length, i = st.sel;
    if (e.key === 'ArrowRight') i = Math.min(n - 1, i + 1); else if (e.key === 'ArrowLeft') i = Math.max(0, i - 1); else if (e.key === 'Home') i = 0; else if (e.key === 'End') i = n - 1; else return;
    e.preventDefault(); select(i, true);
  });
  document.addEventListener('input', function (e) {
    if (e.target.id !== 'q') return;
    st.q = e.target.value; $('#dv-body').innerHTML = st.q.trim() ? results() : editorial();
  });
  $('#acct').addEventListener('change', function (e) { st.acct = e.target.value; st.sel = 0; st.playing = false; st.played = 0.34; store.set('acct', st.acct); render(); window.scrollTo(0, 0); });
  window.addEventListener('hashchange', function () { render(); window.scrollTo(0, 0); });

  // playback: the compact waveform fills while "playing"
  setInterval(function () {
    if (!st.playing) return;
    var box = $('.jp-wv'); if (!box) return;
    st.played = st.played >= 1 ? 0 : st.played + 0.004;
    var bars = box.querySelectorAll('rect'), n = bars.length, k = Math.floor(st.played * n);
    for (var i = 0; i < n; i++) bars[i].setAttribute('class', i < k ? 'on' : 'off');
  }, 120);

  // static icons in the shell
  $$('[data-ic]').forEach(function (el) { el.outerHTML = ic(el.dataset.ic); });
  if (location.hash === '#in-session') { st.acct = 'session'; }
  render();
  window.__pv = { set: function (acct, theme) { st.acct = acct; st.theme = theme; st.sel = 0; render(); }, select: select };
})();
