-- Demo posts (Bogo 2026-12-14: "a complete and polished native Demo experience"). Additive only.
--
-- Adds to demos (all nullable, existing rows untouched and read as uploads with no artwork):
--   source       'upload' | 'link' (NULL = upload, as every Demo was before)
--   link_url     the provider address of a link Demo; restricted like the audio (only people demoAccess lets listen get it)
--   provider     the integration id from src/lib/integrations.ts ('untitled', 'soundcloud', 'link')
--   artwork_key  R2 key of the Demo's square artwork under demo/<id>/, served only through the Worker after demoAccess
-- (bpm, music_key and genre already exist since 0031.)
-- Adds demo_saves: a member's private list of Demos they saved. Nothing public, no counts. `k` keeps the private-link
-- token the member had when saving, so a rotated link drops the save's access at once. Rows go with the Demo or the account.
--
-- Rollback: DROP TABLE demo_saves; the four columns can stay unused (or be dropped on SQLite 3.35+), and R2 keys
-- demo/<id>/art-* deleted. Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.

ALTER TABLE demos ADD COLUMN source TEXT CHECK (source IS NULL OR source IN ('upload', 'link'));
ALTER TABLE demos ADD COLUMN link_url TEXT;
ALTER TABLE demos ADD COLUMN provider TEXT;
ALTER TABLE demos ADD COLUMN artwork_key TEXT;

CREATE TABLE demo_saves (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  demo_id     TEXT NOT NULL REFERENCES demos(id) ON DELETE CASCADE,
  k           TEXT,
  created_at  INTEGER NOT NULL,
  PRIMARY KEY (user_id, demo_id)
);
CREATE INDEX demo_saves_user ON demo_saves (user_id, created_at);
CREATE INDEX demo_saves_demo ON demo_saves (demo_id);
