PRAGMA application_id = 1330796082;
PRAGMA user_version = 2;
CREATE TABLE providers (
  id TEXT PRIMARY KEY NOT NULL,
  label TEXT NOT NULL,
  origin TEXT,
  status TEXT NOT NULL CHECK(status IN ('builtin','review','unavailable'))
) STRICT;
INSERT INTO providers VALUES
  ('gemini','Gemini',NULL,'builtin'),
  ('muse','Muse',NULL,'builtin');
CREATE TABLE accounts (
  id TEXT PRIMARY KEY NOT NULL,
  provider_id TEXT NOT NULL REFERENCES providers(id),
  alias TEXT NOT NULL,
  created_ms INTEGER NOT NULL CHECK(created_ms >= 0),
  legacy_uuid TEXT,
  UNIQUE(provider_id,legacy_uuid)
) STRICT;
CREATE INDEX accounts_provider ON accounts(provider_id,created_ms);
CREATE TABLE profiles (
  id TEXT PRIMARY KEY NOT NULL,
  account_id TEXT UNIQUE NOT NULL REFERENCES accounts(id) ON DELETE CASCADE
) STRICT;
