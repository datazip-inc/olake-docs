import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { DIMS, EMBEDDING_MODEL } from '../src/search.ts'
import type { Chunk } from './chunk.ts'

const BATCH = 32
const PARALLEL = 4
const ATTEMPTS = 4

export function compact(embedding: number[]): Int8Array {
  const head = embedding.slice(0, DIMS)
  const length = Math.hypot(...head) || 1
  return Int8Array.from(head, (value) => Math.round((value / length) * 127))
}

export async function embedChunks(
  chunks: Chunk[],
  account: string,
  token: string,
  cacheFile?: string
): Promise<Int8Array> {
  const url = `https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${EMBEDDING_MODEL}`
  async function embed(texts: string[]): Promise<number[][]> {
    for (let attempt = 1; ; attempt++) {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: texts }),
          signal: AbortSignal.timeout(60_000)
        })
        const reply = (await response.json()) as {
          result?: { data?: number[][] }
          errors?: unknown
        }
        const vectors = reply.result?.data
        if (vectors?.length !== texts.length)
          throw new Error(`Workers AI answered ${response.status}: ${JSON.stringify(reply.errors)}`)
        return vectors
      } catch (error) {
        if (attempt === ATTEMPTS) throw error
        await new Promise((resolve) => setTimeout(resolve, 2000 * attempt))
      }
    }
  }
  const texts = chunks.map((chunk) => `${chunk.title}\n\n${chunk.text}`)
  const known: Record<string, string> =
    cacheFile && existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, 'utf8')) : {}
  const keys = texts.map((text) =>
    createHash('sha256').update(`${EMBEDDING_MODEL}/${DIMS}\n${text}`).digest('base64')
  )
  const todo = [...new Set(keys.filter((key) => !known[key]))].map((key) => keys.indexOf(key))
  try {
    for (let from = 0; from < todo.length; from += BATCH * PARALLEL) {
      const starts = Array.from({ length: PARALLEL }, (_, i) => from + i * BATCH)
      await Promise.all(
        starts
          .filter((start) => start < todo.length)
          .map(async (start) => {
            const batch = todo.slice(start, start + BATCH)
            const vectors = await embed(batch.map((i) => texts[i]))
            vectors.forEach((vector, n) => {
              known[keys[batch[n]]] = Buffer.from(compact(vector).buffer).toString('base64')
            })
          })
      )
    }
  } catch (error) {
    if (cacheFile) writeFileSync(cacheFile, JSON.stringify(known))
    throw error
  }
  const out = new Int8Array(chunks.length * DIMS)
  keys.forEach((key, i) => out.set(new Int8Array(Buffer.from(known[key], 'base64')), i * DIMS))
  if (cacheFile) {
    const used = Object.fromEntries(keys.map((key) => [key, known[key]]))
    writeFileSync(cacheFile, JSON.stringify(used))
  }
  return out
}
