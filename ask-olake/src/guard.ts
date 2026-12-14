import { spentToday } from './log.ts'
import { whenReady } from './ready.ts'

export type Env = {
  DB: D1Database
  RATE_LIMIT: RateLimit
  AI?: Ai
  ALLOWED_ORIGINS: string
  DAILY_BUDGET_USD: string
  OPENROUTER_API_KEY: string
  TURNSTILE_SECRET?: string
  ADMIN_TOKEN?: string
  SLACK_SIGNING_SECRET?: string
  SLACK_BOT_TOKEN?: string
}

export const MAX_QUESTION_CHARS = 4000
const MAX_BODY_BYTES = 100_000

export async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('Content-Length')) > MAX_BODY_BYTES) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  for (let size = 0; ;) {
    const { value, done } = await reader.read()
    if (done) return text + decoder.decode()
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
}

export function parse(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

const LIMITS = [
  { questions: 10, period: 'minute', seconds: 60 },
  { questions: 50, period: 'hour', seconds: 3600 },
  { questions: 500, period: 'day', seconds: 86_400 },
  { questions: 1000, period: 'week', seconds: 604_800 }
]
const within = ({ seconds }: { seconds: number }) => `at > unixepoch() - ${seconds}`

export function network(address: string): string {
  const v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(address)
  if (v4) return v4[1]
  if (!address.includes(':')) return address
  const [head, tail] = address.toLowerCase().split('::')
  const groups = head.split(':').filter(Boolean)
  const rest = tail?.split(':').filter(Boolean) ?? []
  while (tail !== undefined && groups.length + rest.length < 8) groups.push('0')
  return [...groups, ...rest]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')
}

async function nameOf(who: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(who))
  return [...new Uint8Array(hash).subarray(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

async function overLimit(db: D1Database, who: string): Promise<(typeof LIMITS)[number] | null> {
  const name = await nameOf(who)
  const room = LIMITS.map(
    (limit) =>
      `(SELECT count(*) FROM asked WHERE who = ?1 AND ${within(limit)}) < ${limit.questions}`
  )
  const counted = await db
    .prepare(
      `INSERT INTO asked (who, at) SELECT ?1, unixepoch() WHERE ${room.join(' AND ')} RETURNING 1`
    )
    .bind(name)
    .first()
  if (counted) return null
  const asked = await db
    .prepare(
      `SELECT ${LIMITS.map((limit, i) => `sum(${within(limit)}) AS n${i}`).join(', ')}
       FROM asked WHERE who = ?1 AND ${within(LIMITS[LIMITS.length - 1])}`
    )
    .bind(name)
    .first<Record<string, number>>()
  return LIMITS.findLast((limit, i) => (asked?.[`n${i}`] ?? 0) >= limit.questions) ?? LIMITS[0]
}

export async function whyNot(env: Env, who: string): Promise<string | null> {
  if (!(await env.RATE_LIMIT.limit({ key: who })).success)
    return 'You are asking faster than I can answer. Please wait a minute and try again.'
  if ((await spentToday(env.DB)) >= Number(env.DAILY_BUDGET_USD))
    return 'AskOlake has answered all it can for today. Please come back tomorrow.'
  const limit = await whenReady(() => overLimit(env.DB, who)).catch((error) => {
    console.error('could not count the question:', error)
    return null
  })
  return limit
    ? `You have reached the limit of ${limit.questions} questions per ${limit.period}. Please try again later.`
    : null
}
