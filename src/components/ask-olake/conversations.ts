export type Source = { url: string; title: string; kind?: string }

export type Turn = {
  question: string
  answer: string
  sources: Source[]
  id: string | null
  proof: string | null
  uncertain: boolean
  stopped: boolean
  vote: 1 | -1 | null
}

export type Memory = { summary: string; summaryProof: string; summarized: number }
export type Conversation = Memory & { id: string; updated: number; turns: Turn[] }

const CONVERSATIONS_KEY = 'ask-olake-conversations'

const isTurn = (turn: any) => typeof turn?.question === 'string' && typeof turn?.answer === 'string'

const readTurn = (turn: any): Turn => ({
  question: turn.question,
  answer: turn.answer,
  sources: Array.isArray(turn.sources)
    ? turn.sources.filter((source: any) => typeof source?.url === 'string')
    : [],
  id: typeof turn.id === 'string' ? turn.id : null,
  proof: typeof turn.proof === 'string' ? turn.proof : null,
  uncertain: Boolean(turn.uncertain),
  stopped: Boolean(turn.stopped),
  vote: turn.vote === 1 || turn.vote === -1 ? turn.vote : null
})

function readConversations(saved: unknown): Conversation[] {
  if (!Array.isArray(saved)) return []
  return saved
    .filter((c) => typeof c?.id === 'string' && Array.isArray(c.turns))
    .map((c) => ({
      id: c.id,
      updated: Number(c.updated) || 0,
      turns: c.turns.filter(isTurn).map(readTurn),
      summary: String(c.summary || ''),
      summaryProof: String(c.summaryProof || ''),
      summarized: Number(c.summarized) || 0
    }))
    .filter((c) => c.turns.length)
}

export function loadConversations(): Conversation[] {
  try {
    return readConversations(JSON.parse(localStorage.getItem(CONVERSATIONS_KEY) || '[]'))
  } catch {
    return []
  }
}

export function storeConversations(conversations: Conversation[]): void {
  try {
    localStorage.setItem(CONVERSATIONS_KEY, JSON.stringify(conversations))
  } catch {}
}
