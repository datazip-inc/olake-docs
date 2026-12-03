// Who may ask, and how much: the limits that keep a public bot from running up a bill.

import { spentToday } from './log.ts'

export type Env = {
  DB: D1Database
  /** Cloudflare's counter of requests per visitor and minute. Its limit is set in wrangler.jsonc. */
  RATE_LIMIT: RateLimit
  /** Workers AI, for meaning search. Without it the search is by keyword only. */
  AI?: Ai
  /** The sites whose pages may call this API, separated by commas. */
  ALLOWED_ORIGINS: string
  /** The most the model calls of one day may cost, in US dollars. */
  DAILY_BUDGET_USD: string
  // Secrets: in .env.local for `wrangler dev`, set with `wrangler secret put` when deployed.
  OPENROUTER_API_KEY: string
  /** The secret key of the Turnstile captcha. Without it the website bot asks for no captcha. */
  TURNSTILE_SECRET?: string
  /** The password of the team's page of questions (/admin). Without it there is no such page. */
  ADMIN_TOKEN?: string
  /** The two Slack secrets are set only once the Slack app exists. */
  SLACK_SIGNING_SECRET?: string
  SLACK_BOT_TOKEN?: string
}

export const MAX_QUESTION_CHARS = 4000
// A request of the widget at its limits, and an event from Slack, are well under this.
const MAX_BODY_BYTES = 100_000

/**
 * The body of a request as text, or null when it is larger than any real request. The bytes are
 * counted as they arrive: a sender can leave out Content-Length, or lie in it.
 */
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

/** The text as JSON, or null when it is not JSON. */
export function parse(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// How many questions one visitor may ask. Each question is a row in the `asked` table (schema.sql).
const LIMITS = [
  { questions: 10, period: 'minute', seconds: 60 },
  { questions: 50, period: 'hour', seconds: 3600 },
  { questions: 500, period: 'day', seconds: 86_400 },
  { questions: 1000, period: 'week', seconds: 604_800 }
]
const within = ({ seconds }: { seconds: number }) => `at > unixepoch() - ${seconds}`

/**
 * The network of an address. A home or an office holds a whole /64 of IPv6 addresses and can ask
 * from a new one each time, so its first four groups stand for the visitor. IPv4 is kept as it is.
 */
export function network(address: string): string {
  // An IPv4 address, also when it is written inside an IPv6 one ("::ffff:203.0.113.7").
  const v4 = /(?:^|:)(\d+\.\d+\.\d+\.\d+)$/.exec(address)
  if (v4) return v4[1]
  if (!address.includes(':')) return address
  const [head, tail] = address.toLowerCase().split('::')
  const groups = head.split(':').filter(Boolean)
  // "::" stands for as many groups of zeros as the address is short of eight.
  const rest = tail?.split(':').filter(Boolean) ?? []
  while (tail !== undefined && groups.length + rest.length < 8) groups.push('0')
  return [...groups, ...rest]
    .slice(0, 4)
    .map((group) => group.replace(/^0+(?=.)/, ''))
    .join(':')
}

/** The name a visitor is counted under: a hash, so that no address is stored. */
async function nameOf(who: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(who))
  return [...new Uint8Array(hash).subarray(0, 16)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

/**
 * Counts this question, unless the visitor has asked as many as a limit allows: then the limit
 * reached is returned. One statement checks and counts, so questions sent at once cannot slip by.
 */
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
  // The longest period that is full says how long the wait is.
  return LIMITS.findLast((limit, i) => (asked?.[`n${i}`] ?? 0) >= limit.questions) ?? LIMITS[0]
}

/**
 * Why this visitor cannot ask right now, or null. `who` is the visitor's network, or the Slack
 * user. The day's budget is what stops a flood from many addresses from running up a bill.
 */
export async function whyNot(env: Env, who: string): Promise<string | null> {
  // Cloudflare's own counter is rough, but turns a flood away before it reaches the database.
  if (!(await env.RATE_LIMIT.limit({ key: who })).success)
    return 'You are asking faster than I can answer. Please wait a minute and try again.'
  if ((await spentToday(env.DB)) >= Number(env.DAILY_BUDGET_USD))
    return 'AskOlake has answered all it can for today. Please come back tomorrow.'
  const limit = await overLimit(env.DB, who).catch((error) => {
    // A database that cannot count must not stop the bot: the two checks above still hold.
    console.error('could not count the question:', error)
    return null
  })
  return limit
    ? `You have reached the limit of ${limit.questions} questions per ${limit.period}. Please try again later.`
    : null
}
