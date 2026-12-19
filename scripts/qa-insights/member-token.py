#!/usr/bin/env python3
"""Give one ordinary (non-admin) member of an isolated fixture database a sign-in, for the permission checks.
usage: member-token.py /tmp/ins-fx/<size>   (prints the cookie value; nothing if the fixture has no members)"""
import glob, hashlib, sqlite3, sys, time
folder = sys.argv[1]
path = [p for p in glob.glob(folder + '/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if 'metadata' not in p][0]
db = sqlite3.connect(path)
row = db.execute("SELECT id FROM users WHERE role <> 'admin' AND email_verified_at IS NOT NULL LIMIT 1").fetchone()
if row:
    token = 'qa-insights-member'
    cols = [r[1] for r in db.execute('PRAGMA table_info(sessions)')]
    admin = db.execute("SELECT * FROM sessions WHERE user_id = 'qa-admin' LIMIT 1").fetchone()
    vals = dict(zip(cols, admin))
    vals[cols[0]] = hashlib.sha256(token.encode()).hexdigest()
    vals['user_id'] = row[0]
    db.execute('INSERT OR REPLACE INTO sessions (' + ','.join(cols) + ') VALUES (' + ','.join('?' * len(cols)) + ')', [vals[c] for c in cols])
    db.commit()
    print(token)
