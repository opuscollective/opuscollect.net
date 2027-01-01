-- Comments pinned to a moment in a post's sound (Bogo 2026-12-31: "Explore timestamped comments for audio posts so
-- collaborators can provide feedback on specific moments"). Additive: one nullable column. Every existing comment keeps
-- NULL and stays what it was, a comment on the whole post.
--   at_ms  where in the sound it points, in milliseconds; only on a top-level comment of a post that carries a sound
-- The code works without it (momentsReady in src/server/schema.ts): no moment is offered, and none is stored.
ALTER TABLE post_comments ADD COLUMN at_ms INTEGER CHECK (at_ms IS NULL OR at_ms >= 0);
