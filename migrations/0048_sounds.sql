-- Sounds: the Opus Sound Library (Bogo 2026-12-16). Demos grow a type, a mood and an instrument. Additive only.
--
-- Adds to demos (existing rows untouched; every row reads as an unfinished song, as before):
--   kind        'demo' | 'verse' | 'remix' | 'beat' | 'melody' | 'drums' | 'sample' | 'oneshot' | 'vocal' | 'stem' | 'pack'
--               (the list and its labels live in src/lib/sounds.ts; the column is checked there, not here, so a new type needs no migration)
--   mood        '' or one key from MOODS (lowercase)
--   instrument  '' or one key from INSTRUMENTS (lowercase)
-- Nothing about who can see, hear or download changes: the access rules read visibility, audience, status and demo_access only.
--
-- Rollback: DROP INDEX demos_kind; the three columns can stay unused (or be dropped on SQLite 3.35+).
-- Apply to the PREVIEW D1 only with Bogo's OK; production needs a separate OK.

ALTER TABLE demos ADD COLUMN kind TEXT NOT NULL DEFAULT 'demo';
ALTER TABLE demos ADD COLUMN mood TEXT NOT NULL DEFAULT '';
ALTER TABLE demos ADD COLUMN instrument TEXT NOT NULL DEFAULT '';
CREATE INDEX demos_kind ON demos (kind, visibility, status, updated_at);
