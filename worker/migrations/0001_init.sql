CREATE TABLE users (
  id TEXT PRIMARY KEY NOT NULL,
  code_hash TEXT NOT NULL UNIQUE
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  device TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions(user_id, created_at);

CREATE TABLE pairs (
  ticket_hash TEXT PRIMARY KEY NOT NULL,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX pairs_by_session ON pairs(session_id);
CREATE INDEX pairs_by_expiry ON pairs(expires_at);

-- A null payload keeps the ID reserved after deletion, without retaining the deck.
CREATE TABLE decks (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  payload TEXT,
  version INTEGER NOT NULL CHECK (version > 0),
  PRIMARY KEY (user_id, id)
);
CREATE INDEX active_decks ON decks(user_id) WHERE payload IS NOT NULL;
