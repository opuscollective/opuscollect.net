-- Open a session, using the directory (Bogo 2026-11-29): a session is in person or remote, its studio is picked
-- from Opus's studios, the host invites members by their profile (like tagging), and a session is public (people
-- ask, the host approves) or invite only. Additive: three columns and one table, nothing existing changes.
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.
ALTER TABLE open_sessions ADD COLUMN remote INTEGER NOT NULL DEFAULT 0;            -- 1 = remote; `address` then holds the private link
ALTER TABLE open_sessions ADD COLUMN studio_profile_id TEXT;                       -- profiles.id of the studio picked from the directory
ALTER TABLE open_sessions ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';    -- 'public' | 'invite'

CREATE TABLE open_session_invites (
  session_id  TEXT NOT NULL REFERENCES open_sessions(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (session_id, user_id)
);
CREATE INDEX open_session_invites_user ON open_session_invites (user_id);
