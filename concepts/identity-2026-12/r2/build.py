#!/usr/bin/env python3
"""Writes the round 2 concept pages (three Home compositions and Discover) from shared fragments.
Run from this folder: python3 build.py. Output: home-1-focus.html, home-2-today.html, home-3-console.html, discover.html."""

I = lambda n: '<i data-ic="%s"></i>' % n
IMG = '../img/'
P = {'noa': ('Noa Calder', 'vocalist'), 'dre': ('Dre Halston', 'producer'), 'imani': ('Imani Cole', 'recording-artist'),
     'kai': ('Kai Mercer', 'dj'), 'sam': ('Sam Okoye', 'mixing-engineer'), 'lena': ('Lena Brooks', 'songwriter')}
face = lambda k, cls='': '<img class="face %s" src="%s%s.jpg" alt="">' % (cls, IMG, P[k][1])


def rail(active):
    items = [('home', 'Home', ''), ('discover', 'Discover', ''), ('world', 'World', ''), ('demos', 'Demos', ''), ('sessions', 'Sessions', ''), ('messages', 'Messages', '<span class="n">2</span>')]
    h = '<nav class="rail desk"><div class="brand"><span class="oc"></span><span class="wordmark">Opus Collective</span></div>'
    for ic, name, n in items:
        h += '<a%s>%s%s%s</a>' % (' aria-current="page"' if name == active else '', I(ic), name, n)
    h += '<span class="sp"></span><a class="me"><img class="face" src="%sbogo-profile.jpg" style="object-position:50%% 22%%" alt="">Bogo</a><a>%sMore</a></nav>' % (IMG, I('more'))
    return h


def top(title):
    return '<header class="top phone">%s<span class="ttl">%s</span><span class="sp"></span>%s<span class="dot">%s</span>%s</header>' % (I('menu'), title, I('search'), I('bell'), I('messages'))


def bar(find=True):
    f = '<div class="find">%sSearch Opus</div>' % I('search') if find else ''
    return '<div class="bar">%s<span class="sp"></span><span class="dot">%s</span></div>' % (f, I('bell'))


def tabs(active):
    h = '<nav class="tabs phone">'
    for ic, name in [('home', 'Home'), ('discover', 'Discover'), ('world', 'World'), ('demos', 'Demos'), ('sessions', 'Sessions')]:
        h += '<a%s>%s%s</a>' % (' aria-current="page"' if name == active else '', I(ic), name)
    return h + '</nav>'


LINE = '''<section class="wl"><div class="cap"><span>Your network, by the clock</span><a>World</a></div><div class="track"><div class="night"></div>
<div class="tick x" style="left:10%"><b>Los Angeles</b><span>7:42 PM</span></div><div class="tick you" style="left:27%"><b>Birmingham</b><span>9:42 PM</span></div>
<div class="tick x" style="left:40%"><b>Atlanta</b><span>10:42 PM</span></div><div class="tick" style="left:72%"><b>London</b><span>3:42 AM</span></div><div class="tick x" style="left:88%"><b>Lagos</b><span>4:42 AM</span></div></div></section>'''

PLACES = '<div class="places">' + ''.join('<a class="place">%s%s<span>%s</span></a>' % (I(ic), n, s) for ic, n, s in [
    ('works', 'Works', '12'), ('services', 'Services', '2 listed'), ('studios', 'Studios', 'Find one'), ('groups', 'Groups', '1'), ('network', 'Network', '48'), ('cities', 'Cities', '3')]) + '</div>'


def row(pic, t, d, act='', extra=''):
    return '<div class="row">%s<div><div class="t">%s</div><div class="d">%s</div>%s</div>%s</div>' % (pic, t, d, extra, act)


btn = lambda s, f=False: '<a class="btn%s">%s</a>' % (' f' if f else '', s)
NEEDS = [row(face('noa'), 'Noa Calder', 'Vocalist, Atlanta · wants to connect', btn('Accept', True)),
         row(face('dre'), 'Dre Halston', 'Asked for a session, Thursday 7:00 PM', btn('Answer')),
         row(face('imani'), 'Imani Cole', 'Sent a contribution to Scenic II', btn('Listen'))]
LIVE = row(face('kai', 'ring'), 'Late Night Recording', 'Kai Mercer · 3 of 6 in', btn('Ask to join'), '<span class="live">Live · 24m</span>')
NEXT = row('<div class="date">THU<b>17</b></div>', 'Session with Dre Halston', '7:00 PM · Remote · Working on Scenic II', btn('Open'))


def player(sub='Demo · Version 3 · 0:55 of 2:41', n=70):
    return '<div class="player"><img src="%sscenic-cover.jpg" alt=""><div><div class="t">Scenic II</div><div class="d">%s</div><svg class="wv" data-wave="bars" data-n="%d" data-seed="11" data-played="0.34"></svg></div><button class="disc" aria-label="Play">%s</button></div>' % (IMG, sub, n, I('play'))


def plate(img, k, t, d, pos='50% 50%'):
    return '<a class="plate%s"><img src="%s%s" alt="" style="object-position:%s"><div class="c"><div class="k">%s</div><div class="pt">%s</div><div class="pd">%s</div></div></a>' % (' ev' if img.startswith('event-') else '', IMG, img, pos, k, t, d)


FW = plate('event-feedback-wednesday.jpg', 'From Opus · Tomorrow, 8:00 PM', 'Feedback Wednesday', 'Bring one unfinished song.')
KH = plate('event-king-of-the-hill.jpg', 'From Opus · Saturday', 'King of the Hill', 'One beat. Everyone writes to it.')
CC = plate('event-collective-call.jpg', 'From Opus · First Monday', 'Collective Call', 'Share ideas. Discuss Opus.', '20% 50%')


def person(k, role, why):
    return '<a class="person">%s<div class="t">%s</div><div class="d">%s</div><div class="why">%s</div></a>' % (face(k), P[k][0], role, why)


FORYOU = '<div class="shelf">' + person('sam', 'Mixing Engineer', 'Works with Dre Halston') + person('lena', 'Songwriter', 'In Birmingham') + person('kai', 'DJ', 'Shares your genres') + \
    person('noa', 'Vocalist', 'Asked to connect') + '</div>'


def page(name, title, active, css, body, extra=''):
    html = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>%s (design preview)</title>
<link rel="stylesheet" href="../base.css"><link rel="stylesheet" href="v2.css">
<style>%s</style></head>
<body>
%s
%s
<main>
%s
</main>
%s
%s
<div class="preview">Design preview · illustrative content</div>
<script src="../shared.js"></script>
</body></html>
''' % (title, css, rail(active), top(active), body, extra, tabs(active))
    open(name, 'w').write(html)


# ---------------------------------------------------------------- Home 1: Focus (after the PS5 home)
# A strip of where you have been. The one in focus opens beneath it and lights the page. Then what needs you.
jt = lambda cls, pic, t, d: '<a class="jt %s">%s<div class="t">%s</div><div class="d">%s</div></a>' % (cls, pic, t, d)
sq = lambda f, pos='50% 50%': '<img class="sq" src="%s%s" style="object-position:%s" alt="">' % (IMG, f, pos)
STRIP = '<div class="strip">' + jt('on', sq('scenic-cover.jpg'), 'Scenic II', 'Demo') + jt('', face('dre'), 'Dre Halston', 'Profile') + \
    jt('', sq('scenic-room.jpg', '50% 60%'), 'Thursday session', 'Session') + jt('', sq('studio-control-room.jpg'), 'Control Room A', 'Studio') + \
    jt('', sq('songwriter.jpg'), 'Untitled 12.09', 'Demo') + jt('', sq('skyline-1920.jpg'), 'Birmingham', 'World') + '</div>'
page('home-1-focus.html', 'Home 1 · Focus', 'Home', '''
.glow { left: -10%; top: -60px; width: 70%; height: 420px; background-image: url(../img/scenic-cover.jpg); }
.hello { padding: 18px var(--pad) 0; }
.strip { display: flex; gap: 12px; overflow: hidden; padding: 14px var(--pad) 0; }
.jt { flex: none; width: 84px; } .jt .sq, .jt .face { width: 84px; height: 84px; margin-bottom: 8px; border-radius: 8px; } .jt .face { border-radius: 50%; }
.jt .t { font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .jt .d { font-size: 12px; }
.jt.on .sq { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3px var(--ink); }
.focus { margin: 16px var(--pad) 0; padding: 14px; border-radius: 16px; background: color-mix(in srgb, var(--bg) 70%, transparent); border: 1px solid var(--line); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); }
.focus .acts { display: flex; gap: 8px; margin-top: 12px; }
.focus .about { margin-top: 12px; border-top: 1px solid var(--line); } .focus .about .row { grid-template-columns: 32px 1fr auto; } .focus .about .face { width: 32px; height: 32px; }
.plates { display: grid; gap: 10px; margin: 0 var(--pad); } .plates .plate { aspect-ratio: 16 / 8; }
@media (min-width: 961px) {
  .hello { padding-top: 8px; }
  .strip { gap: 18px; padding-top: 22px; }
  .jt { width: 120px; } .jt .sq, .jt .face { width: 120px; height: 120px; } .jt .t { font-size: 14px; }
  .jt.on { width: 148px; } .jt.on .sq { width: 148px; height: 148px; }
  .focus { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr); gap: 32px; padding: 18px 20px; margin-top: 22px; max-width: 980px; }
  .focus .about { margin: 0; border: 0; border-left: 1px solid var(--line); padding-left: 28px; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; max-width: 1060px; }
  .plates { grid-template-columns: 1fr 1fr; gap: 16px; max-width: 980px; } .plates .plate { aspect-ratio: 16 / 7; }
  .places { max-width: 980px; }
}''',
     '<div class="glow"></div>' + bar() +
     '<div class="hello"><div class="h1">Good evening, Bogo</div></div>' +
     '<div class="sec" style="margin-top:20px"><h2>Jump back in</h2></div>' + STRIP +
     '<div class="focus"><div>' + player() + '<div class="acts">' + btn('Open', True) + btn('New version') + btn('Start a session') + '</div></div>' +
     '<div class="about">' + row(face('imani'), 'Imani Cole sent a contribution', 'Yesterday', btn('Listen')) + row(face('dre'), 'Thursday’s session is working on this', '7:00 PM · Remote') + '</div></div>' +
     '<div class="two"><div><div class="sec"><h2>Needs you</h2><a>2</a></div><div class="rows">' + NEEDS[0] + NEEDS[1] + '</div></div>' +
     '<div><div class="sec"><h2>Live and next</h2><a>Sessions</a></div><div class="rows">' + LIVE + NEXT + '</div></div></div>' +
     '<div class="sec"><h2>For you</h2><a>Discover</a></div>' + FORYOU +
     '<div class="sec"><h2>From Opus</h2></div><div class="plates">' + FW + KH + '</div>' +
     '<div class="sec"><h2>Yours</h2></div>' + PLACES + LINE)

# ---------------------------------------------------------------- Home 2: Today (after the App Store's Today)
# A dated page of a few cards, each a different thing, ordered by what matters now. The player is docked.
card = lambda cls, h, body: '<section class="card %s">%s%s</section>' % (cls, '<div class="ch">%s</div>' % h if h else '', body)
RECENT = '<div class="chips">' + ''.join('<a class="chip">%s%s</a>' % (p, t) for p, t in [
    (sq('scenic-cover.jpg'), 'Scenic II'), (face('dre'), 'Dre Halston'), (sq('scenic-room.jpg'), 'Thursday session'), (sq('studio-control-room.jpg'), 'Control Room A'), (sq('skyline-1920.jpg'), 'Birmingham')]) + '</div>'
page('home-2-today.html', 'Home 2 · Today', 'Home', '''
.hello { padding: 18px var(--pad) 14px; } .hello .d { font-size: 14px; margin-bottom: 2px; }
.today { display: grid; gap: 12px; margin: 16px var(--pad) 0; }
.card { border-radius: 16px; background: var(--fill); padding: 16px; position: relative; overflow: hidden; }
.card .ch { font-size: 13px; font-weight: 600; color: var(--ink2); margin-bottom: 8px; display: flex; justify-content: space-between; }
.card .row { border-color: var(--line2); }
.card.ed { padding: 0; background: none; } .card.ed .plate { height: 100%; min-height: 220px; border-radius: 16px; } .card.ed .pt { font-size: 28px; }
.big { font-size: 28px; font-weight: 700; letter-spacing: -.03em; line-height: 1.05; margin-bottom: 6px; }
.card .foot { display: flex; align-items: center; justify-content: space-between; margin-top: 14px; }
.card.rec { display: grid; grid-template-columns: 72px 1fr; gap: 14px; align-items: center; } .card.rec .ch { grid-column: 1 / -1; margin: 0; } .card.rec .face { width: 72px; }
.card.rec .btn { margin-top: 8px; }
.card.lv .who { display: flex; align-items: center; gap: 12px; margin: 4px 0 2px; } .card.lv .face { width: 44px; }
.dock { position: fixed; z-index: 25; left: 8px; right: 8px; bottom: 72px; padding: 8px 12px 8px 8px; border-radius: 14px; background: color-mix(in srgb, var(--bg) 82%, transparent); border: 1px solid var(--line); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px); box-shadow: 0 10px 30px rgba(0,0,0,.12); }
.dock .wv { display: none; }
body { padding-bottom: 136px; } .preview { bottom: 140px; }
@media (min-width: 961px) {
  .hello { padding-top: 8px; }
  .today { grid-template-columns: repeat(12, 1fr); gap: 16px; max-width: 1080px; margin-top: 22px; }
  .card { padding: 20px; } .s7 { grid-column: span 7; } .s5 { grid-column: span 5; } .s4 { grid-column: span 4; } .s6 { grid-column: span 6; }
  .card.ed .plate { min-height: 300px; } .card.ed .pt { font-size: 36px; } .card.ed .c { left: 22px; bottom: 20px; }
  .big { font-size: 32px; }
  .places { max-width: 1080px; }
  .dock { left: calc(232px + 40px); right: auto; width: 520px; bottom: 20px; padding: 10px 14px 10px 10px; }
  .dock .wv { display: block; }
  body { padding-bottom: 96px; } .preview { bottom: 12px; }
}''',
     bar() + '<div class="hello"><div class="d">Tuesday 15 December</div><div class="h1">Good evening, Bogo</div></div>' + RECENT +
     '<div class="today">' +
     card('s5', 'Needs you <span>3</span>', ''.join(NEEDS)) +
     card('ed s7', '', FW) +
     card('s4', 'Up next', '<div class="big">Thursday<br>7:00 PM</div><div class="d">Session with Dre Halston · Remote</div><div class="foot"><div class="faces"><img class="face" src="../img/bogo-profile.jpg" alt="">' + face('dre') + '</div>' + btn('Open') + '</div>') +
     card('lv s4', 'In your network <span class="live">Live · 24m</span>', '<div class="who">' + face('kai', 'ring') + '<div><div class="t">Late Night Recording</div><div class="d">Kai Mercer · 3 of 6 in</div></div></div><div class="foot"><div class="faces">' + face('kai') + face('sam') + face('lena') + '</div>' + btn('Ask to join') + '</div>') +
     card('rec s4', 'For you', face('sam') + '<div><div class="t">Sam Okoye</div><div class="d">Mixing Engineer, Atlanta</div><div class="why">Works with Dre Halston</div>' + btn('Connect') + '</div>') +
     '</div>' +
     '<div class="sec"><h2>Yours</h2></div>' + PLACES + LINE,
     '<div class="dock">' + player('Continue · 0:55 of 2:41', 60) + '</div>')

# ---------------------------------------------------------------- Home 3: Console (after the Xbox home)
# Two panes. Left: one agenda of everything that involves you, in order. Right: a mosaic of where you have been, then places.
mt = lambda cls, img, k, t, pos='50% 50%': '<a class="mt %s"><img src="%s%s" style="object-position:%s" alt=""><div class="c"><div class="k">%s</div><div class="pt">%s</div></div></a>' % (cls, IMG, img, pos, k, t)
page('home-3-console.html', 'Home 3 · Console', 'Home', '''
.hello { padding: 18px var(--pad) 0; }
.agenda { margin: 14px var(--pad) 0; }
.agenda .now { padding: 12px; border-radius: 14px; background: var(--fill); margin-bottom: 6px; }
.agenda h3 { font-size: 13px; font-weight: 600; color: var(--ink2); margin: 18px 0 2px; display: flex; justify-content: space-between; }
.agenda .rows { margin: 0; }
.mosaic { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 0 var(--pad); }
.mt { position: relative; border-radius: 12px; overflow: hidden; aspect-ratio: 1; color: #f4f4f4; background: #0c0c0c; }
.mt.w { grid-column: span 2; aspect-ratio: 2 / 1; }
.mt img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.mt::after { content: ''; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,0) 40%, rgba(0,0,0,.82) 100%); }
.mt .c { position: absolute; z-index: 2; left: 12px; right: 12px; bottom: 10px; } .mt .k { font-size: 12px; opacity: .8; } .mt .pt { font-size: 16px; font-weight: 600; line-height: 1.15; }
.plates { display: grid; gap: 10px; margin: 0 var(--pad); } .plates .plate { aspect-ratio: 16 / 8; }
@media (min-width: 961px) {
  .split { display: grid; grid-template-columns: 400px minmax(0, 1fr); gap: 8px; align-items: start; max-width: 1180px; }
  .hello { padding-top: 8px; }
  .agenda { margin-top: 20px; position: sticky; top: 16px; }
  .right .sec:first-child { margin-top: 20px; }
  .mosaic { grid-template-columns: repeat(4, 1fr); gap: 10px; } .mt.w { grid-column: span 2; grid-row: span 2; aspect-ratio: auto; } .mt.w .pt { font-size: 24px; }
  .places { grid-template-columns: repeat(3, 1fr); }
  .plates { grid-template-columns: 1fr 1fr; } .plates .plate { aspect-ratio: 16 / 9; }
}''',
     bar() + '<div class="split"><div><div class="hello"><div class="h1">Home</div></div><div class="agenda"><div class="now">' + player('Continue · 0:55 of 2:41', 50) + '</div>' +
     '<h3>Needs you <span>3</span></h3><div class="rows">' + ''.join(NEEDS) + '</div>' +
     '<h3>Live in your network</h3><div class="rows">' + LIVE + '</div>' +
     '<h3>Coming up</h3><div class="rows">' + NEXT + '</div></div></div>' +
     '<div class="right"><div class="sec"><h2>Jump back in</h2></div><div class="mosaic">' +
     mt('w', 'scenic-cover.jpg', 'Demo · Version 3', 'Scenic II', '50% 30%') + mt('', 'producer.jpg', 'Profile', 'Dre Halston') + mt('', 'scenic-room.jpg', 'Session · Thursday', 'With Dre Halston', '50% 60%') +
     mt('', 'studio-control-room.jpg', 'Studio', 'Control Room A') + mt('', 'skyline-1920.jpg', 'World', 'Birmingham') + '</div>' +
     '<div class="sec"><h2>Go to</h2></div>' + PLACES +
     '<div class="sec"><h2>For you</h2><a>Discover</a></div>' + FORYOU +
     '<div class="sec"><h2>From Opus</h2></div><div class="plates">' + FW + KH + '</div></div></div>' + LINE)

# ---------------------------------------------------------------- Discover: search first, then curation
demo = lambda img, t, who, want, seed: '<a class="dm"><img src="%s%s" alt=""><div class="t">%s</div><div class="d">%s</div><div class="pl"><button class="disc">%s</button><svg class="wv" data-wave="bars" data-n="34" data-seed="%d"></svg></div><div class="why">%s</div></a>' % (IMG, img, t, who, I('play'), seed, want)
page('discover.html', 'Discover', 'Discover', '''
.hello { padding: 18px var(--pad) 0; }
.bigfind { margin: 14px var(--pad) 12px; height: 56px; border-radius: 16px; background: var(--fill); display: flex; align-items: center; gap: 12px; padding: 0 16px; font-size: 16px; color: var(--ink3); box-shadow: inset 0 0 0 1px var(--line2); }
.bigfind .ic { color: var(--ink); }
.scope { margin-bottom: 4px; }
.cols3 { display: grid; gap: 10px; margin: 0 var(--pad); } .cols3 .plate { aspect-ratio: 16 / 8; }
.by { font-size: 12px; color: var(--ink3); margin: 8px var(--pad) 0; }
.dm { flex: none; width: 168px; } .dm img { width: 168px; height: 168px; border-radius: 6px; object-fit: cover; margin-bottom: 8px; }
.dm .pl { display: flex; align-items: center; gap: 8px; margin: 8px 0 4px; } .dm .disc { width: 30px; height: 30px; box-shadow: none; } .dm .disc .ic { width: 14px; height: 14px; } .dm .wv { flex: 1; height: 20px; }
.opp .tag { font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 4px; box-shadow: inset 0 0 0 1px var(--ink2); margin-left: 6px; vertical-align: 1px; }
.end { text-align: center; color: var(--ink3); font-size: 14px; margin: 40px var(--pad) 0; }
@media (min-width: 961px) {
  .hello { padding-top: 8px; }
  .bigfind { height: 68px; font-size: 19px; max-width: 760px; border-radius: 20px; margin-top: 20px; padding: 0 22px; }
  .cols3 { grid-template-columns: repeat(3, 1fr); gap: 16px; max-width: 1080px; } .cols3 .plate { aspect-ratio: 4 / 3; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 0 24px; max-width: 1100px; }
  .dm { width: 190px; } .dm img { width: 190px; height: 190px; }
}''',
     bar(False) + '<div class="hello"><div class="h1">Discover</div></div>' +
     '<div class="bigfind">' + I('search') + 'Search people, music, sessions, studios</div>' +
     '<div class="chips scope">' + ''.join('<a class="chip"%s>%s</a>' % (' aria-pressed="true"' if n == 'All' else '', n) for n in ['All', 'Creatives', 'Demos', 'Sessions', 'Services', 'Studios', 'Groups']) + '</div>' +
     '<div class="sec"><h2>From Opus</h2></div><div class="cols3">' +
     plate('event-feedback-wednesday.jpg', 'Collection · 6 demos', 'Feedback Wednesday', 'This week’s songs, with the room’s notes.') +
     plate('studio-control-room.jpg', 'Collection · 4 studios', 'Rooms in Birmingham', 'Where the city records.') +
     plate('event-king-of-the-hill.jpg', 'Collection · 9 entries', 'King of the Hill', 'One beat. Nine answers.') + '</div><div class="by">Collections are picked by hand by Opus.</div>' +
     '<div class="sec"><h2>New on Opus</h2><a>See all</a></div><div class="shelf">' + person('lena', 'Songwriter', 'Joined this week') + person('sam', 'Mixing Engineer', 'Joined this week') + person('kai', 'DJ', 'Joined 2 weeks ago') + person('noa', 'Vocalist', 'Joined 2 weeks ago') + person('imani', 'Songwriter', 'Joined 3 weeks ago') + '</div>' +
     '<div class="sec"><h2>Open to collaborate</h2><a>See all</a></div><div class="shelf">' +
     demo('songwriter.jpg', 'Porch Light', 'Lena Brooks', 'Needs a vocalist', 5) + demo('mixing-engineer.jpg', 'Glass', 'Sam Okoye', 'Needs a writer', 17) + demo('dj.jpg', 'After Hours', 'Kai Mercer', 'Wants feedback', 23) + demo('recording-artist.jpg', 'Lagos, 4 AM', 'Imani Cole', 'Needs a producer', 31) + '</div>' +
     '<div class="two"><div><div class="sec"><h2>Sessions you can join</h2></div><div class="rows">' + LIVE + row('<div class="date">FRI<b>18</b></div>', 'Writing room', 'Lena Brooks · 8:00 PM · 2 of 4 in', btn('Ask to join')) + '</div></div>' +
     '<div class="opp"><div class="sec"><h2>Looking for someone</h2></div><div class="rows">' +
     row(face('imani'), 'A producer for “Lagos, 4 AM”', 'Imani Cole · Afro-fusion', btn('Listen')) +
     row(face('kai'), 'Mix for a four-track EP<span class="tag">Paid</span>', 'Kai Mercer · Services', btn('View')) + '</div></div></div>' +
     '<div class="end">That’s everything public right now.</div>')
print('built')
