import test from 'node:test'
import assert from 'node:assert/strict'
import { createModelFabricAnswerFn, FREE_LLM_PROVIDERS, getFreeLlmPoolStatus } from './planner.js'

function mockResponse(status, body, headers = {}) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers(headers),
    async json() { return body },
  }
}

test('FREE_LLM_PROVIDERS exposes 7-tier zero-card pool in priority order', () => {
  assert.deepEqual(
    FREE_LLM_PROVIDERS.map(p => p.id),
    ['modelfabric', 'groq', 'cloudflare', 'openrouter', 'gemini', 'nvidia', 'ollama']
  )
  assert.ok(FREE_LLM_PROVIDERS.every(p => p.cardRequired === false))
})

test('auto-rotates from Groq 429 -> Cloudflare 429 -> OpenRouter 429 -> Gemini 200', async () => {
  const calls = []
  const answer = createModelFabricAnswerFn({
    groqKey: 'g-test',
    cloudflareAccountId: 'acct-1',
    cloudflareToken: 'cf-test',
    openRouterKey: 'or-test',
    geminiKey: 'gem-test',
    nvidiaKey: 'nv-test',
    fetchImpl: async (url) => {
      calls.push(url)
      if (url.includes('api.groq.com')) return mockResponse(429, {}, { 'retry-after': '30' })
      if (url.includes('api.cloudflare.com')) return mockResponse(429, {}, { 'retry-after': '30' })
      if (url.includes('openrouter.ai')) return mockResponse(429, {}, { 'retry-after': '30' })
      if (url.includes('generativelanguage.googleapis.com')) {
        return mockResponse(200, { choices: [{ message: { content: 'gemini-ok' } }] })
      }
      return mockResponse(500, {})
    },
  })
  const out = await answer('ping', null, { now: 10000 })
  assert.equal(out, 'gemini-ok')
  assert.equal(calls.length, 4)

  // Second call within cooldown skips cooled providers and hits Gemini directly
  calls.length = 0
  const out2 = await answer('ping2', null, { now: 15000 })
  assert.equal(out2, 'gemini-ok')
  assert.equal(calls.length, 1)
  assert.ok(calls[0].includes('generativelanguage.googleapis.com'))
})

test('sensitive requests skip training-enabled free providers (openrouter/gemini/nvidia)', async () => {
  const calls = []
  const answer = createModelFabricAnswerFn({
    groqKey: 'g-test',
    openRouterKey: 'or-test',
    geminiKey: 'gem-test',
    nvidiaKey: 'nv-test',
    ollamaUrl: 'http://127.0.0.1:11434/v1/chat/completions',
    fetchImpl: async (url) => {
      calls.push(url)
      if (url.includes('api.groq.com')) return mockResponse(429, {})
      if (url.includes('127.0.0.1:11434')) {
        return mockResponse(200, { choices: [{ message: { content: 'ollama-private-ok' } }] })
      }
      return mockResponse(200, { choices: [{ message: { content: 'should-not-hit' } }] })
    },
  })
  const out = await answer('secret', null, { sensitive: true, now: 1000 })
  assert.equal(out, 'ollama-private-ok')
  assert.deepEqual(
    calls.every(u => u.includes('api.groq.com') || u.includes('127.0.0.1:11434')),
    true
  )
})

test('getFreeLlmPoolStatus reports 7-tier configured state without exposing any secret values', () => {
  const status = getFreeLlmPoolStatus({
    GROQ_API_KEY: 'secret-groq-val',
    CLOUDFLARE_ACCOUNT_ID: 'acct-123',
    CLOUDFLARE_API_TOKEN: 'secret-cf-val',
    GEMINI_API_KEY: 'secret-gem-val',
  })
  assert.equal(status.length, 7)
  assert.deepEqual(
    status.filter(s => s.configured).map(s => s.id),
    ['groq', 'cloudflare', 'gemini']
  )
  assert.deepEqual(
    status.filter(s => s.sensitiveAllowed).map(s => s.id),
    ['modelfabric', 'groq', 'cloudflare', 'ollama']
  )
  const serialized = JSON.stringify(status)
  assert.ok(!serialized.includes('secret-groq-val'))
  assert.ok(!serialized.includes('secret-cf-val'))
  assert.ok(!serialized.includes('secret-gem-val'))
})
