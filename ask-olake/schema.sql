DROP TABLE IF EXISTS chunks_fts;
DROP TABLE IF EXISTS chunks;
DROP TABLE IF EXISTS vectors;
DROP TABLE IF EXISTS index_info;

CREATE TABLE chunks (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  text TEXT NOT NULL,
  terms TEXT NOT NULL
);

CREATE VIRTUAL TABLE chunks_fts USING fts5(
  title,
  text,
  terms,
  content = 'chunks',
  content_rowid = 'id',
  tokenize = 'porter unicode61'
);

CREATE TABLE vectors (first_id INTEGER PRIMARY KEY, data TEXT NOT NULL);

CREATE TABLE index_info (
  built INTEGER NOT NULL,
  code_from INTEGER NOT NULL,
  site_from INTEGER NOT NULL,
  overview TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS questions (
  id TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  channel TEXT NOT NULL,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sources TEXT NOT NULL,
  uncertain INTEGER NOT NULL,
  cost REAL NOT NULL,
  vote INTEGER,
  reason TEXT
);
CREATE INDEX IF NOT EXISTS questions_at ON questions (at);

CREATE TABLE IF NOT EXISTS asked (who TEXT NOT NULL, at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS asked_who_at ON asked (who, at);
DELETE FROM asked WHERE at <= unixepoch() - 604800;
