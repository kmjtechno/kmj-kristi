import test from 'node:test'
import assert from 'node:assert/strict'
import { Missions } from './core.js'
import { ApprovalGate, TIERS } from './governance.js'
import { JarvisMemory } from './memory.js'
import { TelegramJarvis, approvalKeyboard, evaluateVoiceConfidence } from './telegram.js'

test('TelegramJarvis: rejects unauthorized chats and executes 1-tap HMAC approval callback', async () => {
  const q = new Missions(':memory:')
  const gate = new ApprovalGate(q.db, 'kmj-test-secret-0123456789abcdef')
  const sent = []
  const fakeFetch = async (url, opts) => {
    sent.push({ url, body: opts?.body ? JSON.parse(opts.body) : null })
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 })
  }
  const bot = new TelegramJarvis({ botToken: '123:ABC', ownerChatId: '999001', request: fakeFetch })

  // Stranger message silently ignored with 0 outbound calls
  const stranger = await bot.handleUpdate({ message: { chat: { id: 888888 }, text: 'kaam batao' } }, { queue: q, gate })
  assert.equal(stranger.ignored, true)
  assert.equal(sent.length, 0)

  // Owner 1-tap inline approval button
  const prop = gate.propose({ tier: TIERS.C, action: 'pr.merge', target: 'kmj-main-platform#1723' })
  const kb = approvalKeyboard(prop)
  assert.equal(kb.inline_keyboard[0][0].callback_data, prop.callbackData)
  assert.ok(Buffer.byteLength(prop.callbackData, 'utf8') <= 64)

  const res = await bot.handleUpdate({
    callback_query: { id: 'cq1', message: { chat: { id: 999001 } }, data: prop.callbackData },
  }, { queue: q, gate })
  assert.equal(res.handled, true)
  assert.match(res.text, /^Approved: pr\.merge/)
  assert.equal(sent.length, 2) // answerCallbackQuery + sendMessage
  q.db.close()
})

test('TelegramJarvis: Hinglish voice confidence gating blocks noisy audio and routes clean audio', async () => {
  assert.equal(evaluateVoiceConfidence({ text: 'deploy prod', segments: [{ avg_logprob: -0.9, no_speech_prob: 0.2 }] }).ok, false)
  assert.equal(evaluateVoiceConfidence({ text: 'kaam batao', segments: [{ avg_logprob: -0.18, no_speech_prob: 0.05 }] }).ok, true)

  const q = new Missions(':memory:')
  const mem = new JarvisMemory(q.db)
  const sent = []
  const fakeFetch = async (url, opts) => {
    if (url.includes('/getFile')) {
      return new Response(JSON.stringify({ ok: true, result: { file_path: 'voice/a.ogg', file_size: 100 } }), { status: 200 })
    }
    if (url.includes('/file/bot')) {
      return new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 })
    }
    if (url.includes('groq.com')) {
      return new Response(JSON.stringify({
        text: 'kaam batao',
        segments: [{ avg_logprob: -0.15, no_speech_prob: 0.02 }],
      }), { status: 200 })
    }
    sent.push(JSON.parse(opts.body))
    return new Response(JSON.stringify({ ok: true, result: { message_id: 2 } }), { status: 200 })
  }

  const bot = new TelegramJarvis({ botToken: '123:ABC', ownerChatId: '999001', groqApiKey: 'gsk_test', request: fakeFetch })
  const out = await bot.handleUpdate({
    message: { chat: { id: 999001 }, voice: { file_id: 'f1' } },
  }, { queue: q, memory: mem })
  assert.equal(out.type, 'deterministic')
  assert.equal(out.fromVoice, true)
  assert.equal(sent.length, 1)
  assert.match(sent[0].text, /स्थानीय कामों में/)
  q.db.close()
})
