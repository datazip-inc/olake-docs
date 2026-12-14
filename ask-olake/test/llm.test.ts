import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { MODELS, chat } from '../src/llm.ts'
import { modelReply, sentTo } from './helpers.ts'

const hello = [{ role: 'user' as const, content: 'hello' }]
const refused = (status: number) => async () => new Response('{"error":{}}', { status })

test('asks the models one by one when OpenRouter refuses the list', async () => {
  const replies = [refused(400), refused(400), async () => modelReply(['re', 'ady'])]
  const fetched = mock.method(globalThis, 'fetch', () => replies.shift()!())
  assert.equal(await chat(hello, { apiKey: 'key' }), 'ready')
  assert.deepEqual(
    [0, 1, 2].map((n) => sentTo(fetched, n).models),
    [MODELS, [MODELS[0]], [MODELS[1]]]
  )
})

test('fails when no model answers, and asks once when the fault is not the list', async () => {
  const fetched = mock.method(globalThis, 'fetch', refused(400))
  await assert.rejects(chat(hello, { apiKey: 'key' }), /OpenRouter answered 400/)
  assert.equal(fetched.mock.callCount(), 1 + MODELS.length)
  fetched.mock.resetCalls()
  fetched.mock.mockImplementation(refused(502))
  await assert.rejects(chat(hello, { apiKey: 'key' }), /OpenRouter answered 502/)
  assert.equal(fetched.mock.callCount(), 1)
})
