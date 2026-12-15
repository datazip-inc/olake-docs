import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { forgetPass, getPass } from './captcha'
import {
  loadConversations,
  storeConversations,
  type Conversation,
  type Memory,
  type Turn
} from './conversations'
import { MAX_HISTORY_TURNS } from './limits'

type ServerEvent = { event: string; data: any }

const MAX_CONVERSATIONS = 20
const FALLBACK_ERROR = "Couldn't reach Ask OLake right now. Please try again in a moment."

function parseEvents(buffer: string): { events: ServerEvent[]; rest: string } {
  const blocks = buffer.split('\n\n')
  const rest = blocks.pop() ?? ''
  const events: ServerEvent[] = []
  for (const block of blocks) {
    const event = /^event: ?(.*)$/m.exec(block)?.[1]
    const data = /^data: ?(.*)$/m.exec(block)?.[1]
    if (!event || data === undefined) continue
    try {
      events.push({ event, data: JSON.parse(data) })
    } catch {}
  }
  return { events, rest }
}

const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

export function useAskOlake(
  apiUrl: string,
  captchaSiteKey: string,
  captchaHost: RefObject<HTMLElement | null>
) {
  const [conversations, setConversations] = useState(loadConversations)
  const [latest] = useState(() => conversations[0])
  const [turns, setTurns] = useState<Turn[]>(latest?.turns ?? [])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const id = useRef(latest?.id ?? newId())
  const memory = useRef<Memory>({
    summary: latest?.summary ?? '',
    summaryProof: latest?.summaryProof ?? '',
    summarized: latest?.summarized ?? 0
  })
  const request = useRef<AbortController | null>(null)

  useEffect(() => {
    if (isLoading) return
    const finished = turns.filter((turn) => turn.id)
    const stored = loadConversations()
    const saved = stored.find((c) => c.id === id.current)
    if (!finished.length && !saved) return
    const others = stored.filter((c) => c.id !== id.current)
    const grew = finished.length !== saved?.turns.length
    const mine: Conversation = {
      id: id.current,
      updated: grew || !saved ? Date.now() : saved.updated,
      turns: finished,
      ...memory.current
    }
    const list = !finished.length
      ? others
      : grew
        ? [mine, ...others].slice(0, MAX_CONVERSATIONS)
        : stored.map((c) => (c.id === id.current ? mine : c))
    storeConversations(list)
    setConversations(list)
  }, [turns, isLoading])

  const updateLast = useCallback(
    (change: (turn: Turn) => Turn) =>
      setTurns((shown) => shown.map((turn, i) => (i === shown.length - 1 ? change(turn) : turn))),
    []
  )

  const ask = useCallback(
    async (question: string) => {
      if (request.current) return
      const controller = new AbortController()
      request.current = controller
      const unsummarised = turns.filter((turn) => turn.id).slice(memory.current.summarized)
      const history = unsummarised
        .slice(-MAX_HISTORY_TURNS)
        .map(({ question, answer, proof }) => ({ question, answer, proof }))
      const skipped = unsummarised.length - history.length

      setError(null)
      setIsLoading(true)
      setTurns((shown) => [
        ...shown.filter(
          (turn, i) => i < shown.length - 1 || turn.id || turn.stopped || turn.answer
        ),
        {
          question,
          answer: '',
          sources: [],
          id: null,
          proof: null,
          uncertain: false,
          stopped: false,
          vote: null
        }
      ])

      try {
        const send = async () =>
          fetch(`${apiUrl}/ask`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              question,
              history,
              summary: memory.current.summary,
              summary_proof: memory.current.summaryProof,
              pass: await getPass(
                apiUrl,
                captchaSiteKey,
                () => captchaHost.current,
                controller.signal
              )
            }),
            signal: controller.signal
          })
        let response = await send()
        if (response.status === 401 && captchaSiteKey) {
          forgetPass()
          response = await send()
        }
        if (!response.ok || !response.body) {
          const body = await response.json().catch(() => null)
          throw new Error(body?.error?.message || FALLBACK_ERROR)
        }

        const reader = response.body.getReader()
        const decoder = new TextDecoder()
        let buffer = ''
        let finished = false
        while (!finished) {
          const { value, done } = await reader.read()
          if (done) break
          const parsed = parseEvents(buffer + decoder.decode(value, { stream: true }))
          buffer = parsed.rest
          for (const { event, data } of parsed.events) {
            if (event === 'delta') {
              updateLast((turn) => ({ ...turn, answer: turn.answer + data }))
            } else if (event === 'final') {
              if (typeof data.summary === 'string') {
                memory.current = {
                  summary: data.summary,
                  summaryProof: String(data.summary_proof || ''),
                  summarized:
                    memory.current.summarized + skipped + (Number(data.summarized_turns) || 0)
                }
              }
              updateLast((turn) => ({
                ...turn,
                id: data.id,
                proof: typeof data.proof === 'string' ? data.proof : null,
                answer: data.answer,
                sources: Array.isArray(data.sources) ? data.sources : [],
                uncertain: Boolean(data.uncertain)
              }))
              finished = true
            } else if (event === 'error') {
              throw new Error(data?.message || FALLBACK_ERROR)
            }
          }
        }
        if (!finished) throw new Error(FALLBACK_ERROR)
      } catch (err) {
        if (!controller.signal.aborted) {
          const ours = err instanceof Error && !(err instanceof TypeError) && err.message
          setError(ours || FALLBACK_ERROR)
        }
      } finally {
        if (request.current === controller) {
          request.current = null
          setIsLoading(false)
        }
      }
    },
    [apiUrl, captchaSiteKey, turns, updateLast]
  )

  const stop = useCallback(() => {
    if (!request.current) return
    request.current.abort()
    request.current = null
    setIsLoading(false)
    updateLast((turn) => (turn.id ? turn : { ...turn, stopped: true }))
  }, [updateLast])

  const show = useCallback((conversation?: Conversation) => {
    request.current?.abort()
    request.current = null
    id.current = conversation?.id ?? newId()
    memory.current = {
      summary: conversation?.summary ?? '',
      summaryProof: conversation?.summaryProof ?? '',
      summarized: conversation?.summarized ?? 0
    }
    setIsLoading(false)
    setError(null)
    setTurns(conversation?.turns ?? [])
  }, [])

  const newChat = useCallback(() => show(), [show])

  const openConversation = useCallback(
    (conversationId: string) => {
      const saved = loadConversations().find((c) => c.id === conversationId)
      if (saved) show(saved)
    },
    [show]
  )

  const removeConversation = useCallback(
    (conversationId: string) => {
      const list = loadConversations().filter((c) => c.id !== conversationId)
      storeConversations(list)
      setConversations(list)
      if (conversationId === id.current) show()
    },
    [show]
  )

  const vote = useCallback(
    (id: string, value: 1 | -1, reason = '') => {
      setTurns((shown) => shown.map((turn) => (turn.id === id ? { ...turn, vote: value } : turn)))
      fetch(`${apiUrl}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, vote: value, reason })
      }).catch(() => {})
    },
    [apiUrl]
  )

  return {
    turns,
    isLoading,
    error,
    ask,
    stop,
    vote,
    conversations,
    newChat,
    openConversation,
    removeConversation
  }
}
