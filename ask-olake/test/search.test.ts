import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { DIMS, OVERVIEW, search, toQuery } from '../src/search.ts'
import { loading, shortWaits, testDb } from './helpers.ts'

test('turns a question into its topic words, joined by OR', () => {
  assert.equal(toQuery('How do I enable CDC for MySQL in OLake?'), '"enable" OR "cdc" OR "mysql"')
  assert.equal(
    toQuery('What does max_threads do in source.json?'),
    '"max_threads" OR "source.json"'
  )
  assert.equal(toQuery('cdc CDC Cdc'), '"cdc"', 'a word is searched once')
  assert.equal(
    toQuery('"; DROP TABLE chunks; --'),
    '"drop" OR "table" OR "chunks"',
    'no query syntax gets through'
  )
  assert.equal(toQuery('What is it?'), '"what" OR "is" OR "it"', 'only common words: all are kept')
  assert.equal(
    toQuery('What is OLake?'),
    'title : ("olake" AND "overview")',
    'about the product as a whole: the overview pages'
  )
  assert.equal(
    toQuery('Postgres on AWS'),
    '"postgres" OR "postgresql" OR "aws" OR "amazon"',
    'a product is also searched under its other name'
  )
  assert.equal(toQuery('MongoDB on Kubernetes'), '"mongodb" OR "mongo" OR "kubernetes" OR "k8s"')
  assert.equal(toQuery('?!'), '')
})

const DOCS = 'https://olake.io/docs'
const db = testDb([
  {
    url: `${DOCS}/postgres/#cdc`,
    title: 'Postgres > CDC',
    text: 'Set wal_level to logical and create a replication slot.'
  },
  {
    url: `${DOCS}/postgres/#slots`,
    title: 'Postgres > Slots',
    text: 'A replication slot keeps WAL until it is read. Replication slot lag grows when a slot is unused.'
  },
  { url: `${DOCS}/mysql/#cdc`, title: 'MySQL > CDC', text: 'Enable the binlog with row format.' },
  {
    url: `${DOCS}/pg-to-x/#prepare`,
    title: 'Postgres to X > Prepare',
    text: 'Set wal_level to logical and create a replication slot.'
  },
  {
    url: 'https://olake.io/blog/slots/',
    title: 'Replication slots explained',
    text: 'A replication slot is a replication slot: slot, slot, replication.'
  }
])

test('finds the chunks that match, best first, and nothing for a question with no match', async () => {
  const hits = await search({ DB: db }, 'how do I enable the binlog?')
  assert.deepEqual(
    hits.map((hit) => hit.url),
    [`${DOCS}/mysql/#cdc`]
  )
  assert.ok(
    hits[0].score > 0 && hits[0].title === 'MySQL > CDC' && hits[0].text.startsWith('Enable')
  )
  assert.deepEqual(await search({ DB: db }, 'kubernetes helm chart'), [])
  assert.deepEqual(await search({ DB: db }, '?'), [])
})

test('limits the chunks of one page, and keeps one copy of a repeated text', async () => {
  const question = 'postgres replication slot wal_level'
  const urls = (await search({ DB: db }, question, { perPage: 1, pageChars: 0 })).map(
    (hit) => hit.url
  )
  assert.equal(urls.filter((url) => url.startsWith(`${DOCS}/postgres/`)).length, 1)
  assert.ok(!urls.includes(`${DOCS}/pg-to-x/#prepare`), 'the same text as the Postgres CDC chunk')
  const all = (await search({ DB: db }, question)).map((hit) => hit.url)
  assert.ok(all.includes(`${DOCS}/postgres/#cdc`) && all.includes(`${DOCS}/postgres/#slots`))
})

test('fills in the best docs page with its other sections, in the order of the page', async () => {
  const guide = `${DOCS}/postgres/setup/rds/`
  const steps = testDb([
    { url: guide, title: 'RDS setup', text: 'Set up CDC on RDS in five steps.' },
    ...['parameter group', 'reboot', 'user', 'publication', 'slot'].map((step, n) => ({
      url: `${guide}#${n + 1}`,
      title: n % 2 ? `Step ${n + 1}` : `RDS setup > ${step}`,
      text: n % 2 ? `Now the ${step}.` : `RDS setup, step ${n + 1}: the ${step}.`
    })),
    { url: `${DOCS}/mysql/#rds`, title: 'MySQL', text: 'On RDS, MySQL needs the binlog.' }
  ])
  const urls = async (options = {}) =>
    (await search({ DB: steps }, 'rds setup', options)).map((hit) => hit.url)
  const all = await urls()
  const found = all.slice(0, 4)
  assert.deepEqual(found.filter((url) => url.startsWith(guide)).length, 3, 'three by score')
  assert.ok(found.includes(`${DOCS}/mysql/#rds`))
  const others = [guide, ...[1, 2, 3, 4, 5].map((n) => `${guide}#${n}`)].filter(
    (url) => !found.includes(url)
  )
  assert.deepEqual(all.slice(4), others, 'the steps that did not match as well, in page order')
  assert.deepEqual(await urls({ pageChars: 0 }), found)
  assert.deepEqual((await urls({ pageChars: 20 })).slice(4), [`${guide}#2`], 'as far as they fit')
})

test('fills in a connector page only when the question names its database', async () => {
  const guide = `${DOCS}/connectors/mssql/setup/`
  const steps = testDb(
    [1, 2, 3, 4, 5].map((n) => ({
      url: `${guide}#${n}`,
      title: `SQL Server > step ${n}`,
      text: n < 4 ? `CDC setup, step ${n}.` : `Then step ${n}.`
    }))
  )
  const count = async (question: string) => (await search({ DB: steps }, question)).length
  assert.equal(await count('cdc setup'), 3)
  assert.equal(await count('sql server cdc setup'), 5)
  assert.equal(await count('mssql cdc setup'), 5)
})

test('gives the other parts of a section when one of its parts is picked', async () => {
  const slot = `${DOCS}/postgres/#slot`
  const parts = testDb([
    { url: `${DOCS}/postgres/#user`, title: 'Postgres > User', text: 'Create the user first.' },
    { url: slot, title: 'Postgres > Slot', text: 'Create the replication slot as shown below.' },
    {
      url: slot,
      title: 'Postgres > Slot (part 2)',
      text: 'SELECT pg_create_logical_replication();'
    },
    { url: slot, title: 'Postgres > Slot (part 3)', text: 'Then check that it is active.' },
    { url: `${DOCS}/postgres/#after`, title: 'Postgres > After', text: 'Add the publication.' }
  ])
  const titles = async (question: string, options = {}) =>
    (await search({ DB: parts }, question, { limit: 1, pageChars: 0, ...options })).map((hit) =>
      hit.title.replace('Postgres > ', '')
    )
  assert.deepEqual(await titles('shown below'), ['Slot', 'Slot (part 2)', 'Slot (part 3)'])
  assert.deepEqual(await titles('active'), ['Slot (part 3)', 'Slot', 'Slot (part 2)'])
  assert.deepEqual(await titles('shown below', { partChars: 0 }), ['Slot'])
  assert.deepEqual(await titles('shown below', { partChars: 40 }), ['Slot', 'Slot (part 2)'])
  assert.deepEqual(await titles('user first'), ['User'], 'another section is not a part')
})

test('gives more of the best docs page, also when a blog post matches better', async () => {
  const guide = `${DOCS}/postgres/setup/rds/`
  const post = 'https://olake.io/blog/rds/'
  const part = (url: string, n: number) => ({
    url: `${url}#${n}`,
    title: `RDS setup > step ${n}`,
    text: `RDS setup, step ${n} of ${url}.`
  })
  const both = testDb([
    { url: post, title: 'RDS setup: RDS setup on RDS', text: 'RDS setup, RDS setup and RDS.' },
    ...[1, 2, 3, 4].map((n) => part(post, n)),
    ...[1, 2, 3, 4, 5].map((n) => part(guide, n))
  ])
  const pages = async (options = {}) =>
    (await search({ DB: both }, 'rds setup', options)).map((hit) => hit.url.split('#')[0])
  const found = await pages({ blogWeight: 2 })
  assert.equal(found[0], post)
  assert.deepEqual(found.slice(6), [guide, guide])
  const onlyPosts = testDb([1, 2, 3, 4, 5].map((n) => part(post, n)))
  assert.equal(
    (await search({ DB: onlyPosts }, 'rds setup')).length,
    5,
    'no docs page: the best page'
  )
})

test('always adds the docs overview of sources and destinations, last and once', async () => {
  const [sources, destinations] = OVERVIEW
  const db = testDb([
    { url: `${DOCS}/mysql/#cdc`, title: 'MySQL > CDC', text: 'Enable the binlog for CDC.' },
    { url: sources, title: 'Overview > Supported Sources', text: 'PostgreSQL, MySQL and MongoDB.' },
    { url: destinations, title: 'Overview > Destinations', text: 'Apache Iceberg and Parquet.' }
  ])
  const urls = async (question: string, options = {}) =>
    (await search({ DB: db }, question, options)).map((hit) => hit.url)
  assert.deepEqual(await urls('binlog'), [`${DOCS}/mysql/#cdc`, sources, destinations])
  assert.deepEqual(await urls('parquet destinations'), [destinations, sources], 'not twice')
  assert.deepEqual(await urls('binlog', { overview: false }), [`${DOCS}/mysql/#cdc`])
})

test('ranks the docs above a blog post that matches better', async () => {
  const plain = await search({ DB: db }, 'replication slot', { blogWeight: 1 })
  assert.equal(plain[0].url, 'https://olake.io/blog/slots/')
  const weighted = await search({ DB: db }, 'replication slot', { blogWeight: 0.3 })
  assert.equal(weighted[0].url, `${DOCS}/postgres/#slots`)
  assert.equal((await search({ DB: db }, 'replication slot', { limit: 1, pageChars: 0 })).length, 1)
})

test('ranks a blog post above a runbook, a comparison and an explainer that match as well', async () => {
  const text = (n: number) => `How the replication slot keeps WAL, variant ${n}.`
  const pages = [
    `${DOCS}/runbooks/postgres/slots/`,
    'https://olake.io/compare/slots/',
    'https://olake.io/learn/slots/',
    'https://olake.io/blog/slots/',
    `${DOCS}/postgres/#slots`
  ]
  const mixed = testDb(pages.map((url, n) => ({ url, title: 'Slots', text: text(n) })))
  const urls = async (options = {}) =>
    (await search({ DB: mixed }, 'replication slot WAL', options)).map((hit) => hit.url)
  assert.deepEqual((await urls()).slice(0, 2), [pages[4], pages[3]], 'the docs, then the blog')
  assert.deepEqual((await urls({ lowWeight: 2 })).slice(0, 3).sort(), pages.slice(0, 3).sort())
})

test('ranks an "X to Y" guide below the others unless the question names both systems', async () => {
  const pair = `${DOCS}/integrations/postgres-to-snowflake/#prepare`
  const connector = `${DOCS}/connectors/postgres/#slot`
  const pages = testDb([
    {
      url: pair,
      title: 'Postgres to Snowflake > Publication and replication slot',
      text: 'Create the publication and the replication slot. Publication, replication slot.'
    },
    { url: connector, title: 'Postgres', text: 'Create the publication, then the slot.' }
  ])
  const first = async (question: string) => (await search({ DB: pages }, question))[0].url
  assert.equal(await first('publication replication slot'), connector)
  assert.equal(await first('publication replication slot from PostgreSQL'), connector)
  assert.equal(await first('publication replication slot from Postgres to Snowflake'), pair)
})

test('counts the "X to Y" pages of one source as one page, and ranks an issue below the docs', async () => {
  const INTEGRATIONS = `${DOCS}/integrations`
  const text = (n: number) => `Create the publication and the replication slot, variant ${n}.`
  const pairs = testDb([
    ...['iceberg', 'snowflake', 'redshift', 'duckdb'].map((engine, n) => ({
      url: `${INTEGRATIONS}/postgres-to-${engine}/#prepare`,
      title: `Postgres to ${engine}`,
      text: text(n)
    })),
    { url: `${INTEGRATIONS}/sql-server-to-iceberg/#prepare`, title: 'SQL Server', text: text(9) },
    {
      url: 'https://github.com/datazip-inc/olake-go/issues/7',
      title: 'olake-go issue #7 (closed): publication and replication slot',
      text: 'The publication and the replication slot: publication, replication slot.'
    },
    {
      url: `${DOCS}/postgres/#cdc`,
      title: 'Postgres',
      text: 'A publication and a replication slot.'
    }
  ])
  const urls = (await search({ DB: pairs }, 'publication replication slot', { perPage: 2 })).map(
    (hit) => hit.url
  )
  assert.equal(urls.filter((url) => url.includes('/postgres-to-')).length, 2)
  assert.ok(urls.includes(`${INTEGRATIONS}/sql-server-to-iceberg/#prepare`), 'another source')
  const issue = urls.indexOf('https://github.com/datazip-inc/olake-go/issues/7')
  assert.ok(issue > urls.indexOf(`${DOCS}/postgres/#cdc`), 'the issue matches better, the docs win')
  const even = await search({ DB: pairs }, 'publication replication slot', { issueWeight: 2 })
  assert.equal(even[0].url, 'https://github.com/datazip-inc/olake-go/issues/7')
})

test('adds source code after the docs, and never in place of them', async () => {
  const code = (n: number) => ({
    url: `https://github.com/datazip-inc/olake-go/blob/HEAD/drivers/pg/slot${n}.go#L${n}`,
    title: `olake-go source code / drivers/pg/slot${n}.go > func advanceSlot${n}`,
    text: `advanceSlot${n} moves the replication slot. replication slot, replication slot ${n}.`
  })
  const both = testDb([
    ...Array.from({ length: 8 }, (_, n) => code(n + 1)),
    { url: `${DOCS}/postgres/#slots`, title: 'Postgres', text: 'A replication slot keeps WAL.' },
    { url: `${DOCS}/mysql/#binlog`, title: 'MySQL', text: 'The binlog.' },
    {
      url: 'https://github.com/datazip-inc/olake-fusion/blob/HEAD/ams/src/README.md#queue',
      title: 'olake-fusion source code / ams/src/README.md > Queue',
      text: 'The binlog queue hands out tasks.'
    }
  ])
  const urls = async (question: string, options = {}) =>
    (await search({ DB: both }, question, options)).map((hit) => hit.url)
  const found = await urls('replication slot')
  assert.equal(found[0], `${DOCS}/postgres/#slots`, 'the docs first, however well the code matches')
  assert.equal(found.length, 4, 'and at most three sections of code')
  assert.ok(found.slice(1).every((url) => /#L\d+$/.test(url)))
  assert.deepEqual(await urls('replication slot', { limit: 1, codeLimit: 1 }), [
    `${DOCS}/postgres/#slots`,
    code(1).url
  ])
  assert.deepEqual(await urls('advanceSlot3'), [code(3).url], 'found when the docs are silent')
  assert.deepEqual(await urls('replication slot', { codeLimit: 0 }), [`${DOCS}/postgres/#slots`])
  assert.deepEqual(await urls('binlog', { codeLimit: 0 }), [`${DOCS}/mysql/#binlog`])
  assert.equal(
    (await urls('binlog')).at(-1),
    'https://github.com/datazip-inc/olake-fusion/blob/HEAD/ams/src/README.md#queue'
  )
})

const along = (axis: number) => Int8Array.from({ length: DIMS }, (_, k) => (k === axis ? 127 : 0))
const ai = (axis: number) =>
  ({
    run: async () => ({ data: [Array.from(along(axis), (value) => value / 127)] })
  }) as unknown as Ai
const vectorsOf = (axes: number[]) => {
  const vectors = new Int8Array(axes.length * DIMS)
  axes.forEach((axis, i) => vectors.set(along(axis), i * DIMS))
  return vectors
}
const PAGES = [
  { url: `${DOCS}/mysql/`, title: 'MySQL', text: 'Enable the binlog with row format.' },
  { url: `${DOCS}/slots/`, title: 'Slots', text: 'A slot keeps WAL until it is read.' },
  { url: `${DOCS}/kafka/`, title: 'Kafka', text: 'Topics are read as streams.' }
]

test('adds the chunks closest in meaning to the ones that match by keyword', async () => {
  const withVectors = testDb(PAGES, vectorsOf([0, 1, 2]))
  withVectors.sqlite.exec('UPDATE index_info SET built = 101')
  const urls = async (AI?: Ai) =>
    (await search({ DB: withVectors, AI }, 'how do I enable the binlog?')).map((hit) => hit.url)
  assert.deepEqual(await urls(), [`${DOCS}/mysql/`], 'by keyword alone')
  assert.deepEqual(await urls(ai(2)), [`${DOCS}/mysql/`, `${DOCS}/kafka/`, `${DOCS}/slots/`])
  assert.equal((await urls(ai(0)))[0], `${DOCS}/mysql/`)
})

test('searches a question that has no words for the keyword search by meaning', async () => {
  const withVectors = testDb(PAGES, vectorsOf([0, 1, 2]))
  withVectors.sqlite.exec('UPDATE index_info SET built = 151')
  const hindi = 'काफ्का टॉपिक कैसे पढ़ें?'
  assert.equal(toQuery(hindi), '')
  assert.deepEqual(await search({ DB: withVectors }, hindi), [], 'no meaning search: nothing')
  assert.equal((await search({ DB: withVectors, AI: ai(2) }, hindi))[0].url, `${DOCS}/kafka/`)
})

test('reads the vectors again when the index has been replaced', async () => {
  const replaced = testDb(PAGES, vectorsOf([0, 1, 2]))
  replaced.sqlite.exec('UPDATE index_info SET built = 201')
  const second = async () => (await search({ DB: replaced, AI: ai(2) }, 'binlog'))[1].url
  assert.equal(await second(), `${DOCS}/kafka/`)
  const data = Buffer.from(vectorsOf([0, 2, 1]).buffer).toString('base64')
  replaced.sqlite.exec(`UPDATE vectors SET data = '${data}'; UPDATE index_info SET built = 202`)
  assert.equal(await second(), `${DOCS}/slots/`)
})

test('searches by keyword alone when the index has no vectors or Workers AI fails', async () => {
  const noVectors = testDb(PAGES)
  noVectors.sqlite.exec('UPDATE index_info SET built = 301')
  assert.deepEqual(
    (await search({ DB: noVectors, AI: ai(2) }, 'binlog')).map((hit) => hit.url),
    [`${DOCS}/mysql/`]
  )
  const logged = mock.method(console, 'error', () => {})
  const failing = { run: async () => Promise.reject(new Error('down')) } as unknown as Ai
  assert.deepEqual(
    (await search({ DB: noVectors, AI: failing }, 'binlog')).map((hit) => hit.url),
    [`${DOCS}/mysql/`]
  )
  assert.equal(logged.mock.callCount(), 1)
  mock.restoreAll()
})

test('adds pages of the site after the docs, and never in place of them', async () => {
  const mixed = testDb([
    {
      url: 'https://olake.io/',
      title: 'Benchmark',
      text: 'Benchmark, benchmark: the benchmark numbers.'
    },
    {
      url: `${DOCS}/benchmarks/`,
      title: 'Speed',
      text: 'The benchmark ran on 4 billion rows.'
    },
    { url: `${DOCS}/postgres/`, title: 'Postgres', text: 'Run the benchmark against Postgres.' },
    { url: 'https://olake.io/webinar/w-1/', title: 'Webinar', text: 'A webinar about Iceberg.' }
  ])
  const urls = async (question: string, options = {}) =>
    (await search({ DB: mixed }, question, options)).map((hit) => hit.url)
  const all = await urls('benchmark')
  assert.deepEqual(all.slice(0, 2).sort(), [`${DOCS}/benchmarks/`, `${DOCS}/postgres/`])
  assert.deepEqual(all.slice(2), ['https://olake.io/'])
  assert.deepEqual(await urls('benchmark', { limit: 1, pageChars: 0, blogWeight: 5 }), [
    all[0],
    'https://olake.io/'
  ])
  assert.deepEqual(await urls('benchmark', { siteLimit: 0 }), all.slice(0, 2))
  assert.deepEqual(await urls('webinar iceberg'), ['https://olake.io/webinar/w-1/'])
})

test('waits and searches again while a new index is being loaded', async () => {
  const pages = testDb(PAGES, vectorsOf([0, 1, 2]))
  pages.sqlite.exec('UPDATE index_info SET built = 401')
  const waits = shortWaits()
  const refusing = (times: number, only = '') =>
    loading(pages, (sql) => sql.includes(only) && times-- > 0)
  const urls = async (DB: D1Database, AI?: Ai) =>
    (await search({ DB, AI }, 'binlog')).map((hit) => hit.url)
  assert.deepEqual(await urls(refusing(2)), [`${DOCS}/mysql/`])
  assert.equal(waits(), 2)
  assert.deepEqual(
    await urls(refusing(1, 'vectors'), ai(2)),
    [`${DOCS}/mysql/`, `${DOCS}/kafka/`, `${DOCS}/slots/`],
    'the search by meaning is not dropped'
  )
  await assert.rejects(urls(refusing(Infinity)), /long-running import/, 'it gives up in the end')
  const before = waits()
  const broken = {
    prepare: () => {
      throw new Error('no such table: chunks')
    }
  } as unknown as D1Database
  await assert.rejects(urls(broken), /no such table/)
  assert.equal(waits(), before, 'any other error is not waited for')
  mock.restoreAll()
})
