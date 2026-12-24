-- Profile identity (Bogo 2026-12-24): the optional facts a member chooses to share, and who may see each one.
-- Additive: one new table, no change to any existing row. Not applied to preview or production without Bogo's OK.
--
-- PRIVATE TABLE. No row leaves the server as it is: src/server/identity.ts cuts it down for one viewer
-- (`identityFor`), and only the owner's own editor reads the birth columns. The date of birth is three columns rather
-- than part of `data` so that nothing that reads `data` can carry it along by accident.
--   birth_year may be NULL: a birthday can be shared without ever giving Opus the year.
--   data  the other optional facts, JSON (src/lib/profile-identity.ts cleanFacts)
--   vis   who may see each fact, stat and section, JSON: { key: 'all' | 'connections' | 'me' }; only what differs from the default
--   page  the page settings (src/server/page-config.ts), JSON; NULL until first saved here, then this copy leads
CREATE TABLE profile_identity (
  profile_id TEXT PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  birth_month INTEGER CHECK (birth_month BETWEEN 1 AND 12),
  birth_day INTEGER CHECK (birth_day BETWEEN 1 AND 31),
  birth_year INTEGER CHECK (birth_year BETWEEN 1900 AND 2100),
  data TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(data)),
  vis TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(vis)),
  page TEXT CHECK (page IS NULL OR json_valid(page)),
  updated_at INTEGER NOT NULL
);
