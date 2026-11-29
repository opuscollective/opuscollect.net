-- Public studio sessions (Bogo 2026-11-29): a member opens a session, it shows in Happening, people ask to join
-- and the host approves each one. The public sees the city and the studio's name only; `address` is shown to the
-- host and to accepted people. Additive: two new tables, nothing existing changes.
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
CREATE TABLE open_sessions (
  id            TEXT PRIMARY KEY,
  host_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  note          TEXT NOT NULL DEFAULT '',  -- the goal: what will go on in the session
  looking_for   TEXT NOT NULL DEFAULT '',  -- who the host needs, e.g. "R&B vocalists"
  start_at      INTEGER NOT NULL,
  end_at        INTEGER,
  timezone      TEXT NOT NULL,
  place_id      TEXT NOT NULL,             -- city level, public
  studio        TEXT NOT NULL DEFAULT '',  -- studio or room name, public
  address       TEXT NOT NULL DEFAULT '',  -- private: host and accepted people only
  spots         INTEGER NOT NULL DEFAULT 4,  -- the cap, set by the host
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'canceled')),
  created_at    INTEGER NOT NULL,
  updated_at    INTEGER NOT NULL
);
CREATE INDEX open_sessions_upcoming ON open_sessions (status, start_at);
CREATE INDEX open_sessions_host ON open_sessions (host_user_id, start_at);

CREATE TABLE open_session_joins (
  session_id  TEXT NOT NULL REFERENCES open_sessions(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status      TEXT NOT NULL CHECK (status IN ('requested', 'accepted', 'declined')),
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL,
  PRIMARY KEY (session_id, user_id)
);
CREATE INDEX open_session_joins_user ON open_session_joins (user_id, status);
