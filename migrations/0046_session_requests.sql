-- Session requests, availability holds and Demo audiences (Bogo 2026-12-14, "Profile Refinement, Demos & Session
-- Availability"). Additive only: two new tables, two new columns on demos. Nothing existing changes meaning.
--
-- Availability itself (weekly hours, dates, blocked days, durations, notice, time zone, status) is one private KV
-- document per member, `avail:v1:<userId>`; only the free start times computed from it are ever shown to others.
--
-- A request is between two members. Nothing is booked until the recipient (or, after a counter-proposal, the
-- requester) accepts. Accepting holds the time for BOTH people in session_holds in the same batch (the primary key
-- makes a double booking impossible) and creates an invite-only Session (open_sessions) so the existing Sessions,
-- calendar and Future pages show it. Invite-only Sessions are never shown in Opus Presence or World.
-- No payments, deposits or fees: there is no money column on purpose.
--
-- Rollback: DROP TABLE session_holds; DROP TABLE session_requests; the demos columns can stay (unused) or be dropped
-- with a table rebuild. Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.

CREATE TABLE session_requests (
  id             TEXT PRIMARY KEY,
  from_user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who asked
  to_user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- whose time it is
  type           TEXT NOT NULL,              -- recording | production | songwriting | mixing | mastering | general
  mode           TEXT NOT NULL CHECK (mode IN ('remote', 'in_person')),
  start_at       INTEGER NOT NULL,           -- the time currently on the table (UTC ms)
  minutes        INTEGER NOT NULL,
  timezone       TEXT NOT NULL,              -- the recipient's zone at the time of asking
  place_id       TEXT NOT NULL DEFAULT '',   -- city level, in person only
  location       TEXT NOT NULL DEFAULT '',   -- private: the two people only
  details        TEXT NOT NULL DEFAULT '',   -- private: the two people only
  ref_kind       TEXT NOT NULL DEFAULT '' CHECK (ref_kind IN ('', 'demo', 'work')),
  ref_id         TEXT NOT NULL DEFAULT '',
  -- pending = waiting for the other person. accepted = confirmed. declined / canceled / expired = closed.
  status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'canceled', 'expired')),
  proposed_by    TEXT NOT NULL,              -- user id of whoever put the current time on the table; the other one answers
  session_id     TEXT,                       -- open_sessions.id once accepted
  canceled_by    TEXT,
  note           TEXT NOT NULL DEFAULT '',   -- a short line with a decline, a new time or a cancellation
  expires_at     INTEGER,                    -- an unanswered request lapses (at the latest, at its start)
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX session_requests_to ON session_requests (to_user_id, status, start_at);
CREATE INDEX session_requests_from ON session_requests (from_user_id, status, start_at);

-- One row per 15-minute cell a confirmed session occupies, per person. The primary key prevents double booking.
CREATE TABLE session_holds (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  slot_start  INTEGER NOT NULL,
  request_id  TEXT NOT NULL REFERENCES session_requests(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, slot_start)
);
CREATE INDEX session_holds_request ON session_holds (request_id);

-- Demo audiences. visibility stays private | shared | public (its CHECK is unchanged); `audience` narrows "shared":
--   ''            = only the people added (demo_access), as before
--   'connections' = the owner's connections may listen to the current version (plus the people added)
--   'link'        = members holding link_token may listen to the current version (plus the people added)
ALTER TABLE demos ADD COLUMN audience TEXT NOT NULL DEFAULT '';
ALTER TABLE demos ADD COLUMN link_token TEXT;
