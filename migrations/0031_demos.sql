-- Demos (Bogo 2026-12-12): the home of unfinished music. A Demo is an ongoing project: one current version, earlier
-- versions kept, project files, contributions from approved collaborators, requests (to contribute, or for a Session),
-- private notes, and the Sessions held for it. Supersedes the unshipped 0022_demos on the old side branch (PR 29).
--
-- Privacy rules live in src/server/demos.ts and are enforced on every request, never in the page:
--   private = the owner only. shared = the owner and the people in demo_access. public = any signed-in member can
--   LISTEN to the current version; nothing is downloadable and nothing else is visible without demo_access.
--   Listening, downloading and contributing are separate (demo_access.can_download, can_contribute, demo_files.downloadable).
-- Audio is private in R2 under demo/ and is only ever served by the Worker after that check.
--
-- Additive: six new tables, nothing existing changes. Rollback = drop these six tables and delete R2 keys under demo/.
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.

CREATE TABLE demos (
  id               TEXT PRIMARY KEY,           -- random, unguessable; never the only protection
  owner_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  context          TEXT NOT NULL DEFAULT '',   -- the owner's words about it
  needs            TEXT NOT NULL DEFAULT '',   -- comma-separated keys from NEEDS in src/lib/demos.ts
  visibility       TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private', 'shared', 'public')),
  bpm              INTEGER,
  music_key        TEXT NOT NULL DEFAULT '',
  genre            TEXT NOT NULL DEFAULT '',
  current_file_id  TEXT,                       -- demo_files.id of the current version
  work_id          TEXT,                       -- releases.id once the record is finished and linked (no credits are created)
  finished_at      INTEGER,
  -- pending = made, waiting for its first file. active = live. removed = taken down by a moderator.
  status           TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'removed')),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX demos_owner ON demos (owner_user_id, updated_at);
CREATE INDEX demos_public ON demos (visibility, status, updated_at);

-- Every file of a Demo. Nothing is ever overwritten: a new version is a new row.
CREATE TABLE demo_files (
  id            TEXT PRIMARY KEY,
  demo_id       TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who uploaded it; their storage allowance pays for it
  -- version = an iteration of the record (owner only). file = a project file from the owner (instrumental, stems...).
  -- contribution = something a collaborator made for it.
  role          TEXT NOT NULL CHECK (role IN ('version', 'file', 'contribution')),
  version_no    INTEGER,                    -- 1, 2, 3... for versions
  kind          TEXT NOT NULL DEFAULT '',   -- a FILE_KINDS key (files) or a NEEDS key (contributions)
  label         TEXT NOT NULL DEFAULT '',   -- the uploader's name for it
  note          TEXT NOT NULL DEFAULT '',
  r2_key        TEXT NOT NULL,
  mime          TEXT NOT NULL,
  bytes         INTEGER NOT NULL,
  duration_ms   INTEGER,
  peaks         TEXT,                       -- the real waveform, measured from the audio in the uploader's browser: "12,40,88,..."
  downloadable  INTEGER NOT NULL DEFAULT 1 CHECK (downloadable IN (0, 1)),  -- collaborators with can_download may download it
  -- contributions only: new, changes (the owner asked for changes), accepted (in the record)
  review        TEXT NOT NULL DEFAULT '' CHECK (review IN ('', 'new', 'changes', 'accepted')),
  review_note   TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active')),  -- pending = upload not finished
  created_at    INTEGER NOT NULL
);
CREATE INDEX demo_files_demo ON demo_files (demo_id, role, created_at);
CREATE INDEX demo_files_user ON demo_files (user_id, status);

-- The authorised collaborators of a Demo. A row = may listen to the project. Deleting the row revokes everything at once.
CREATE TABLE demo_access (
  demo_id         TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  can_download    INTEGER NOT NULL DEFAULT 1 CHECK (can_download IN (0, 1)),
  can_contribute  INTEGER NOT NULL DEFAULT 1 CHECK (can_contribute IN (0, 1)),
  source          TEXT NOT NULL DEFAULT 'invite' CHECK (source IN ('invite', 'request')),
  created_at      INTEGER NOT NULL,
  PRIMARY KEY (demo_id, user_id)
);
CREATE INDEX demo_access_user ON demo_access (user_id, created_at);

-- Request to contribute, or request a Session. Neither grants anything until the owner answers.
CREATE TABLE demo_requests (
  id           TEXT PRIMARY KEY,
  demo_id      TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL CHECK (kind IN ('contribute', 'session')),
  note         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
  session_id   TEXT,                        -- the Session opened after a session request was accepted
  created_at   INTEGER NOT NULL,
  answered_at  INTEGER
);
CREATE INDEX demo_requests_demo ON demo_requests (demo_id, status, created_at);
CREATE INDEX demo_requests_user ON demo_requests (user_id, status);
CREATE UNIQUE INDEX demo_requests_once ON demo_requests (demo_id, user_id, kind) WHERE status = 'pending';

-- Sessions held for a Demo. The Session itself is an ordinary open_sessions row; one Demo can have many.
CREATE TABLE demo_sessions (
  session_id  TEXT PRIMARY KEY REFERENCES open_sessions(id) ON DELETE CASCADE,
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  created_at  INTEGER NOT NULL
);
CREATE INDEX demo_sessions_demo ON demo_sessions (demo_id);

-- Notes inside the project: feedback and conversation between the owner and collaborators. Never a public comment wall.
CREATE TABLE demo_notes (
  id          TEXT PRIMARY KEY,
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  file_id     TEXT,                         -- when the note is about one contribution or version
  body        TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX demo_notes_demo ON demo_notes (demo_id, created_at);
