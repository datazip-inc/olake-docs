// Builds the index: every page of the built site, and the docs and code of the repositories, cut into
// chunks and written as one SQL file that fills the database.
//
//   npm run build && npm run ask-olake:index
//
// With CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN set, the chunks are also embedded for
// meaning search. Without them the index is built for keyword search only.
// With GITHUB_TOKEN set, the issues of the code repositories are read from GitHub and indexed.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CODE, DIMS } from '../src/search.ts'
import { chunkSections, type Chunk } from './chunk.ts'
import { embedChunks } from './embed.ts'
import { parsePage } from './html.ts'
import { readIssues } from './issues.ts'
import { readRepo } from './repos.ts'

const ASK_OLAKE = join(import.meta.dirname, '..')
const SITE_BUILD = join(ASK_OLAKE, '../build')
// The code repositories, checked out next to olake-docs, each with the folders to leave out.
const REPOS: Record<string, string[]> = {
  'olake-go': [],
  'olake-ui': [],
  'olake-helm': [],
  // Its integration tests are a module of their own, not a `test` folder.
  'olake-fusion': ['integration-tests']
}

/** The chunks of every page under a build folder of the site. */
export function siteChunks(buildDir: string): Chunk[] {
  const files = readdirSync(buildDir, { recursive: true, encoding: 'utf8' })
  const pages = files.filter((file) => file.endsWith('index.html')).sort()
  return chunkSections(
    pages.flatMap((file) => parsePage(readFileSync(join(buildDir, file), 'utf8')))
  )
}

/**
 * One chunk per product that names its latest release, from the release-notes pages
 * (/docs/release/<product>/v1.2.0/). No page says which release is the latest, so without this
 * the bot cannot answer that question.
 */
export function latestReleases(chunks: Chunk[]): Chunk[] {
  const latest = new Map<string, { version: number[]; pageUrl: string }>()
  for (const { pageUrl, title } of chunks) {
    const match = /\/docs\/release\/([\w-]+)\/(?:v[\d.]+-)?v(\d+)\.(\d+)\.(\d+)\/$/.exec(pageUrl)
    if (!match) continue
    // A page holds several releases and its address names the first. Its title names them all:
    // "OLake Go (v1.2.0 - v1.2.3)".
    const named = title.split(' > ')[0].matchAll(/\bv(\d+)\.(\d+)\.(\d+)\b/g)
    for (const numbers of [match.slice(2), ...Array.from(named, (name) => name.slice(1))]) {
      const version = numbers.map(Number)
      const best = latest.get(match[1])?.version ?? [-1]
      // The first number that differs decides which version is newer.
      const at = version.findIndex((n, i) => n !== best[i])
      if (at >= 0 && version[at] > best[at]) latest.set(match[1], { version, pageUrl })
    }
  }
  return [...latest].map(([product, { version, pageUrl }]) => ({
    url: pageUrl,
    pageUrl,
    title: `Release notes / Latest ${product} release`,
    text: `The latest OLake ${product} release with release notes on olake.io is v${version.join('.')}. Its release notes are at ${pageUrl}`
  }))
}

// A SQL statement may be 100 KB long in D1. This many vectors, as base64, stay under that.
const VECTORS_PER_ROW = 150

/**
 * The SQL that replaces the index with these chunks. `schema` is the content of schema.sql, and
 * `vectors` what embedChunks returned for the chunks. The chunks of source code are written last,
 * whatever their place in `chunks`: the search knows them by their id.
 */
export function toSql(
  chunks: Chunk[],
  schema: string,
  vectors: Int8Array = new Int8Array()
): string {
  const quote = (text: string) => `'${text.replaceAll("'", "''")}'`
  const isCode = (i: number) => CODE.test(chunks[i].title)
  const all = chunks.map((_, i) => i)
  const order = [...all.filter((i) => !isCode(i)), ...all.filter(isCode)]
  const rows = order.map((i, at) => {
    const { url, title, text } = chunks[i]
    return `INSERT INTO chunks (id, url, title, text) VALUES (${at + 1}, ${quote(url)}, ${quote(title)}, ${quote(text)});`
  })
  const ordered = new Int8Array(vectors.length)
  if (vectors.length)
    order.forEach((i, at) => ordered.set(vectors.subarray(i * DIMS, (i + 1) * DIMS), at * DIMS))
  const bytes = Buffer.from(ordered.buffer)
  for (let first = 0; first * DIMS < bytes.length; first += VECTORS_PER_ROW) {
    const data = bytes.subarray(first * DIMS, (first + VECTORS_PER_ROW) * DIMS).toString('base64')
    rows.push(`INSERT INTO vectors (first_id, data) VALUES (${first + 1}, '${data}');`)
  }
  return [
    schema,
    ...rows,
    "INSERT INTO chunks_fts (chunks_fts) VALUES ('rebuild');",
    `INSERT INTO index_info (built, code_from) VALUES (unixepoch(), ${order.findIndex(isCode) + 1 || chunks.length + 1});`,
    ''
  ].join('\n')
}

if (import.meta.main) {
  const site = siteChunks(SITE_BUILD)
  const repos = Object.entries(REPOS).flatMap(([name, exclude]) =>
    chunkSections(readRepo(join(ASK_OLAKE, '../..', name), exclude))
  )
  const pages = (chunks: Chunk[]) => new Set(chunks.map((chunk) => chunk.pageUrl)).size
  console.log(`site: ${site.length} chunks from ${pages(site)} pages`)
  console.log(`repositories: ${repos.length} chunks from ${pages(repos)} files`)
  // Any GitHub token can read the issues of a public repository.
  const github = process.env.GITHUB_TOKEN
  const reports = github
    ? await Promise.all(Object.keys(REPOS).map((name) => readIssues(`datazip-inc/${name}`, github)))
    : []
  const issues = chunkSections(reports.flat())
  console.log(
    github ? `issues: ${issues.length} chunks from ${pages(issues)} issues` : 'issues: not read'
  )
  const chunks = [...site, ...latestReleases(site), ...repos, ...issues]
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env
  const out = join(ASK_OLAKE, '.wrangler/ingest')
  mkdirSync(out, { recursive: true })
  const vectors =
    account && token
      ? await embedChunks(chunks, account, token, join(out, 'vectors.json'))
      : undefined
  console.log(vectors ? 'embedded for meaning search' : 'not embedded: keyword search only')
  writeFileSync(
    join(out, 'index.sql'),
    toSql(chunks, readFileSync(join(ASK_OLAKE, 'schema.sql'), 'utf8'), vectors)
  )
}
