-- Visitor stats. Run once: npx wrangler d1 execute tts-stats --remote --file worker/schema.sql
CREATE TABLE IF NOT EXISTS events (
  ts INTEGER NOT NULL,          -- unix seconds
  day TEXT NOT NULL,            -- YYYY-MM-DD in the site's time zone
  visitor TEXT NOT NULL,        -- changes every day, can't be turned back into an IP address
  visit TEXT NOT NULL,          -- one browser tab session
  type TEXT NOT NULL,           -- view, end, act, speed, err
  path TEXT NOT NULL,
  name TEXT, value TEXT,
  ref TEXT, source TEXT, campaign TEXT,
  country TEXT, device TEXT, browser TEXT, os TEXT, width INTEGER,
  entry INTEGER, back INTEGER, first_week TEXT
);
CREATE INDEX IF NOT EXISTS events_day ON events (day);
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS crowd (game TEXT NOT NULL, visitor TEXT NOT NULL, side TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (game, visitor)) WITHOUT ROWID;
