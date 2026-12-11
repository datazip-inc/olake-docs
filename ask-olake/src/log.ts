import type { Answer } from './answer.ts'
import { whenReady } from './ready.ts'

export type Entry = Answer & {
  id: string
  channel: 'web' | 'slack'
  question: string
  cost: number
}

export async function record(db: D1Database, entry: Entry): Promise<void> {
  await whenReady(() =>
    db
      .prepare(
        `INSERT INTO questions (id, at, channel, question, answer, sources, uncertain, cost)
       VALUES (?1, unixepoch(), ?2, ?3, ?4, ?5, ?6, ?7)`
      )
      .bind(
        entry.id,
        entry.channel,
        entry.question,
        entry.answer,
        JSON.stringify(entry.sources.map((source) => source.url)),
        entry.uncertain ? 1 : 0,
        entry.cost
      )
      .run()
  ).catch((error) => console.error('could not log the question:', error))
}

export async function spentToday(db: D1Database): Promise<number> {
  const row = await whenReady(() =>
    db
      .prepare(
        'SELECT coalesce(sum(cost), 0) AS cost FROM questions WHERE at >= unixepoch() - unixepoch() % 86400'
      )
      .first<{ cost: number }>()
  )
  return row?.cost ?? 0
}

export async function saveVote(
  db: D1Database,
  id: string,
  vote: 1 | -1,
  reason: string
): Promise<void> {
  await whenReady(() =>
    db
      .prepare('UPDATE questions SET vote = ?2, reason = ?3 WHERE id = ?1')
      .bind(id, vote, reason)
      .run()
  )
}
