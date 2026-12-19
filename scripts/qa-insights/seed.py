#!/usr/bin/env python3
"""Seed an isolated local D1 copy with a simulated population and write
expected.json computed independently in Python from the generated rows.
Usage: python3 scripts/qa-insights/seed.py <0|4|100|10000|1000000>
Never touches anything but /tmp/ins-fx/<size>/."""
import sys, os, glob, shutil, sqlite3, time, json, random, hashlib, bisect, math
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from collections import Counter

size = int(sys.argv[1])
assert size in (0, 4, 100, 10000, 1000000)
T_START = time.time()
NOW = int(time.time() * 1000)
HR = 3600000; DAY = 86400000; Z = 2 * HR; LIM = NOW - 3 * HR
W7 = NOW - 7 * DAY; W14 = NOW - 14 * DAY
CEN = [NOW - k * DAY for k in (1, 7, 14, 28, 30)]
rng = random.Random(size * 7919 + 13)
rnd = rng.random

# ---- Chicago offset table (per hour) ----
CHI = ZoneInfo('America/Chicago')
T0 = ((NOW - 1500 * DAY) // HR) * HR
NH = (NOW + 3 * DAY - T0) // HR
OFF = []
for h in range(NH + 1):
    dt = datetime.fromtimestamp((T0 + h * HR) / 1000, tz=timezone.utc).astimezone(CHI)
    OFF.append(int(dt.utcoffset().total_seconds() * 1000))

def cday(t): return (t + OFF[(t - T0) // HR]) // DAY
def ok(t):
    if t > LIM: return False
    for c in CEN:
        if -Z <= t - c <= Z: return False
    tod = (t + OFF[(t - T0) // HR]) % DAY
    return HR <= tod < 23 * HR
def nud(t):
    for _ in range(8):
        if t > LIM: return None
        moved = False
        for c in CEN:
            if -Z <= t - c <= Z: t = c + Z + 1; moved = True
        tod = (t + OFF[(t - T0) // HR]) % DAY
        if tod < HR: t += HR - tod; moved = True
        elif tod >= 23 * HR: t += DAY - tod + HR; moved = True
        if not moved: return t if t <= LIM else None
    return None
def after(base, lo, hi):
    return nud(base + lo + int(rnd() * (hi - lo + 1)))

# ---- copy base ----
dst = f'/tmp/ins-fx/{size}'
if os.path.exists(dst): shutil.rmtree(dst)
free = shutil.disk_usage('/tmp').free
if size == 1000000 and free < 8 * 2**30:
    sys.exit('not enough disk for 1M db')
shutil.copytree('/tmp/ins-fx/base', dst)
dbf = [f for f in glob.glob(dst + '/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if not f.endswith('metadata.sqlite')][0]
db = sqlite3.connect(dbf)
db.execute('PRAGMA synchronous=OFF'); db.execute('PRAGMA journal_mode=MEMORY')
place_ids = sorted(r[0] for r in db.execute('select id from places'))
rng.shuffle(place_ids)
pw = [1.0 / (r + 1) ** 1.2 for r in range(len(place_ids))]
pcum = []; s = 0
for w in pw: s += w; pcum.append(s)
def place():
    return place_ids[bisect.bisect_left(pcum, rnd() * s)]
SPEC = ['recording-artist','producer','vocalist','audio-engineer','songwriter','dj','photographer','videographer']
SW = [30, 24, 14, 8, 10, 6, 4, 4]
scum = []; s2 = 0
for w in SW: s2 += w; scum.append(s2)
def spec(): return SPEC[bisect.bisect_left(scum, rnd() * s2)]
UAS = ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0',
 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0']
CHROME_UA = UAS[4]

SQL = {
 'users': 'insert into users(id,email,password_hash,email_verified_at,role,created_at,updated_at) values(?,?,?,?,?,?,?)',
 'profiles': "insert into profiles(id,kind,owner_user_id,handle,display_name,primary_specialty,place_id,status,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?)",
 'product_events': 'insert into product_events(id,user_id,name,at) values(?,?,?,?)',
 'releases': 'insert into releases(id,owner_user_id,title,kind,status,created_at,updated_at,published_at) values(?,?,?,?,?,?,?,?)',
 'demos': 'insert into demos(id,owner_user_id,title,visibility,audience,current_file_id,status,created_at,updated_at) values(?,?,?,?,?,?,?,?,?)',
 'demo_files': 'insert into demo_files(id,demo_id,user_id,role,version_no,r2_key,mime,bytes,status,created_at) values(?,?,?,?,?,?,?,?,?,?)',
 'connections': 'insert into connections(id,requester_id,addressee_id,status,created_at,responded_at) values(?,?,?,?,?,?)',
 'conversations': 'insert into conversations(id,a_id,b_id,created_at,last_message_at,last_sender_id,last_preview) values(?,?,?,?,?,?,?)',
 'dm_messages': 'insert into dm_messages(id,conversation_id,sender_id,body,created_at) values(?,?,?,?,?)',
 'open_sessions': 'insert into open_sessions(id,host_user_id,title,start_at,timezone,place_id,status,created_at,updated_at,remote) values(?,?,?,?,?,?,?,?,?,?)',
 'open_session_joins': 'insert into open_session_joins(session_id,user_id,status,created_at,updated_at) values(?,?,?,?,?)',
 'session_requests': "insert into session_requests(id,from_user_id,to_user_id,type,mode,start_at,minutes,timezone,status,proposed_by,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?)",
 'access_invites': 'insert into access_invites(code,note,max_uses,uses,created_by,created_at) values(?,?,?,?,?,?)',
 'access_uses': 'insert into access_uses(user_id,code,used_at) values(?,?,?)',
 'account_consents': 'insert into account_consents(user_id,adult,min_age,terms_version,via,at) values(?,?,?,?,?,?)',
 'sessions': 'insert into sessions(id,user_id,created_at,expires_at,last_seen_at,user_agent) values(?,?,?,?,?,?)',
 'member_feedback': 'insert into member_feedback(id,user_id,kind,body,page,created_at,resolved_at) values(?,?,?,?,?,?,?)',
}
buf = {k: [] for k in SQL}
def flush(force=False):
    for k, rows in buf.items():
        if rows and (force or len(rows) >= 100000):
            db.executemany(SQL[k], rows); rows.clear()

db.execute('begin')
# ---- admin ----
adm_days = 1200 if size == 1000000 else 400
adm_created = NOW - adm_days * DAY
while not ok(adm_created): adm_created -= HR
uid = lambda i: 'u%06d' % i
db.execute(SQL['users'], ('qa-admin', 'qa-admin@test.local', 'x', adm_created + 600000, 'admin', adm_created, adm_created))
token = f'qa-insights-token-{size}'
db.execute(SQL['sessions'], (hashlib.sha256(token.encode()).hexdigest(), 'qa-admin', NOW, NOW + 30 * DAY, NOW, CHROME_UA))

# ---- user creation times ----
N = size
HIST = {4: 6, 100: 60, 10000: 300, 1000000: 1000}.get(N, 1)
created = []
span = HIST * DAY - 3 * HR
while len(created) < N:
    ago = 3 * HR + 1 + int(span * rnd() ** 1.6)
    t = NOW - ago
    if ok(t): created.append(t)
created.sort()

# ---- invites (planned up front) ----
team_notes = ['Atlanta producers', 'Birmingham open mic', 'Nashville songwriters', 'London engineers', 'Lagos vocalists', 'Press and friends']
inv = []  # (ts, code, note, created_by)
for j, note in enumerate(team_notes):
    t = nud(adm_created + DAY + j * 3 * HR)
    inv.append((t, 'TEAM%02d' % (j + 1), note, 'qa-admin'))
if N >= 100:
    k = min(40, N // 50)
    older = max(k, int(N * 0.3))
    for j, ci in enumerate(rng.sample(range(older), k)):
        t = nud(created[ci] + DAY + int(rnd() * 3 * DAY))
        if t is not None: inv.append((t, 'M%03d' % (j + 1), 'member invite', uid(ci + 1)))
inv.sort()
inv_ts = [x[0] for x in inv]; inv_codes = [x[1] for x in inv]
uses = Counter()

# ---- expected accumulators ----
cur = set(); prev = set()
def wac(i, t):
    if t >= W14:
        (cur if t >= W7 else prev).add(i)
today = cday(NOW)
signup_days = Counter(); via_c = Counter()
elig = {1: 0, 7: 0, 30: 0}; kept = {1: 0, 7: 0, 30: 0}
opened7 = 0; unconf_old = 0; conf_nopub = 0
works = sounds = 0; live_profiles = 0
pub_idx = []; pub_ts = []
pub_demo = []  # public demos (id, ts)
ev_id = 0; rel_id = 0; dem_id = 0
kb = N <= 4 and 0 or 0
AVG_EXTRA = 5.7 if N < 1000000 else 1.7

for i in range(1, N + 1):
    c = created[i - 1]; u = uid(i)
    signup_days[cday(c)] += 1
    verified = None
    if rnd() < 0.92:
        verified = nud(c + 180000 + int(rnd() * (3 * HR)))
    buf['users'].append((u, u + '@test.local', 'x', verified, 'member', c, c))
    r = rnd(); via = 'email' if r < 0.75 else ('discord' if r < 0.95 else 'spotify')
    via_c[via] += 1
    buf['account_consents'].append((u, 1, 18, '2026-12', via, c))
    if rnd() < 0.85:
        k = bisect.bisect_left(inv_ts, c)
        if k:
            code = inv_codes[int(rnd() * k)]
            uses[code] += 1
            buf['access_uses'].append((u, code, c))
    if verified is None and c < NOW - DAY: unconf_old += 1
    # profile
    published = False; pc = None
    if verified is not None and rnd() < 0.88:
        pc = after(c, 120000, 3600000)
        if pc is not None:
            st = 'published' if rnd() < 0.8 else 'draft'
            pub_t = None
            if st == 'published':
                pub_t = after(pc, 60000, 300000)
                if pub_t is None: st = 'draft'
            pl = None if rnd() < 0.03 else place()
            buf['profiles'].append(('p%d' % i, 'musician', u, 'artist%d' % i, 'Artist %d' % i, spec(), pl, st, pc, pub_t or pc))
            if st == 'published':
                published = True; live_profiles += 1
                ev_id += 1; buf['product_events'].append((ev_id, u, 'profile_published', pub_t))
                pub_idx.append(i); pub_ts.append(pc)
    if verified is not None and not published: conf_nopub += 1
    # came_back
    cd = cday(c)
    t0 = c + 60000 + int(rnd() * 2 * HR)
    if not (ok(t0) and cday(t0) == cd): t0 = c
    days = {cd}; cbs = [t0]
    D = today - cd
    if D > 0 and rnd() >= 0.25:
        n = 1 + int(rng.expovariate(1.0 / AVG_EXTRA))
        lam = 3 + rnd() * 37
        for _ in range(n):
            kk = 1 + int(rng.expovariate(1.0 / lam))
            if kk > D: continue
            d = cd + kk
            if d in days: continue
            local = d * DAY + HR + int(rnd() * (22 * HR - 1))
            o1 = OFF[(local - T0) // HR]; t = local - o1
            o2 = OFF[(t - T0) // HR]
            if o2 != o1: t = local - o2
            if ok(t) and cday(t) == d:
                days.add(d); cbs.append(t)
    for t in cbs:
        ev_id += 1; buf['product_events'].append((ev_id, u, 'came_back', t))
    last = max(cbs)
    for d_ in (1, 7, 30):
        if c < NOW - d_ * DAY:
            elig[d_] += 1
            lim_ = c + d_ * DAY
            for t in cbs:
                if t >= lim_: kept[d_] += 1; break
    if last >= W7: opened7 += 1
    if last >= NOW - 28 * DAY:
        buf['sessions'].append((hashlib.sha256(('sess-' + u).encode()).hexdigest(), u, last, last + 30 * DAY, last, UAS[int(rnd() * 8)]))
    # works / sounds
    if published:
        if rnd() < 0.30:
            for _ in range(1 + int(rnd() * 5)):
                t = after(pc, HR, 90 * DAY)
                if t is None: continue
                rel_id += 1; works += 1
                buf['releases'].append(('r%d' % rel_id, u, 'Release %d' % rel_id, 'single', 'published', t, t, t)); wac(i, t)
        if rnd() < 0.08:
            t = after(pc, HR, 60 * DAY)
            if t is not None:
                rel_id += 1; buf['releases'].append(('r%d' % rel_id, u, 'Draft %d' % rel_id, 'single', 'draft', t, t, None))
        if rnd() < 0.20:
            for _ in range(1 + int(rnd() * 3)):
                t = after(pc, HR, 120 * DAY)
                if t is None: continue
                dem_id += 1; sounds += 1
                vis = ('private', 'shared', 'public')[int(rnd() * 3)]
                did = 'd%d' % dem_id; fid = 'f%d' % dem_id
                buf['demos'].append((did, u, 'Demo %d' % dem_id, vis, vis, fid, 'active', t, t))
                buf['demo_files'].append((fid, did, u, 'version', 1, 'demo/%s/%s.mp3' % (did, fid), 'audio/mpeg', 1000, 'active', t))
                wac(i, t)
                if vis == 'public': pub_demo.append((did, t))
        if rnd() < 0.05:
            t = after(pc, HR, 60 * DAY)
            if t is not None:
                dem_id += 1; buf['demos'].append(('d%d' % dem_id, u, 'Removed %d' % dem_id, 'public', 'public', None, 'removed', t, t))
    if i % 2000 == 0: flush()

# ---- phase 2 ----
P = len(pub_idx)
def pick():
    return int(P * rnd() ** 1.3)
# contributions
cn = 0
if P >= 2:
    for did, dt_ in pub_demo:
        if rnd() < 0.10:
            owner_fid = None
            for _ in range(5):
                j = pick()
                t = after(max(dt_, pub_ts[j]), HR, 10 * DAY)
                break
            if t is None: continue
            cn += 1
            # must be a different member than the demo owner: look up via demo id below
            buf['demo_files'].append(('fc%d' % cn, did, j, 'contribution', None, 'demo/%s/fc%d.mp3' % (did, cn), 'audio/mpeg', 1000, 'active', t))
    # resolve owner check: replace placeholder j with member id != owner
    owner_of = {r[0]: r[1] for r in db.execute('select id, owner_user_id from demos')}
    for r in buf['demos']: owner_of[r[0]] = r[1]
    fixed = []; dropped = 0
    for row in buf['demo_files']:
        if row[3] == 'contribution' and isinstance(row[2], int):
            j = row[2]; o = owner_of.get(row[1])
            if uid(pub_idx[j]) == o: dropped += 1; continue
            row = row[:2] + (uid(pub_idx[j]),) + row[3:]
            wac(pub_idx[j], row[9])
        fixed.append(row)
    buf['demo_files'][:] = fixed
flush(True)

# connections
conn_acc = 0
target = int((1.5 if N < 1000000 else 0.3) * N)
seen = set(); made = 0; tries = 0
while P >= 2 and made < target and tries < target * 4 + 20:
    tries += 1
    a, b = pick(), pick()
    if a == b: continue
    key = (a, b) if a < b else (b, a)
    if key in seen: continue
    base = max(pub_ts[a], pub_ts[b])
    if LIM - base < 3 * HR: continue
    t = nud(base + HR + int(rnd() * (LIM - base - 2 * HR)))
    if t is None: continue
    seen.add(key); made += 1
    r = rnd(); resp = None
    if r < 0.65:
        st = 'accepted'; resp = after(t, 60000, 3 * DAY)
        if resp is None: st = 'pending'
    elif r < 0.90: st = 'pending'
    else:
        st = 'declined'; resp = after(t, 60000, 3 * DAY)
        if resp is None: st = 'pending'
    if st == 'accepted':
        conn_acc += 1; wac(pub_idx[a], resp); wac(pub_idx[b], resp)
    buf['connections'].append(('cn%d' % made, uid(pub_idx[a]), uid(pub_idx[b]), st, t, resp))
    if made % 5000 == 0: flush()
flush(True)

# conversations
cvt = int((0.3 if N < 1000000 else 0.05) * N)
seen = set(); mid = 0; msgs = 0; convs = 0; tries = 0
while P >= 2 and convs < cvt and tries < cvt * 4 + 20:
    tries += 1
    a, b = pick(), pick()
    if a == b: continue
    key = (a, b) if a < b else (b, a)
    if key in seen: continue
    seen.add(key)
    start = after(max(pub_ts[a], pub_ts[b]), HR, 100 * DAY)
    if start is None: continue
    both = rnd() < 0.70
    k = 2 + int(rnd() * 9) if both else 1 + int(rnd() * 10)
    ua, ub = uid(pub_idx[a]), uid(pub_idx[b])
    A, B = (ua, ub) if ua < ub else (ub, ua)
    ia, ib = (pub_idx[a], pub_idx[b]) if ua < ub else (pub_idx[b], pub_idx[a])
    people = [(A, ia), (B, ib)]
    first = int(rnd() * 2)
    seq = []
    for m in range(k):
        if both:
            s_ = first if m == 0 else (1 - first if m == 1 else int(rnd() * 2))
        else: s_ = first
        seq.append(s_)
    t = start; ms = []
    for m, s_ in enumerate(seq):
        if m: 
            t = after(t, 30000, 2 * HR)
            if t is None: break
        ms.append((people[s_], t))
    if not ms: continue
    convs += 1; cid = 'cv%d' % convs
    writers = {p[0][0] for p in ms}
    for (pu, pi), tt in ms:
        mid += 1; msgs += 1
        buf['dm_messages'].append((mid, cid, pu, 'x', tt))
        if len(writers) >= 2: wac(pi, tt)
    buf['conversations'].append((cid, A, B, ms[0][1], ms[-1][1], ms[-1][0][0], 'x'))
    if convs % 5000 == 0: flush()
flush(True)

# open sessions
osn = int(0.05 * N)
if N >= 4: osn = max(1, osn)
sess_total = 0; sid = 0
_tr = 0
while P and sid < osn and _tr < osn * 20 + 20:
    _tr += 1
    j = pick(); host = pub_idx[j]
    t = after(pub_ts[j], HR, 90 * DAY)
    if t is None: continue
    sid += 1; ss = 'canceled' if rnd() < 0.10 else 'open'
    st_at = after(t, HR, 10 * DAY) or t
    buf['open_sessions'].append(('s%d' % sid, uid(host), 'Session %d' % sid, st_at, 'America/Chicago', place(), ss, t, t, int(rnd() < 0.5)))
    if ss == 'canceled': continue
    sess_total += 1; wac(host, t)
    taken = set()
    for _ in range(int(rnd() * 4)):
        q = pick(); m = pub_idx[q]
        if m == host or m in taken or P < 2: continue
        taken.add(m)
        jc = after(max(t, pub_ts[q]), 60000, 3 * DAY)
        if jc is None: continue
        ju = after(jc, 0, 2 * DAY) or jc
        js = ('requested', 'accepted', 'declined')[int(rnd() * 3)]
        buf['open_session_joins'].append(('s%d' % sid, uid(m), js, jc, ju))
        if js == 'accepted': wac(m, ju)
    if sid % 5000 == 0: flush()
flush(True)

# session requests
srn = int(0.03 * N); srid = 0
_tr = 0
while P >= 2 and srid < srn and _tr < srn * 20 + 20:
    _tr += 1
    a, b = pick(), pick()
    if a == b: continue
    t = after(max(pub_ts[a], pub_ts[b]), HR, 90 * DAY)
    if t is None: continue
    st = ('pending', 'accepted', 'declined', 'expired')[int(rnd() * 4)]
    up = t if st == 'pending' else (after(t, 60000, 3 * DAY) or t)
    srid += 1
    buf['session_requests'].append(('sr%d' % srid, uid(pub_idx[a]), uid(pub_idx[b]), 'session', 'remote', after(t, HR, 5 * DAY) or t, 60, 'America/Chicago', st, uid(pub_idx[a]), t, up))
    wac(pub_idx[a], t)
    if st == 'accepted': wac(pub_idx[b], up)
flush(True)

# invites
for ts_, code, note, by in inv:
    n_use = uses.get(code, 0)
    mx = max(n_use, 25) if by != 'qa-admin' else max(n_use, 1000)
    buf['access_invites'].append((code, note, mx, n_use, by, ts_))
# feedback
if N >= 100:
    msgsA = ["Cannot read properties of undefined (reading 'x') at line %d" % (100 + j * 17) for j in range(4)]
    msgsB = ["Failed to fetch /api/world/%d (status 500)" % (200 + j * 31) for j in range(3)]
    msgsC = ["TypeError: e.map is not a function"] * 2
    for j, body in enumerate(msgsA + msgsB + msgsC):
        while True:
            t = NOW - int(rnd() * 10 * DAY) - 3 * HR
            if ok(t): break
        buf['member_feedback'].append(('fb%d' % j, uid(1 + int(rnd() * N)), 'error', body, '/world', t, None))
    for j, body in enumerate(['The map does not load on my phone', 'Cannot upload a photo']):
        while True:
            t = NOW - int(rnd() * 10 * DAY) - 3 * HR
            if ok(t): break
        buf['member_feedback'].append(('fp%d' % j, uid(1 + int(rnd() * N)), 'problem', body, '/account', t, None))
flush(True)
db.commit()
db.execute('PRAGMA journal_mode=DELETE')
db.close()

# ---- expected ----
sd = [signup_days.get(today - 27 + k, 0) for k in range(28)]
prev28 = sum(signup_days.get(today - 55 + k, 0) for k in range(28))
exp = {
 'now': NOW, 'size': size, 'admin_token': token,
 'chicago_today': datetime.fromtimestamp(NOW / 1000, tz=timezone.utc).astimezone(CHI).strftime('%Y-%m-%d'),
 'creatives_total': N,
 'signups_last_28_days': sd, 'signups_28d_total': sum(sd), 'signups_prev_28d_total': prev28,
 'works_total': works, 'sounds_total': sounds, 'sessions_total': sess_total,
 'connections_accepted_total': conn_acc, 'messages_total': msgs,
 'live_profiles': live_profiles,
 'wac': len(cur), 'wac_prev': len(prev),
 'retention': {str(d): {'eligible': elig[d], 'kept': kept[d]} for d in (1, 7, 30)},
 'opened_7d': opened7,
 'unconfirmed_older_than_1d': unconf_old,
 'confirmed_without_published_profile': conf_nopub,
 'by_via': dict(via_c),
}
json.dump(exp, open(dst + '/expected.json', 'w'), indent=1)
print(f'size {size} done in {time.time() - T_START:.1f}s -> {dbf}')
