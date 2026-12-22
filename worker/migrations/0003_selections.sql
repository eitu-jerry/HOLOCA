CREATE TABLE selections (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  item TEXT NOT NULL CHECK(length(item) BETWEEN 6 AND 205),
  PRIMARY KEY (user_id, item)
);
