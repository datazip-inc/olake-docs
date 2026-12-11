import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { latestReleases, siteChunks, toSql } from '../ingest/build.ts'
import { DIMS, OVERVIEW } from '../src/search.ts'

const SCHEMA = readFileSync(join(import.meta.dirname, '../schema.sql'), 'utf8')
const chunk = (title: string, text: string) => ({
  url: 'https://olake.io/docs/a/#x',
  pageUrl: 'https://olake.io/docs/a/',
  title,
  text
})

test('reads every index.html under the build folder, in a fixed order', () => {
  const dir = mkdtempSync(join(tmpdir(), 'build-'))
  const page = (path: string, text: string) => {
    mkdirSync(join(dir, path), { recursive: true })
    const html = `<link rel=canonical href=https://olake.io/${path}/ /><div class=theme-doc-markdown><h1>T</h1><p>${text}</p></div>`
    writeFileSync(join(dir, path, 'index.html'), html)
  }
  page('docs/b', 'Second.')
  page('docs/a', 'First.')
  writeFileSync(join(dir, 'docs/a/other.html'), '<p>Not a page.</p>')
  assert.deepEqual(
    siteChunks(dir).map((c) => [c.url, c.text]),
    [
      ['https://olake.io/docs/a/', 'First.'],
      ['https://olake.io/docs/b/', 'Second.']
    ]
  )
})

test('the SQL loads into SQLite, keeps quotes and semicolons, and the text is searchable', () => {
  const tricky =
    "It's a `WHERE name = 'x';` filter;\n-- not a comment\n```sql\nDROP TABLE chunks;\n```"
  const chunks = [
    chunk("Postgres > Filter's syntax", tricky),
    chunk('MySQL > Setup', 'Enable binlog replication.')
  ]
  const db = new DatabaseSync(':memory:')
  db.exec(toSql(chunks, SCHEMA))
  assert.deepEqual(
    db
      .prepare('SELECT id, url, title, text FROM chunks ORDER BY id')
      .all()
      .map((row) => ({ ...row })),
    chunks.map(({ url, title, text }, i) => ({ id: i + 1, url, title, text }))
  )
  const search = (query: string) =>
    db
      .prepare('SELECT rowid FROM chunks_fts WHERE chunks_fts MATCH ? ORDER BY rank')
      .all(query)
      .map((row) => row.rowid)
  assert.deepEqual(search('replicating'), [2], 'word forms match')
  assert.deepEqual(search('title:postgres'), [1])
  assert.deepEqual(search('kafka'), [])

  db.exec(toSql([chunks[1]], SCHEMA))
  assert.deepEqual(search('filter'), [], 'loading again replaces the index')
  assert.deepEqual(search('binlog'), [1])
})

test('stores the vectors a few hundred to a row, and stamps the index', () => {
  const chunks = Array.from({ length: 151 }, (_, i) => chunk(`T${i}`, `Text ${i}.`))
  const vectors = Int8Array.from({ length: 151 * DIMS }, (_, i) => (i % 255) - 127)
  const db = new DatabaseSync(':memory:')
  db.exec(toSql(chunks, SCHEMA, vectors))
  const rows = db.prepare('SELECT first_id, data FROM vectors ORDER BY first_id').all()
  assert.deepEqual(
    rows.map((row) => row.first_id),
    [1, 151]
  )
  const stored = Buffer.concat(rows.map((row) => Buffer.from(row.data as string, 'base64')))
  assert.deepEqual(new Int8Array(stored.buffer, stored.byteOffset, stored.length), vectors)
  for (const row of rows) assert.ok((row.data as string).length < 90_000, 'under the D1 limit')
  const { built } = db.prepare('SELECT built FROM index_info').get() as { built: number }
  assert.ok(Math.abs(built - Date.now() / 1000) < 5)
})

test('writes the source code after everything else, with its vectors, and says where it starts', () => {
  const code = chunk(
    'demo source code / drivers/pg/cdc.go > func Start',
    'Start begins the stream.'
  )
  const chunks = [code, chunk('Postgres', 'A slot.'), chunk('MySQL', 'The binlog.')]
  const vectors = new Int8Array(3 * DIMS).map((_, i) => Math.floor(i / DIMS) + 1)
  const db = new DatabaseSync(':memory:')
  db.exec(toSql(chunks, SCHEMA, vectors))
  assert.deepEqual(
    db
      .prepare('SELECT id, title FROM chunks ORDER BY id')
      .all()
      .map((row) => [row.id, row.title]),
    [
      [1, 'Postgres'],
      [2, 'MySQL'],
      [3, 'demo source code / drivers/pg/cdc.go > func Start']
    ]
  )
  assert.equal(db.prepare('SELECT code_from FROM index_info').get()!.code_from, 3)
  const stored = Buffer.from(db.prepare('SELECT data FROM vectors').get()!.data as string, 'base64')
  assert.deepEqual(
    [stored[0], stored[DIMS], stored[2 * DIMS]],
    [2, 3, 1],
    'each vector moves with its chunk'
  )
  db.exec(toSql(chunks.slice(1), SCHEMA))
  assert.equal(db.prepare('SELECT code_from FROM index_info').get()!.code_from, 3)
})

test('replacing the index keeps the log of questions', () => {
  const db = new DatabaseSync(':memory:')
  db.exec(toSql([chunk('T', 'Text.')], SCHEMA))
  db.exec(
    "INSERT INTO questions (id, at, channel, question, answer, sources, uncertain, cost) VALUES ('a', 1, 'web', 'q', 'a', '[]', 0, 0)"
  )
  db.exec(toSql([chunk('T2', 'Other.')], SCHEMA))
  assert.equal(db.prepare('SELECT count(*) AS n FROM questions').get()!.n, 1)
  assert.equal(db.prepare('SELECT count(*) AS n FROM index_info').get()!.n, 1)
})

test('names the latest release of each product, from the release-notes pages', () => {
  const page = (path: string, title = 'T') => ({
    url: `https://olake.io${path}#fixes`,
    pageUrl: `https://olake.io${path}`,
    title,
    text: 'x'
  })
  const chunks = [
    '/docs/release/ingestion/v1.2.0/',
    '/docs/release/ingestion/v1.10.1/',
    '/docs/release/ingestion/v1.9.3/',
    '/docs/release/ingestion/v0.1.0-v0.1.1/',
    '/docs/release/fusion/v0.3.0/',
    '/docs/release/ingestion/overview/',
    '/docs/connectors/postgres/'
  ].map((path) => page(path))
  const range = page(
    '/docs/release/ingestion/v1.2.0/',
    'Versions / OLake Go (v1.2.0 - v1.2.3) > Fixes since v9.9.9'
  )
  assert.equal(
    latestReleases([range])[0].text,
    'The latest OLake ingestion release with release notes on olake.io is v1.2.3. Its release notes are at https://olake.io/docs/release/ingestion/v1.2.0/'
  )
  assert.deepEqual(
    latestReleases(chunks).map((chunk) => [chunk.title, chunk.url, chunk.text]),
    [
      [
        'Release notes / Latest ingestion release',
        'https://olake.io/docs/release/ingestion/v1.10.1/',
        'The latest OLake ingestion release with release notes on olake.io is v1.10.1. Its release notes are at https://olake.io/docs/release/ingestion/v1.10.1/'
      ],
      [
        'Release notes / Latest fusion release',
        'https://olake.io/docs/release/fusion/v0.3.0/',
        'The latest OLake fusion release with release notes on olake.io is v0.3.0. Its release notes are at https://olake.io/docs/release/fusion/v0.3.0/'
      ]
    ]
  )
})

test('puts the pages of the site that are neither docs nor posts after them, before the code', () => {
  const chunk = (url: string, title: string) => ({ url, pageUrl: url, title, text: title })
  const code = chunk(
    'https://github.com/datazip-inc/olake-go/blob/HEAD/a.go#L1',
    'demo source code / a.go'
  )
  const docs = [
    chunk('https://olake.io/blog/post/', 'Post'),
    chunk('https://olake.io/docs/install/', 'Install')
  ]
  const db = new DatabaseSync(':memory:')
  db.exec(
    toSql(
      [
        chunk('https://olake.io/webinar/w-1/', 'Webinar'),
        code,
        chunk('https://olake.io/', 'Home'),
        ...docs
      ],
      SCHEMA
    )
  )
  assert.deepEqual(
    db
      .prepare('SELECT title FROM chunks ORDER BY id')
      .all()
      .map((row) => row.title),
    ['Post', 'Install', 'Webinar', 'Home', 'demo source code / a.go']
  )
  assert.deepEqual(
    { ...db.prepare('SELECT site_from, code_from FROM index_info').get() },
    {
      site_from: 3,
      code_from: 5
    }
  )
  db.exec(toSql([...docs, code], SCHEMA))
  assert.deepEqual(
    { ...db.prepare('SELECT site_from, code_from FROM index_info').get() },
    {
      site_from: 3,
      code_from: 3
    }
  )
})

test('makes the names in source code findable by their words', () => {
  const db = new DatabaseSync(':memory:')
  const at = (title: string) => ({
    url: `https://github.com/datazip-inc/olake-go/blob/HEAD/${title}`,
    pageUrl: `https://github.com/datazip-inc/olake-go/blob/HEAD/${title}`,
    title,
    text: 'GRPCRequestTimeout = 3600 * time.Second\nlogFileStorageMode: s3'
  })
  db.exec(toSql([at('olake-go source code / constants.go'), at('olake-go / README.md')], SCHEMA))
  const found = (words: string) =>
    db
      .prepare(
        'SELECT chunks.title FROM chunks_fts JOIN chunks ON chunks.id = chunks_fts.rowid WHERE chunks_fts MATCH ?'
      )
      .all(words)
      .map((row) => row.title)
  assert.deepEqual(found('"request" AND "timeout" AND "grpc"'), [
    'olake-go source code / constants.go'
  ])
  assert.deepEqual(found('"storage" AND "mode"'), ['olake-go source code / constants.go'])
  assert.equal(found('grpcrequesttimeout').length, 2, 'and still as written')
  assert.equal(
    db.prepare('SELECT text FROM chunks WHERE id = 2').get()?.text,
    at('').text,
    'the text itself is unchanged'
  )
})

test('records where the docs overview of sources and destinations is', () => {
  const chunk = (url: string) => ({ url, pageUrl: url.split('#')[0], title: url, text: url })
  const db = new DatabaseSync(':memory:')
  db.exec(
    toSql(
      [
        chunk('https://olake.io/blog/post/'),
        chunk(OVERVIEW[1]),
        chunk('https://olake.io/docs/install/'),
        chunk(OVERVIEW[0])
      ],
      SCHEMA
    )
  )
  assert.equal(db.prepare('SELECT overview FROM index_info').get()!.overview, '[2,4]')
})
