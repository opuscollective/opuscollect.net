#!/usr/bin/env python3
"""Identity facts, follows and more connections for the LOCAL fixtures (run after seed.sh). Test members only.
Writes /tmp/qa/identity.sql and applies it: python3 scripts/qa-profiles/identity.py"""
import json, subprocess, time
now = int(time.time() * 1000)
q = lambda v: 'NULL' if v is None else str(v) if isinstance(v, (int, float)) else "'" + str(v).replace("'", "''") + "'"
F = {  # handle: (month, day, year, facts, vis, page changes)
  'bogo-fixture': (3, 14, 1996, dict(hometown='us-tn-memphis', languages=['en', 'fr'], tools=['Ableton Live', 'MPC', 'Pro Tools'], influences=['Dilla', 'Sade', 'Quincy Jones'], rotation=['Night Drive, Mina Sato', 'Low Tide, Oren Vale'], lookingFor=['Vocalists', 'Videographers'], workingOn='A five-song EP for the spring', philosophy='Finish the song the day you start it.', sound='demo:qa-d-latelight'), dict(age='all'), dict(tagline='Producer and artist. Late nights, warm records.\nMostly songs, sometimes scores.', since=2012)),
  'one-test': (2, 29, 2000, dict(languages=['en'], influences=['Brandi Carlile'], workingOn='A second record'), dict(birthday='all'), dict(tagline='One record out. The next one is louder.', since=2019)),
  'engineer-test': (None, None, None, dict(tools=['Pro Tools', 'SSL', 'Neve 1073'], lookingFor=['Producers']), {}, dict(tagline='Mixing and mastering. Two rooms in Atlanta.', since=2006)),
  'lens-test': (7, 2, 1990, dict(tools=['Lightroom', 'Photoshop']), dict(age='connections'), dict(tagline='Portraits and album covers. Film first.', since=2011)),
  'multi-test': (11, 30, None, dict(languages=['en', 'es', 'pt']), dict(birthday='all', followers='me'), dict(tagline='I wear most of the hats.', since=2014)),
  'photo-test': (5, 5, 1988, {}, dict(location='me', connections='me'), {}),
  'producer-test': (1, 9, 1999, dict(lookingFor=['Songwriters', 'Vocalists']), dict(age='all', birthday='all'), dict(tagline='If you like the drums, that was me.', since=2016)),
}
out = []
kv = json.load(open('scripts/qa-profiles/kv.json'))
for h, (m, d, y, facts, vis, page) in F.items():
    pid = 'qa-p-' + h; pg = {**kv.get('page:' + pid, {}), **page}
    out.append(f"INSERT OR REPLACE INTO profile_identity (profile_id, birth_month, birth_day, birth_year, data, vis, page, updated_at) VALUES ({q(pid)}, {q(m)}, {q(d)}, {q(y)}, {q(json.dumps(facts))}, {q(json.dumps(vis))}, {q(json.dumps(pg))}, {now});")
    if vis.get('location'): out.append(f"UPDATE profiles SET location_visibility = 'hidden' WHERE id = {q(pid)};")
everyone = ['disco-test', 'engineer-test', 'ines-calder-test', 'keisha-bell-test', 'lens-test', 'mina-sato-test', 'multi-test', 'one-test', 'oren-vale-test', 'photo-test', 'producer-test', 'tomas-reyes-test', 'writer-test', 'demos-test']
out.append("DELETE FROM follows WHERE follower_id LIKE 'qa-u-%'; DELETE FROM connections WHERE id LIKE 'qa-ci-%';")
follow = [(a, 'bogo-fixture') for a in everyone] + [('bogo-fixture', 'one-test')] + [(a, b) for b in ('one-test', 'engineer-test', 'lens-test') for a in ('mina-sato-test', 'oren-vale-test', 'keisha-bell-test')]
for i, (a, b) in enumerate(follow): out.append(f"INSERT OR IGNORE INTO follows (follower_id, followee_id, created_at) VALUES ('qa-u-{a}', 'qa-u-{b}', {now - i * 1000});")
conns = [(a, 'bogo-fixture') for a in everyone if a not in ('demos-test', 'one-test', 'producer-test', 'writer-test')] + [(a, 'one-test') for a in ('keisha-bell-test', 'mina-sato-test', 'oren-vale-test', 'engineer-test')] + [('writer-test', a) for a in ('keisha-bell-test', 'mina-sato-test', 'oren-vale-test')]
for i, (a, b) in enumerate(conns):
    out.append(f"INSERT INTO connections (id, requester_id, addressee_id, message, status, created_at, responded_at) SELECT 'qa-ci-{i}', 'qa-u-{a}', 'qa-u-{b}', '', 'accepted', {now}, {now} WHERE NOT EXISTS (SELECT 1 FROM connections WHERE (requester_id = 'qa-u-{a}' AND addressee_id = 'qa-u-{b}') OR (requester_id = 'qa-u-{b}' AND addressee_id = 'qa-u-{a}'));")
out.append(f"INSERT OR IGNORE INTO clan_members (id, clan_id, display_name, roles, user_id, status, is_admin, sort, created_at, updated_at) VALUES ('qa-cm-founder', 'qa-p-velvet-static-test', 'Bogo Fixture', '[\"Founder\"]', 'qa-u-bogo-fixture', 'active', 1, 9, {now}, {now});")
open('/tmp/qa/identity.sql', 'w').write('\n'.join(out))
print(subprocess.run('npx wrangler d1 execute opus-db --local --file /tmp/qa/identity.sql | grep -E "rror|executed"', shell=True, capture_output=True, text=True).stdout)
