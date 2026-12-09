import { loading, whenReady } from './ready.ts'

export type Hit = { url: string; title: string; text: string; score: number }

export type Options = {
  limit: number
  titleWeight: number
  perPage: number
  bestPage: number
  blogWeight: number
  repoWeight: number
  issueWeight: number
  pairWeight: number
  codeLimit: number
  siteLimit: number
}
export const DEFAULTS: Options = {
  limit: 12,
  titleWeight: 3,
  perPage: 3,
  bestPage: 2,
  blogWeight: 0.6,
  repoWeight: 0.8,
  issueWeight: 0.6,
  pairWeight: 0.7,
  codeLimit: 3,
  siteLimit: 3
}

export const EMBEDDING_MODEL = '@cf/qwen/qwen3-embedding-0.6b'
export const DIMS = 384
const RANK_OFFSET = 60
const EMBED_TIMEOUT_MS = 3000

const STOPWORDS = new Set(
  (
    'a about an and are as at be but by can do does for from how i if in is it its my of on or our so that the their then there this to was we what when where which who why will with you your olake ' +
    'please tell me give explain answer describe briefly brief short shortly sentence sentences words'
  ).split(' ')
)

export function toQuery(question: string): string {
  const words = question.toLowerCase().match(/[a-z0-9][a-z0-9_.-]*[a-z0-9]|[a-z0-9]/g) ?? []
  const topic = words.filter((word) => !STOPWORDS.has(word))
  if (!topic.length && words.some((word) => word === 'olake'))
    return 'title : ("olake" AND "overview")'
  return [...new Set(topic.length ? topic : words)].map((term) => `"${term}"`).join(' OR ')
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

const PAIR_PAGE = /^https:\/\/olake\.io\/docs\/integrations\/[a-z0-9-]+?-to-/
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
    bestPage,
    blogWeight,
    repoWeight,
    issueWeight,
    pairWeight,
    codeLimit,
    siteLimit
  } = { ...DEFAULTS, ...options }
  const query = toQuery(question)
  if (!query && !env.AI) return []
  const pool = limit * 10
  const info = await env.DB.prepare('SELECT * FROM index_info').first<{
    built: number
    code_from?: number
    site_from?: number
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
  const wanted = [...docs.keys(), ...codeScores.keys(), ...siteScores.keys()]
  if (wanted.length) {
    const { results } = await env.DB.prepare(
      'SELECT id, url, title, text FROM chunks WHERE id IN (SELECT value FROM json_each(?1))'
    )
      .bind(JSON.stringify(wanted))
      .all<Row>()
    for (const row of results) rows.set(row.id, row)
  }

  const hits = [...docs].flatMap(([id, score]): Hit[] => {
    const row = rows.get(id)
    if (!row) return []
    const { url, title, text } = row
    const weight = ISSUE.test(url)
      ? issueWeight
      : url.startsWith('https://github.com/')
        ? repoWeight
        : PAIR_PAGE.test(url)
          ? pairWeight
          : url.startsWith('https://olake.io/docs/')
            ? 1
            : blogWeight
    return [{ url, title, text, score: score * weight }]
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
  const first = picked[0] && pageOf(picked[0].url)
  const seen = new Set(picked.map((hit) => hit.text))
  const more = hits
    .filter((hit) => pageOf(hit.url) === first && !seen.has(hit.text) && seen.add(hit.text))
    .slice(0, bestPage)
  return [
    ...picked,
    ...more,
    ...site.filter(distinct).slice(0, siteLimit),
    ...code.filter(distinct).slice(0, codeLimit)
  ]
}
