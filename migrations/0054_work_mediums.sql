-- Works of every medium (Bogo 2026-12-26: "Music may be prominent, but it must never dominate the architecture").
-- Additive: two nullable columns on `releases`. Every existing row keeps NULL and stays what it was: music.
--   medium  what kind of work it is when it is not a music release (src/lib/mediums.ts); NULL = music, whose type is `kind`
--   media   what the work is made of besides its cover, JSON: { "url": the video or project link, "shots": [{ "k": R2 key, "w": 0, "h": 0 }] }
-- Goes on a database BEFORE the code; without it the code offers music only (mediumsReady in src/server/schema.ts).
ALTER TABLE releases ADD COLUMN medium TEXT;
ALTER TABLE releases ADD COLUMN media TEXT CHECK (media IS NULL OR json_valid(media));
