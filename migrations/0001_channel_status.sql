CREATE TABLE IF NOT EXISTS channel_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  state TEXT NOT NULL CHECK (state IN ('live', 'offline', 'unknown')),
  started_at INTEGER,
  checked_at INTEGER,
  attempted_at INTEGER NOT NULL
);
