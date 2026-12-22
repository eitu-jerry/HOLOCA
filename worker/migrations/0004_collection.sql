CREATE TABLE collection (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  counts TEXT NOT NULL CHECK(json_valid(counts))
);
