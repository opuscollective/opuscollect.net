#!/usr/bin/env python3
"""Local QA fixtures for the release page (never remote). Run after scripts/qa-profiles/seed.sh:
     python3 scripts/qa-releases/seed.py && bash scripts/qa-releases/seed.sh
Releases:
  qa-r-scenic   Scenic exactly as it stands on Opus (2026-12-15): one person, ten whole-release roles, no tracks on
                Opus, the tracklist and details as imported from Spotify. Nothing added to it.
  qa-r-night    INVENTED test album: 12 tracks on Opus, 9 people, track-specific credits, a typed name, a pending
                request, a typed name that reads like a member (the "Same person?" prompt), mixed standing.
  qa-r-long     INVENTED test compilation: 24 tracks, 16 people.
  qa-r-bare     INVENTED single with nothing but a title and one credit (no cover, date, links or details).
Signs in as bogo-qa@test.local with the qa-profiles password."""
import json, os, time
OUT = os.path.dirname(os.path.abspath(__file__))
NOW = int(time.time() * 1000); DAY = 86_400_000
sql, kv, media = [], {}, []
q = lambda v: 'NULL' if v is None else "'" + str(v).replace("'", "''") + "'"
n = [0]
def nid(p):
    n[0] += 1; return f'{p}{n[0]:04d}'
add = sql.append
add("DELETE FROM releases WHERE id LIKE 'qa-r-%' AND id IN ('qa-r-scenic','qa-r-night','qa-r-long','qa-r-bare');")
add("DELETE FROM users WHERE id = 'qa-u-bogo';")
t0 = NOW - 300 * DAY
add(f"INSERT INTO users (id,email,password_hash,email_verified_at,role,created_at,updated_at) SELECT 'qa-u-bogo','bogo-qa@test.local',password_hash,{t0},'member',{t0},{t0} FROM users WHERE id='qa-u-bogo-fixture';")
add("INSERT INTO profiles (id,kind,owner_user_id,handle,display_name,primary_specialty,bio,place_id,photo_key,open_to_collab,links,status,verification,verified_at,created_at,updated_at,location_visibility,distinction) VALUES "
    f"('qa-p-bogo','musician','qa-u-bogo','bogo-qa','Bogo','recording-artist','','us-al-birmingham','p/qa-p-bogo/photo-qa.jpg',1,'{{}}','published','verified',{t0},{t0},{t0},'city','founder');")
add("INSERT INTO profile_specialties (profile_id,specialty,is_primary) VALUES ('qa-p-bogo','recording-artist',1);")
media.append(('p/qa-p-bogo/photo-qa.jpg', 'public/images/bogo-profile.jpg'))
# The owner of the invented album can sign in too (multi-test@test.local), for the owner's view of many credits.
add("UPDATE users SET password_hash = (SELECT password_hash FROM users WHERE id='qa-u-bogo-fixture') WHERE id = 'qa-u-multi-test';")

def release(rid, owner, title, kind, date, cover=None, links=None, tracks=(), desc='', genres=()):
    add(f"INSERT INTO releases (id,owner_user_id,title,kind,release_date,released,description,cover_key,links,genres,moods,status,created_at,updated_at,published_at) VALUES "
        f"({q(rid)},{q(owner)},{q(title)},{q(kind)},{q(date)},{1 if date else 0},{q(desc)},{q(cover)},{q(json.dumps(links or {}))},{q(json.dumps(list(genres)))},'[]','published',{NOW},{NOW},{NOW});")
    ids = []
    for i, tt in enumerate(tracks):
        tid = f'{rid}-t{i + 1}'; ids.append(tid)
        add(f"INSERT INTO release_tracks (id,release_id,position,title,created_at) VALUES ({q(tid)},{q(rid)},{i + 1},{q(tt)},{NOW});")
    return ids
def credit(rid, role, user=None, name=None, by=None, status=None, track=None):
    status = status or ('confirmed' if user else 'unlinked')
    add(f"INSERT OR IGNORE INTO release_credits (id,release_id,track_id,role,user_id,name,status,note,created_by,created_at,responded_at) VALUES "
        f"({q(nid('qa-rc-'))},{q(rid)},{q(track)},{q(role)},{q(user)},{q(name)},{q(status)},'',{q(by)},{NOW + n[0]},{NOW if status == 'confirmed' else 'NULL'});")

# ---- Scenic, as it is ----
B = 'qa-u-bogo'
release('qa-r-scenic', B, 'Scenic', 'mixtape', '2026-10-26', cover='r/qa-r-scenic/cover-qa.jpg', links={'spotify': 'https://open.spotify.com/album/qaScenic0000000000000'})
media.append(('r/qa-r-scenic/cover-qa.jpg', 'public/images/scenic-cover.jpg'))
for role in ['primary-artist', 'co-producer', 'songwriter', 'vocalist', 'arranger', 'recording-engineer', 'mixing-engineer', 'mastering-engineer', 'executive-producer', 'artwork']:
    credit('qa-r-scenic', role, B, 'Bogo', B)
SCENIC = [('Presonence', '4:08'), ('Neverland', '2:13'), ('Daydream', '3:18'), ('Amazing', '2:55'), ('Scenic Interlude', '2:52'), ('Draw the Line', '4:33'), ('Put It on Me', '4:13'), ('Waiting on You', '4:14'), ("I Think It's Over", '4:48')]
ms = lambda s: (int(s.split(':')[0]) * 60 + int(s.split(':')[1])) * 1000
def spotify(title, tracks, **more):
    tr = [{'n': i + 1, 'disc': 1, 'title': t, 'ms': ms(l), 'explicit': more.get('explicit', False), 'artists': a} for i, (t, l, *rest) in enumerate(tracks) for a in [rest[0] if rest else more.get('artists', [])]]
    return {'imported': {'spotify': {'source': 'spotify', 'sourceId': 'qa', 'url': 'https://open.spotify.com/album/qa', 'title': title, 'artists': more.get('artists', []), 'tracks': tr,
            'trackCount': len(tr), 'durationMs': sum(x['ms'] for x in tr), **{k: v for k, v in more.items() if k not in ('artists',)}}}, 'manual': more.get('manual', {}), 'fetchedAt': NOW}
kv['rmeta:v1:qa-r-scenic'] = spotify('Scenic', SCENIC, artists=['Bogo'], explicit=True, kind='album', releaseDate='2026-10-26', label='Opus Collective', phonographic='2026 Leny Mbogo', copyright='2026 Leny Mbogo', upc='5064089593919')

# ---- invented album: track credits, several people, every standing ----
P = lambda h: 'qa-u-' + h
NIGHT = ['Last Train', 'Platform Nine', 'Night Bus', 'Window Seat', 'Sodium Light', 'Interchange', 'Wrong Stop', 'Driver’s Radio', 'Late Fare', 'Terminus', 'Depot', 'First Light']
tk = release('qa-r-night', P('multi-test'), 'Night Bus', 'album', '2026-03-14', cover='r/qa-r-night/cover-qa.jpg', links={'spotify': 'https://open.spotify.com/album/qaNight', 'appleMusic': 'https://music.apple.com/us/album/qa/1'}, tracks=NIGHT, desc='Test release with invented people and credits.', genres=['R&B', 'Soul'])
media.append(('r/qa-r-night/cover-qa.jpg', '/tmp/qa-img/cover-03.jpg'))
M = P('multi-test')
for role in ['primary-artist', 'songwriter', 'vocalist', 'executive-producer']: credit('qa-r-night', role, M, 'Mara Multi', M)
credit('qa-r-night', 'featured-artist', P('one-test'), 'Odessa One', M, track=tk[2]); credit('qa-r-night', 'vocalist', P('one-test'), 'Odessa One', M, track=tk[2]); credit('qa-r-night', 'songwriter', P('one-test'), 'Odessa One', M, track=tk[2])
for i in [0, 1, 2, 5, 6, 7, 11]: credit('qa-r-night', 'producer', P('producer-test'), 'Pia Producer', M, track=tk[i])
credit('qa-r-night', 'mixing-engineer', P('producer-test'), 'Pia Producer', M)
for i in [3, 4]: credit('qa-r-night', 'producer', P('disco-test'), 'Dexter Discography', P('disco-test'), track=tk[i])      # self-reported
for i in [1, 4, 8]: credit('qa-r-night', 'songwriter', P('writer-test'), 'Wes Writer', M, track=tk[i])
credit('qa-r-night', 'lyricist', P('writer-test'), 'Wes Writer', P('writer-test'), track=tk[9])                                 # mixed: one self-reported
credit('qa-r-night', 'mastering-engineer', P('ines-calder-test'), 'Ines Calder', M, status='pending')
credit('qa-r-night', 'instrumentalist', None, 'Theo Marsh', M, track=tk[5]); credit('qa-r-night', 'instrumentalist', None, 'Theo Marsh', M, track=tk[10])
credit('qa-r-night', 'recording-engineer', None, 'Keisha Bell', M)                                                               # a typed name; Keisha Bell the member is below
credit('qa-r-night', 'background-vocalist', P('keisha-bell-test'), 'Keisha Bell', P('keisha-bell-test'), track=tk[7])
credit('qa-r-night', 'artwork', P('photo-test'), 'Pico Photogenic', M); credit('qa-r-night', 'photographer', P('photo-test'), 'Pico Photogenic', M)
kv['rmeta:v1:qa-r-night'] = spotify('Night Bus', [(t, f'{3 + i % 2}:{(i * 17) % 60:02d}', ['Mara Multi'] + (['Odessa One'] if i == 2 else [])) for i, t in enumerate(NIGHT)], artists=['Mara Multi'], kind='album', releaseDate='2026-03-14', label='Test Label Recordings', phonographic='2026 Test Label Recordings', copyright='2026 Mara Multi', upc='0000000000017', manual={'label': 'Self-released'})

# ---- invented compilation: long tracklist, many people ----
LONG = [f'{a} {b}' for a in ['Blue', 'Paper', 'Slow', 'Open'] for b in ['Room', 'Signal', 'Harbor', 'Engine', 'Garden', 'Mirror']]
tl = release('qa-r-long', P('disco-test'), 'Rooms & Signals: Ten Years of the Test Label (Deluxe Anniversary Edition)', 'album', '2025-11-07', cover='r/qa-r-long/cover-qa.jpg', links={'spotify': 'https://open.spotify.com/album/qaLong'}, tracks=LONG)
media.append(('r/qa-r-long/cover-qa.jpg', '/tmp/qa-img/cover-07.jpg'))
D = P('disco-test')
credit('qa-r-long', 'primary-artist', D, 'Dexter Discography', D); credit('qa-r-long', 'primary-artist', P('multi-test'), 'Mara Multi', D); credit('qa-r-long', 'executive-producer', D, 'Dexter Discography', D)
members = ['producer-test', 'writer-test', 'one-test', 'ines-calder-test', 'keisha-bell-test', 'mina-sato-test', 'oren-vale-test', 'tomas-reyes-test', 'long-test', 'photo-test', 'demos-test']
rows = json.loads(os.popen("npx wrangler d1 execute opus-db --local --json --command \"SELECT handle, display_name FROM profiles WHERE id LIKE 'qa-p-%'\" 2>/dev/null").read())[0]['results']
names = {r['handle']: r['display_name'] for r in rows}
roles = ['producer', 'songwriter', 'featured-artist', 'mixing-engineer', 'vocalist', 'instrumentalist', 'co-producer', 'recording-engineer', 'arranger', 'photographer', 'additional-producer']
for i, h in enumerate(members):
    for j in range(2 + i % 4): credit('qa-r-long', roles[i], P(h), names[h], D, track=tl[(i * 3 + j * 5) % len(tl)])
credit('qa-r-long', 'mastering-engineer', P('ines-calder-test'), names['ines-calder-test'], D)
for nm, role in [('Ada Flint', 'creative-director'), ('Jo Park', 'assistant-engineer'), ('R. Okafor', 'a-and-r')]: credit('qa-r-long', role, None, nm, D)
kv['rmeta:v1:qa-r-long'] = spotify('Rooms & Signals', [(t, f'{2 + i % 4}:{(i * 23) % 60:02d}') for i, t in enumerate(LONG)], artists=['Dexter Discography', 'Mara Multi'], kind='compilation', releaseDate='2025-11-07', label='Test Label Recordings', phonographic='2025 Test Label Recordings', copyright='2025 Test Label Recordings', upc='0000000000024')

# ---- invented single with almost nothing ----
release('qa-r-bare', P('new-test'), 'Untitled (Voice Memo)', 'single', None)
credit('qa-r-bare', 'primary-artist', P('new-test'), 'Nia Newcomer', P('new-test'))

open(f'{OUT}/seed.sql', 'w').write('\n'.join(sql) + '\n')
json.dump([{'key': k, 'value': json.dumps(v)} for k, v in kv.items()], open('/tmp/qa/releases-kv.json', 'w'))
json.dump(media, open(f'{OUT}/media.json', 'w'), indent=1)
print(len(sql), 'statements')
