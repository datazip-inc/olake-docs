import { loading, whenReady } from './ready.ts'

export type Hit = { url: string; title: string; text: string; score: number }

export type Options = {
  limit: number
  titleWeight: number
  perPage: number
  pageChars: number
  partChars: number
  blogWeight: number
  lowWeight: number
  repoWeight: number
  issueWeight: number
  pairWeight: number
  codeLimit: number
  siteLimit: number
  overview: boolean
}
export const DEFAULTS: Options = {
  limit: 12,
  titleWeight: 3,
  perPage: 3,
  pageChars: 12000,
  partChars: 4000,
  blogWeight: 0.6,
  lowWeight: 0.5,
  repoWeight: 0.8,
  issueWeight: 0.6,
  pairWeight: 0.7,
  codeLimit: 3,
  siteLimit: 3,
  overview: true
}

export const EMBEDDING_MODEL = '@cf/qwen/qwen3-embedding-0.6b'
export const DIMS = 384
const RANK_OFFSET = 60
const EMBED_TIMEOUT_MS = 3000
const PAGE_SPAN = 20
const PART_SPAN = 2
const PART = / \(part \d+\)$/

const STOPWORDS = new Set(
  (
    'a about an and are as at be but by can do does for from how i if in is it its my of on or our so that the their then there this to was we what when where which who why will with you your olake ' +
    'please tell me give explain answer describe briefly brief short shortly sentence sentences words'
  ).split(' ')
)

const NAMES = [
  ['postgres', 'postgresql'],
  ['mongo', 'mongodb'],
  ['k8s', 'kubernetes'],
  ['aws', 'amazon']
]
const ALIASES = new Map(
  NAMES.flatMap(([short, long]) => [
    [short, long],
    [long, short]
  ])
)

export function toQuery(question: string): string {
  const words = question.toLowerCase().match(/[a-z0-9][a-z0-9_.-]*[a-z0-9]|[a-z0-9]/g) ?? []
  const topic = words.filter((word) => !STOPWORDS.has(word))
  if (!topic.length && words.some((word) => word === 'olake'))
    return 'title : ("olake" AND "overview")'
  const terms = (topic.length ? topic : words).flatMap((word) => [word, ALIASES.get(word) ?? word])
  return [...new Set(terms)].map((term) => `"${term}"`).join(' OR ')
}

type Row = { id: number; url: string; title: string; text: string }

let loaded: { built: number; vectors: Int8Array } | undefined

async function chunkVectors(db: D1Database, built: number): Promise<Int8Array> {
  if (loaded?.built !== built) {
    const { results } = await db
      .prepare('SELECT data FROM vectors ORDER BY first_id')
      .all<{ data: string }>()
    const parts = results.map((row) => atob(row.data))
    const vectors = new Int8Array(parts.reduce((sum, part) => sum + part.length, 0))
    let at = 0
    for (const part of parts)
      for (let i = 0; i < part.length; i++) vectors[at++] = part.charCodeAt(i)
    loaded = { built, vectors }
  }
  return loaded.vectors
}

async function nearest(
  env: { DB: D1Database; AI?: Ai },
  question: string,
  count: number,
  built: number
): Promise<number[]> {
  if (!env.AI) return []
  const tooLate = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('timed out')), EMBED_TIMEOUT_MS)
  )
  const embedded = env.AI.run(EMBEDDING_MODEL, { queries: [question] }) as Promise<{
    data: number[][]
  }>
  const [vectors, reply] = await Promise.race([
    Promise.all([chunkVectors(env.DB, built), embedded]),
    tooLate
  ])
  const query = reply.data[0]
  const scores = new Float32Array(vectors.length / DIMS)
  for (let i = 0; i < scores.length; i++) {
    let dot = 0
    for (let k = 0, at = i * DIMS; k < DIMS; k++) dot += vectors[at + k] * query[k]
    scores[i] = dot
  }
  return Array.from(scores.keys())
    .sort((a, b) => scores[b] - scores[a])
    .slice(0, count)
    .map((i) => i + 1)
}

const DOCS = 'https://olake.io/docs/'
export const OVERVIEW = [`${DOCS}#supported-sources`, `${DOCS}#destinations`]
const BLOG = 'https://olake.io/blog/'
const LOW = /^https:\/\/olake\.io\/(?:docs\/runbooks|compare|learn)\//
export const priority = (url: string) =>
  LOW.test(url) ? 2 : url.startsWith(DOCS) ? 0 : url.startsWith(BLOG) ? 1 : 3
export const PAIR_PAGE = /^https:\/\/olake\.io\/docs\/integrations\/[a-z0-9-]+?-to-/
const ABOUT =
  /^https:\/\/olake\.io\/docs\/(?:integrations\/([a-z0-9-]+?)-to-([a-z0-9-]+)|connectors\/[a-z0-9]+\/setup\/(aurora|azure|gcp|rds))\//
const CALLED: Record<string, string> = {
  'postgres': 'postgres(?:ql)?',
  'mongodb': 'mongo(?:db)?',
  'sql-server': 'sql server|mssql',
  'mssql': 'sql server|mssql',
  'mysql': 'mysql|mariadb',
  'gcp': 'gcp|google|cloud sql',
  'aistor': 'aistor|minio'
}
const mentions = (system: string, question: string) =>
  new RegExp(`\\b(?:${CALLED[system] ?? system})\\b`, 'i').test(question)
export const named = (url: string, question: string) =>
  (ABOUT.exec(url)?.slice(1) ?? []).every((system) => !system || mentions(system, question))
const SOURCE = /^https:\/\/olake\.io\/docs\/connectors\/([a-z0-9]+)\//
const asked = (url: string, question: string) => {
  const source = SOURCE.exec(url)?.[1]
  return named(url, question) && (!source || mentions(source, question))
}
const ISSUE = /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\//
export const CODE = / source code \/ /
const pageOf = (url: string) => PAIR_PAGE.exec(url)?.[0] ?? url.split('#')[0]

export async function search(
  env: { DB: D1Database; AI?: Ai },
  question: string,
  options: Partial<Options> = {}
): Promise<Hit[]> {
  return whenReady(() => find(env, question, options))
}

async function find(
  env: { DB: D1Database; AI?: Ai },
  question: string,
  options: Partial<Options>
): Promise<Hit[]> {
  const {
    limit,
    titleWeight,
    perPage,
    pageChars,
    partChars,
    blogWeight,
    lowWeight,
    repoWeight,
    issueWeight,
    pairWeight,
    codeLimit,
    siteLimit,
    overview
  } = { ...DEFAULTS, ...options }
  const query = toQuery(question)
  if (!query && !env.AI) return []
  const pool = limit * 10
  const info = await env.DB.prepare('SELECT * FROM index_info').first<{
    built: number
    code_from?: number
    site_from?: number
    overview?: string
  }>()
  const isCode = (id: number) => id >= (info?.code_from ?? Infinity)
  const isSite = (id: number) => !isCode(id) && id >= (info?.site_from ?? Infinity)
  const isDoc = (id: number) => !isCode(id) && !isSite(id)
  const sitePages = Math.max(0, (info?.code_from ?? 0) - (info?.site_from ?? Infinity))
  const matching = async (): Promise<number[]> => {
    if (!query) return []
    const { results } = await env.DB.prepare(
      `SELECT rowid AS id FROM chunks_fts
       WHERE chunks_fts MATCH ?2 ORDER BY bm25(chunks_fts, ?1, 1.0) LIMIT ?3`
    )
      .bind(titleWeight, query, pool * 5)
      .all<{ id: number }>()
    return results.map((row) => row.id)
  }
  const [together, nearAll] = await Promise.all([
    matching(),
    nearest(env, question, pool + sitePages, info?.built ?? 0).catch((error) => {
      if (loading(error)) throw error
      console.error(`meaning search failed: ${error}`)
      return []
    })
  ])
  const near = nearAll.filter((id) => !isSite(id)).slice(0, pool)
  const keyword = together.filter(isDoc).slice(0, pool)
  const merged = (rankings: number[][]) => {
    const scores = new Map<number, number>()
    for (const ranking of rankings)
      ranking.forEach((id, rank) =>
        scores.set(id, (scores.get(id) ?? 0) + 1 / (RANK_OFFSET + rank + 1))
      )
    return scores
  }
  const docs = merged([keyword, near.filter(isDoc)])
  const best = (keywords: number[], vectors: number[]) =>
    [...merged([keywords.slice(0, limit * 3), vectors])].sort((a, b) => b[1] - a[1]).slice(0, limit)
  const codeScores = new Map(
    codeLimit
      ? best(
          together.filter((id) => !isSite(id)),
          near
        ).filter(([id]) => isCode(id))
      : []
  )
  const siteScores = new Map(siteLimit ? best(together, nearAll).filter(([id]) => isSite(id)) : [])

  const rows = new Map<number, Row>()
  const pinned: number[] = overview ? JSON.parse(info?.overview ?? '[]') : []
  const wanted = [...docs.keys(), ...codeScores.keys(), ...siteScores.keys(), ...pinned]
  if (wanted.length) {
    const { results } = await env.DB.prepare(
      'SELECT id, url, title, text FROM chunks WHERE id IN (SELECT value FROM json_each(?1))'
    )
      .bind(JSON.stringify(wanted))
      .all<Row>()
    for (const row of results) rows.set(row.id, row)
  }

  const ids = new Map<Hit, number>()
  const hits = [...docs].flatMap(([id, score]): Hit[] => {
    const row = rows.get(id)
    if (!row) return []
    const { url, title, text } = row
    const weight = ISSUE.test(url)
      ? issueWeight
      : url.startsWith('https://github.com/')
        ? repoWeight
        : PAIR_PAGE.test(url) && !named(url, question)
          ? pairWeight
          : LOW.test(url)
            ? lowWeight
            : url.startsWith(DOCS)
              ? 1
              : blogWeight
    const hit = { url, title, text, score: score * weight }
    ids.set(hit, id)
    return [hit]
  })
  hits.sort((a, b) => b.score - a.score)

  const extra = (scores: Map<number, number>) =>
    [...scores].flatMap(([id, score]): Hit[] => {
      const row = rows.get(id)
      return row ? [{ url: row.url, title: row.title, text: row.text, score }] : []
    })
  const code = extra(codeScores)
  const site = extra(siteScores)

  const texts = new Set<string>()
  const pages = new Map<string, number>()
  const distinct = (hit: Hit) => {
    const page = pageOf(hit.url)
    const count = pages.get(page) ?? 0
    if (texts.has(hit.text) || count >= perPage) return false
    texts.add(hit.text)
    pages.set(page, count + 1)
    return true
  }
  const picked = hits.filter(distinct).slice(0, limit)
  const scores = new Map(hits.map((hit) => [ids.get(hit), hit.score]))
  const score = (row: Row) => scores.get(row.id) ?? 0
  const seen = new Set(picked.map((hit) => hit.text))
  const filler = (chars: number) => {
    let room = chars
    return (row: Row) => {
      if (seen.has(row.text) || row.text.length > room) return false
      seen.add(row.text)
      room -= row.text.length
      return true
    }
  }
  const asHits = (found: Row[]) =>
    found
      .sort((a, b) => a.id - b.id)
      .map((row) => ({ url: row.url, title: row.title, text: row.text, score: score(row) }))

  const parts: Row[] = []
  if (picked.length && partChars) {
    const around = picked.flatMap((hit) => {
      const id = ids.get(hit) ?? 0
      return Array.from({ length: PART_SPAN * 2 + 1 }, (_, i) => id - PART_SPAN + i)
    })
    const { results } = await env.DB.prepare(
      'SELECT id, url, title, text FROM chunks WHERE id IN (SELECT value FROM json_each(?1))'
    )
      .bind(JSON.stringify(around))
      .all<Row>()
    const nearby = new Map(results.map((row) => [row.id, row]))
    const section = ({ url, title }: { url: string; title: string }) =>
      `${url}\n${title.replace(PART, '')}`
    const fits = filler(partChars)
    for (const hit of picked) {
      const id = ids.get(hit) ?? 0
      for (const step of [1, -1])
        for (let at = id + step; Math.abs(at - id) <= PART_SPAN; at += step) {
          const row = nearby.get(at)
          if (!row || section(row) !== section(hit)) break
          if (fits(row)) parts.push(row)
        }
    }
  }

  const top = picked.find((hit) => !priority(hit.url)) ?? picked[0]
  const rest: Row[] = []
  if (top && pageChars && asked(top.url, question)) {
    const page = top.url.split('#')[0]
    const onPage = ({ url }: { url: string }) => url.split('#')[0] === page
    const found = picked.filter(onPage).map((hit) => ids.get(hit) ?? 0)
    const { results } = await env.DB.prepare(
      'SELECT id, url, title, text FROM chunks WHERE id BETWEEN ?1 AND ?2'
    )
      .bind(Math.min(...found) - PAGE_SPAN, Math.max(...found) + PAGE_SPAN)
      .all<Row>()
    const away = (row: Row) => Math.min(...found.map((id) => Math.abs(id - row.id)))
    rest.push(
      ...results
        .filter(onPage)
        .sort((a, b) => score(b) - score(a) || away(a) - away(b))
        .filter(filler(pageChars))
    )
  }
  return [
    ...picked,
    ...asHits(parts),
    ...asHits(rest),
    ...site.filter(distinct).slice(0, siteLimit),
    ...code.filter(distinct).slice(0, codeLimit),
    ...asHits(pinned.flatMap((id) => rows.get(id) ?? []).filter((row) => !seen.has(row.text)))
  ]
}
