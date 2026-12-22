CREATE TABLE venue_favorites (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  venue TEXT NOT NULL CHECK(length(venue) BETWEEN 1 AND 200),
  PRIMARY KEY (user_id, venue)
);
