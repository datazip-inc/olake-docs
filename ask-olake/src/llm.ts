const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
export const MODELS = [
  'deepseek/deepseek-v4.1-flash',
  'google/gemini-2.5-flash-lite',
  'moonshotai/kimi-k2.6'
]

export type Message = { role: 'system' | 'user' | 'assistant'; content: string }

export type Call = {
  apiKey: string
  maxTokens?: number
  signal?: AbortSignal
  spent?: { cost: number }
}

export async function* streamChat(messages: Message[], call: Call): AsyncGenerator<string> {
  const ask = (models: string[]) =>
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${call.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        models,
        messages,
        stream: true,
        max_tokens: call.maxTokens ?? 1200,
        temperature: 0.2,
        reasoning: { effort: 'none' },
        usage: { include: true }
      }),
      signal: call.signal
    })
  let response = await ask(MODELS)
  for (const model of response.status === 400 ? MODELS : []) {
    await response.body?.cancel()
    response = await ask([model])
    if (response.ok) break
  }
  if (!response.ok || !response.body) throw new Error(`OpenRouter answered ${response.status}`)
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader()
  let buffer = ''
  for (;;) {
    const { value, done } = await reader.read()
    if (done) return
    const lines = (buffer + value).split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ') || line === 'data: [DONE]') continue
      const chunk = JSON.parse(line.slice(6))
      if (chunk.error) throw new Error(`OpenRouter: ${chunk.error.message}`)
      if (call.spent) call.spent.cost += chunk.usage?.cost ?? 0
      const piece = chunk.choices?.[0]?.delta?.content
      if (piece) yield piece
    }
  }
}

export async function chat(messages: Message[], call: Call): Promise<string> {
  let reply = ''
  for await (const piece of streamChat(messages, call)) reply += piece
  return reply.trim()
}
