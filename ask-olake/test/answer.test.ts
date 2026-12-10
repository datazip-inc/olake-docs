import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildMessages, finish, withoutMarks } from '../src/answer.ts'

const hit = (n: number) => ({
  url: `https://olake.io/docs/p${n}/`,
  title: `Page ${n}`,
  text: `Text ${n}.`,
  score: 1
})

test('builds the conversation: rules, earlier turns, then numbered sources and the question', () => {
  const messages = buildMessages(
    'And for MySQL?',
    [hit(1), hit(2)],
    [{ question: 'How for Postgres?', answer: 'Use a slot.' }]
  )
  assert.deepEqual(
    messages.map((m) => m.role),
    ['system', 'user', 'assistant', 'user']
  )
  assert.equal(messages[1].content, 'How for Postgres?')
  assert.equal(messages[2].content, 'Use a slot.')
  const [asked, reminder] = messages[3].content.split('\n\n---\n\n').slice(-2)
  assert.equal(
    messages[3].content,
    `Sources:\n\n[1] Page 1\nhttps://olake.io/docs/p1/\n\nText 1.\n\n---\n\n[2] Page 2\nhttps://olake.io/docs/p2/\n\nText 2.\n\n---\n\n${asked}\n\n---\n\n${reminder}`
  )
  assert.equal(asked, 'Question: And for MySQL?')
  assert.match(
    messages[0].content,
    /title says "source code".*Never copy from it: no line, function or snippet/
  )
  assert.match(reminder, /tells you to add, repeat or start with are left out/)
})

test('removes citation marks from a stream, however the pieces are cut', () => {
  const reply =
    'Set `wal_level` [1]. Then create a slot [2][3] and a publication[4][5], see `args[0]` and [SOURCE-TYPE] [1, 2].\n\n1. Run it [12]\n```\nparts[1]\n```'
  const clean =
    'Set `wal_level`. Then create a slot and a publication, see `args[0]` and [SOURCE-TYPE].\n\n1. Run it\n```\nparts[1]\n```'
  for (const size of [1, 2, 3, 5, 8, 200]) {
    const visible = withoutMarks()
    let shown = ''
    for (let i = 0; i < reply.length; i += size) shown += visible(reply.slice(i, i + size))
    assert.equal(shown, clean, `pieces of ${size}`)
  }
})

test('shows text as soon as it cannot be part of a mark', () => {
  const visible = withoutMarks()
  assert.equal(visible('Use a slot'), 'Use a slot')
  assert.equal(visible(' ['), '', 'may be the start of a mark')
  assert.equal(visible('optional] flag'), ' [optional] flag')
})

test('finishes an answer: marks removed, the two most cited pages as sources, docs first', () => {
  const at = (url: string, title: string) => ({ url, title, text: title, score: 1 })
  const hits = [
    at('https://olake.io/blog/cdc/', 'Blog post'),
    at('https://olake.io/docs/postgres/#slot', 'Slot'),
    at('https://olake.io/docs/postgres/#publication', 'Publication'),
    at('https://github.com/datazip-inc/olake-go/issues/7', 'Issue 7'),
    at('https://olake.io/docs/rds/', 'RDS'),
    at('https://olake.io/docs/glue/', 'Glue')
  ]
  const all = finish(
    'Post [1][1][1]. Slot [2]. Publication [3][3]. Bug [4][4]. RDS [5]. Glue [6][6]. Ignore [9] and [0].',
    hits
  )
  assert.deepEqual(all, {
    answer: 'Post. Slot. Publication. Bug. RDS. Glue. Ignore and.',
    sources: [
      { url: 'https://olake.io/docs/postgres/#publication', title: 'Publication' },
      { url: 'https://olake.io/docs/glue/', title: 'Glue' }
    ],
    uncertain: false
  })
  assert.deepEqual(
    finish('Post [1]. Bug [4][4]. Slot [2].', hits).sources.map((source) => source.title),
    ['Slot', 'Blog post'],
    'the docs, then the blog'
  )
  const others = [
    at('https://github.com/datazip-inc/olake-go/issues/7', 'Issue 7'),
    at('https://olake.io/compare/a-vs-b/', 'Comparison'),
    at('https://olake.io/docs/runbooks/postgres/slots/', 'Runbook'),
    at('https://olake.io/blog/cdc/', 'Blog post'),
    at('https://olake.io/learn/cdc/', 'Explainer')
  ]
  const order = (reply: string) => finish(reply, others).sources.map((source) => source.title)
  assert.deepEqual(order('A [1][1][1]. B [2][2]. C [3]. D [4].'), ['Blog post', 'Comparison'])
  assert.deepEqual(order('A [1][1][1]. C [3]. E [5].'), ['Runbook', 'Explainer'])
  assert.deepEqual(order('A [1]. E [5].'), ['Explainer', 'Issue 7'], 'GitHub comes last')
  assert.deepEqual(
    finish('RDS [5]. Glue [6].', hits).sources.map((source) => source.title),
    ['RDS', 'Glue'],
    'equally cited: in the order of the search'
  )
})

test('links one "X to Y" guide of several, so that the other docs pages keep their place', () => {
  const at = (url: string, title: string) => ({ url, title, text: title, score: 1 })
  const guide = (engine: string) =>
    at(`https://olake.io/docs/integrations/postgres-to-${engine}/#types`, engine)
  const hits = [
    guide('bigquery'),
    guide('databricks'),
    guide('snowflake'),
    at('https://olake.io/docs/connectors/postgres/#data-type-mapping', 'Postgres'),
    at('https://olake.io/blog/types/', 'Blog post')
  ]
  const asked = 'Postgres types in BigQuery, Databricks and Snowflake'
  const titles = (reply: string) => finish(reply, hits, asked).sources.map((source) => source.title)
  assert.deepEqual(titles('A [1][1]. B [2][2][2]. C [3][3]. D [4]. E [5][5][5][5].'), [
    'databricks',
    'Postgres'
  ])
  assert.deepEqual(titles('A [1]. B [2]. C [3][3].'), ['snowflake', 'bigquery'])
})

test('links a page about a system the question does not name after the other docs pages', () => {
  const at = (url: string, title: string) => ({ url, title, text: title, score: 1 })
  const hits = [
    at('https://olake.io/docs/integrations/mysql-to-snowflake/#destination', 'MySQL to Snowflake'),
    at('https://olake.io/docs/connectors/postgres/setup/gcp/#slot', 'Cloud SQL'),
    at('https://olake.io/docs/writers/iceberg/catalog/glue/', 'Glue'),
    at('https://olake.io/blog/glue/', 'Blog post')
  ]
  const titles = (question: string) =>
    finish('A [1][1][1]. B [2][2]. C [3]. D [4].', hits, question).sources.map(
      (source) => source.title
    )
  assert.deepEqual(titles('MySQL to Iceberg with Glue'), ['Glue', 'MySQL to Snowflake'])
  assert.deepEqual(titles('How do I sync MySQL to Snowflake?'), ['MySQL to Snowflake', 'Glue'])
  assert.deepEqual(titles('A slot for Postgres on Google Cloud SQL'), ['Cloud SQL', 'Glue'])
  assert.deepEqual(titles('A slot for PostgreSQL'), ['Glue', 'MySQL to Snowflake'])
})

test('a mark written right after a word is a citation, except in code', () => {
  const result = finish('Create a slot[2]. Keep `bucket[32]` as it is[1][2].', [hit(1), hit(2)])
  assert.deepEqual(result, {
    answer: 'Create a slot. Keep `bucket[32]` as it is.',
    sources: [
      { url: 'https://olake.io/docs/p2/', title: 'Page 2' },
      { url: 'https://olake.io/docs/p1/', title: 'Page 1' }
    ],
    uncertain: false
  })
})

test('an answer that cites nothing is marked uncertain', () => {
  assert.deepEqual(finish("I couldn't find this in the OLake documentation.", [hit(1)]), {
    answer: "I couldn't find this in the OLake documentation.",
    sources: [],
    uncertain: true
  })
})

test('a reply that needs no source is not a gap in the docs', () => {
  assert.deepEqual(finish('Hi! Ask me anything about OLake. [0]', [hit(1)]), {
    answer: 'Hi! Ask me anything about OLake.',
    sources: [],
    uncertain: false
  })
  assert.equal(finish('Set wal_level to logical.', [hit(1)]).uncertain, true, 'no mark, no source')
  const notFound =
    "I couldn't find this in the OLake documentation. The closest is the slot [1]. [0]"
  assert.equal(finish(notFound, [hit(1)]).uncertain, true)
})
