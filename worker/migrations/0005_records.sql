CREATE TABLE tournament_records (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  payload TEXT NOT NULL,
  version TEXT NOT NULL,
  PRIMARY KEY (user_id, id)
);
