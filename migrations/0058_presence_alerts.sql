-- 0058: Do Not Disturb, and alerts about connections (Bogo 2027-01-01). Additive. Until it is on a database, Do Not
-- Disturb and alerts are simply not offered (alertsReady in src/server/alerts.ts) and everything else works as before.

-- Do Not Disturb: no alerts reach this member until then. NULL or past = off. Separate from `invisible` on purpose:
-- one is about interruptions, the other about being seen, and both can be on.
ALTER TABLE member_presence ADD COLUMN dnd_until INTEGER;

-- When a member was last here and last used Opus. Written only by their own beat; never sent to anyone. `here_at` tells a
-- return from a page change (an absence is thirty minutes), `used_at` tells Away from Online.
CREATE TABLE presence_here (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  here_at INTEGER NOT NULL,
  used_at INTEGER NOT NULL
);

-- What was last announced about a member, per kind: the claim that makes one announcement one, however many devices,
-- tabs, retries or reconnections there are.
CREATE TABLE alert_told (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind)
);

-- What a member wants to hear about. about_id = the connection's user id, or '*' for their own defaults.
-- 1 = yes, 0 = no, NULL = not chosen (the defaults decide). `online` is only ever read from a person's own row.
CREATE TABLE alert_prefs (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  about_id TEXT NOT NULL,
  online INTEGER, session INTEGER, scheduled INTEGER, available INTEGER, post INTEGER, release INTEGER,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, about_id)
);
CREATE INDEX alert_prefs_about ON alert_prefs (about_id);
