import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { CODE, DIMS, OVERVIEW } from '../src/search.ts'
import { chunkSections, type Chunk } from './chunk.ts'
import { embedChunks } from './embed.ts'
import { parsePage } from './html.ts'
import { readIssues } from './issues.ts'
import { readReleases } from './releases.ts'
import { readRepo } from './repos.ts'

const ASK_OLAKE = join(import.meta.dirname, '..')
const SITE_BUILD = join(ASK_OLAKE, '../build')
const REPOS: Record<string, string[]> = {
  'olake-go': [],
  'olake-ui': [],
  'olake-helm': [],
  'olake-fusion': ['integration-tests']
}

export function siteChunks(buildDir: string): Chunk[] {
  const files = readdirSync(buildDir, { recursive: true, encoding: 'utf8' })
  const pages = files.filter((file) => file.endsWith('index.html')).sort()
  return chunkSections(
    pages.flatMap((file) => parsePage(readFileSync(join(buildDir, file), 'utf8')))
  )
}

export function latestReleases(chunks: Chunk[]): Chunk[] {
  const latest = new Map<string, { version: number[]; pageUrl: string }>()
  for (const { pageUrl, title } of chunks) {
    const match = /\/docs\/release\/([\w-]+)\/(?:v[\d.]+-)?v(\d+)\.(\d+)\.(\d+)\/$/.exec(pageUrl)
    if (!match) continue
    const named = title.split(' > ')[0].matchAll(/\bv(\d+)\.(\d+)\.(\d+)\b/g)
    for (const numbers of [match.slice(2), ...Array.from(named, (name) => name.slice(1))]) {
      const version = numbers.map(Number)
      const best = latest.get(match[1])?.version ?? [-1]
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

const VECTORS_PER_ROW = 150
const NAME = /\b[A-Za-z][A-Za-z0-9]*[a-z0-9][A-Z][A-Za-z0-9]*\b|\b[A-Z]{2,}[a-z][A-Za-z0-9]*\b/g
const wordsOf = (name: string) =>
  name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .toLowerCase()
    .split(' ')
const nameWords = (text: string) =>
  [...new Set((text.match(NAME) ?? []).flatMap(wordsOf))].join(' ')
const SITE = /^https:\/\/olake\.io\/(?!(?:docs|blog|compare|learn|customer-stories)\/)/

export function toSql(
  chunks: Chunk[],
  schema: string,
  vectors: Int8Array = new Int8Array()
): string {
  const quote = (text: string) => `'${text.replaceAll("'", "''")}'`
  const isCode = (i: number) => CODE.test(chunks[i].title)
  const isSite = (i: number) => SITE.test(chunks[i].url)
  const all = chunks.map((_, i) => i)
  const order = [
    ...all.filter((i) => !isCode(i) && !isSite(i)),
    ...all.filter(isSite),
    ...all.filter(isCode)
  ]
  const codeFrom = order.findIndex(isCode) + 1 || chunks.length + 1
  const overview = order.flatMap((i, at) => (OVERVIEW.includes(chunks[i].url) ? [at + 1] : []))
  const rows = order.map((i, at) => {
    const { url, title, text } = chunks[i]
    const terms = isCode(i) ? nameWords(text) : ''
    return `INSERT INTO chunks (id, url, title, text, terms) VALUES (${at + 1}, ${quote(url)}, ${quote(title)}, ${quote(text)}, ${quote(terms)});`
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
    `INSERT INTO index_info (built, code_from, site_from, overview) VALUES (unixepoch(), ${codeFrom}, ${order.findIndex(isSite) + 1 || codeFrom}, '${JSON.stringify(overview)}');`,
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
  const github = process.env.GITHUB_TOKEN
  const reports = github
    ? await Promise.all(Object.keys(REPOS).map((name) => readIssues(`datazip-inc/${name}`, github)))
    : []
  const issues = chunkSections([
    ...reports.flat(),
    ...(github ? await readReleases(Object.keys(REPOS), github) : [])
  ])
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
