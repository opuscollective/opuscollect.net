-- Professional Services, paid opportunities and projects (Bogo 2026-12-12). Replaces the never-applied
-- 0013_work_requests.sql (removed in the same change). Nothing here moves money: payment columns record what the
-- payment provider reports. Opus never holds funds.
--
-- A studio's booking services stay in `services` (time slots). A professional service is a scoped deliverable and
-- lives here, on the same profile (a member's or a studio's): one identity, two kinds of offer.

CREATE TABLE pro_services (
  id               TEXT PRIMARY KEY,
  profile_id       TEXT NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,   -- a member's profile or a studio's
  owner_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  category         TEXT NOT NULL,                 -- a CATEGORIES key in src/lib/services.ts
  description      TEXT NOT NULL DEFAULT '',
  deliverables     TEXT NOT NULL DEFAULT '',      -- what the client receives
  price_kind       TEXT NOT NULL DEFAULT 'from' CHECK (price_kind IN ('fixed', 'from', 'quote')),
  price_cents      INTEGER,                       -- null when price_kind = 'quote'
  currency         TEXT NOT NULL DEFAULT 'USD',
  turnaround_days  INTEGER,
  revisions        INTEGER NOT NULL DEFAULT 1,
  mode             TEXT NOT NULL DEFAULT 'remote' CHECK (mode IN ('remote', 'in_person', 'both')),
  example_work_id  TEXT,                          -- releases.id of one of the owner's Works
  terms            TEXT NOT NULL DEFAULT '',
  -- active = listed. paused = the owner is not taking work. removed = deleted by the owner or hidden by a moderator.
  status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'removed')),
  sort             INTEGER NOT NULL DEFAULT 0,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX pro_services_profile ON pro_services (profile_id, status, sort);
CREATE INDEX pro_services_browse ON pro_services (status, category, updated_at);

-- "I need a mixing engineer and can pay $200." The other side of the marketplace.
CREATE TABLE opportunities (
  id               TEXT PRIMARY KEY,
  owner_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  category         TEXT NOT NULL,
  description      TEXT NOT NULL DEFAULT '',
  budget_min_cents INTEGER,                       -- both null = budget open
  budget_max_cents INTEGER,
  currency         TEXT NOT NULL DEFAULT 'USD',
  mode             TEXT NOT NULL DEFAULT 'remote' CHECK (mode IN ('remote', 'in_person', 'both')),
  needed_by        TEXT NOT NULL DEFAULT '',      -- the owner's words
  demo_id          TEXT,                          -- the Demo this is for, if any (access to it is still the Demo's own rule)
  status           TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'filled', 'closed', 'removed')),
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX opportunities_open ON opportunities (status, category, created_at);
CREATE INDEX opportunities_owner ON opportunities (owner_user_id, status);

-- One piece of paid work between a client and a provider. An inquiry about a service and a proposal on an
-- opportunity are both rows here, so there is one lifecycle (nextStatus in src/lib/services.ts).
CREATE TABLE projects (
  id                TEXT PRIMARY KEY,
  origin            TEXT NOT NULL CHECK (origin IN ('service', 'opportunity')),
  service_id        TEXT REFERENCES pro_services(id) ON DELETE SET NULL,
  opportunity_id    TEXT REFERENCES opportunities(id) ON DELETE SET NULL,
  client_user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider_user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title             TEXT NOT NULL,
  brief             TEXT NOT NULL DEFAULT '',     -- what the client needs
  -- The agreed scope. Written by the provider's proposal, frozen when the client accepts.
  scope             TEXT NOT NULL DEFAULT '',
  price_cents       INTEGER,
  currency          TEXT NOT NULL DEFAULT 'USD',
  turnaround_days   INTEGER,
  revisions         INTEGER NOT NULL DEFAULT 1,
  revisions_used    INTEGER NOT NULL DEFAULT 0,
  mode              TEXT NOT NULL DEFAULT 'remote',
  status            TEXT NOT NULL DEFAULT 'inquiry' CHECK (status IN ('inquiry', 'proposed', 'accepted', 'active', 'delivered', 'revision', 'completed', 'declined', 'withdrawn', 'cancelled', 'disputed')),
  demo_id           TEXT,                         -- the Demo used as the workroom for files and versions, if any
  -- Payment, as reported by the provider. none = payments were off when it was accepted.
  pay_state         TEXT NOT NULL DEFAULT 'none' CHECK (pay_state IN ('none', 'unpaid', 'paid', 'refunding', 'released', 'refunded', 'disputed')),
  pay_provider      TEXT NOT NULL DEFAULT '',     -- 'stripe' or 'mock'
  pay_ref           TEXT NOT NULL DEFAULT '',     -- checkout session id
  pay_intent        TEXT NOT NULL DEFAULT '',     -- payment intent id, once paid
  fee_bps           INTEGER NOT NULL DEFAULT 0,   -- the platform fee rate frozen at acceptance
  fee_cents         INTEGER NOT NULL DEFAULT 0,
  terms_version     TEXT NOT NULL DEFAULT '',     -- which version of the service terms both people accepted
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL,
  accepted_at       INTEGER,
  delivered_at      INTEGER,
  completed_at      INTEGER
);
CREATE INDEX projects_client ON projects (client_user_id, updated_at);
CREATE INDEX projects_provider ON projects (provider_user_id, updated_at);
CREATE INDEX projects_opportunity ON projects (opportunity_id, status);
CREATE UNIQUE INDEX projects_pay_ref ON projects (pay_ref) WHERE pay_ref <> '';

-- The record of a project: every step, who took it, and what they wrote. Never edited or deleted.
CREATE TABLE project_events (
  id          TEXT PRIMARY KEY,
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  actor_id    TEXT,                               -- null = the system (a payment message)
  action      TEXT NOT NULL,
  from_status TEXT NOT NULL DEFAULT '',
  to_status   TEXT NOT NULL DEFAULT '',
  note        TEXT NOT NULL DEFAULT '',
  created_at  INTEGER NOT NULL
);
CREATE INDEX project_events_project ON project_events (project_id, created_at);

-- A member's payout account at the payment provider. Opus stores the account id and what the provider last said
-- about it, never bank or identity details.
CREATE TABLE pay_accounts (
  user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  provider     TEXT NOT NULL,
  account_id   TEXT NOT NULL,
  ready        INTEGER NOT NULL DEFAULT 0,        -- can be paid
  detail       TEXT NOT NULL DEFAULT '',          -- the provider's reason when not ready
  created_at   INTEGER NOT NULL,
  updated_at   INTEGER NOT NULL
);
CREATE UNIQUE INDEX pay_accounts_account ON pay_accounts (provider, account_id);

-- Every message from the payment provider, by its own id, so one delivered twice is handled once.
CREATE TABLE pay_events (
  id          TEXT PRIMARY KEY,                   -- the provider's event id
  provider    TEXT NOT NULL,
  type        TEXT NOT NULL,
  project_id  TEXT,
  handled     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);
