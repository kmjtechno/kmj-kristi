// Kristi AI v5.2 Neural Voice OS & Pro Mobile Controls Tests (Zero npm dependencies).
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildEdgeSsml,
  buildSpokenReply,
  computeSecMsGec,
  getVoiceConfig,
  resolveNeuralVoice,
  transcribeAudio,
} from './voice-server.js'
import { Missions } from './core.js'
import { ApprovalGate } from './governance.js'
import { JarvisMemory } from './memory.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v5.2 voice-server: resolves Indian female neural voices, builds safe SSML, and computes Sec-MS-GEC', () => {
  assert.equal(resolveNeuralVoice('swara', 'hi-IN').id, 'hi-IN-SwaraNeural')
  assert.equal(resolveNeuralVoice('neerja', 'en-IN').id, 'en-IN-NeerjaNeural')
  assert.equal(resolveNeuralVoice('unknown', 'hi-IN').id, 'hi-IN-SwaraNeural')
  assert.equal(resolveNeuralVoice('unknown', 'en-IN').id, 'en-IN-NeerjaNeural')

  const ssml = buildEdgeSsml('नमस्ते! के एम जे टेक्नो <safe> & live', { voice: 'hi-IN-SwaraNeural', rate: 1.1, pitch: 1.05 })
  assert.match(ssml, /hi-IN-SwaraNeural/)
  assert.match(ssml, /rate='\+10%'/)
  assert.match(ssml, /&lt;safe&gt; &amp; live/)

  // Invalid voice falls back safely to allowlisted SwaraNeural
  const safeSsml = buildEdgeSsml('hello', { voice: 'en-US-EvilMale' })
  assert.match(safeSsml, /hi-IN-SwaraNeural/)

  const gec = computeSecMsGec(1767168000000)
  assert.match(gec, /^[A-F0-9]{64}$/)
})

test('v5.2 voice-server: transcribeAudio uses Groq Whisper with KMJ prompt and normalizes Hinglish', async () => {
  let capturedUrl = ''
  let capturedAuth = ''
  const fakeFetch = async (url, init) => {
    capturedUrl = String(url)
    capturedAuth = String(init?.headers?.Authorization || '')
    return {
      ok: true,
      status: 200,
      json: async () => ({ text: 'केजे टेक्नो स्टेटस बताओ' }),
    }
  }
  const res = await transcribeAudio({
    audioBuffer: Buffer.from('fake-opus-bytes'),
    mimeType: 'audio/webm',
    lang: 'hi-IN',
    groqKey: 'gsk_test_dummy_key_0001',
    fetchImpl: fakeFetch,
  })
  assert.equal(res.ok, true)
  assert.equal(res.provider, 'groq-whisper-v3-turbo')
  assert.equal(res.normalized, 'kmjtechno status batao')
  assert.match(capturedUrl, /api\.groq\.com\/openai\/v1\/audio\/transcriptions/)
  assert.equal(capturedAuth, 'Bearer gsk_test_dummy_key_0001')

  // Graceful fallback when no STT provider is configured
  const noProv = await transcribeAudio({
    audioBuffer: Buffer.from('fake-opus-bytes'),
    groqKey: '',
    localWhisperUrl: '',
  })
  assert.equal(noProv.ok, false)
  assert.equal(noProv.fallback, true)
})

test('v5.2 voice-server: transcribeAudio prioritizes single MODELFABRIC_API_KEY unified audio endpoint', async () => {
  let capturedUrl = ''
  let capturedAuth = ''
  const fakeFetch = async (url, init) => {
    capturedUrl = String(url)
    capturedAuth = String(init?.headers?.Authorization || '')
    return {
      ok: true,
      status: 200,
      json: async () => ({ text: 'केजे टेक्नो स्टेटस बताओ', modelfabric: { provider: 'groq' } }),
    }
  }
  const res = await transcribeAudio({
    audioBuffer: Buffer.from('fake-opus-bytes'),
    mimeType: 'audio/webm',
    lang: 'hi-IN',
    aiKey: 'mf-unified-test-001',
    fetchImpl: fakeFetch,
  })
  assert.equal(res.ok, true)
  assert.equal(res.provider, 'modelfabric:groq')
  assert.equal(res.normalized, 'kmjtechno status batao')
  assert.match(capturedUrl, /kmjtechno\.com\/api\/modelfabric\/v1\/audio\/transcriptions/)
  assert.equal(capturedAuth, 'Bearer mf-unified-test-001')
})

test('v5.2 voice-server: buildSpokenReply converts long briefing telemetry into crisp Devanagari Hindi', () => {
  const briefing = [
    'Good afternoon! Main Kristi AI hoon — live briefing:',
    '• Server (KMJ-elite): CPU load 0.16, RAM 18% (5.8/30.4 GB), Disk 42% (110 GB free), Uptime 2d 5h',
    '• Website: kmjtechno.com: UP (200, 42ms) · SSL 80d left · Fleet 9/9 online',
    '• Work: 12 done, 0 active, 0 blocked · 0 pending approvals',
  ].join('\n')
  const spoken = buildSpokenReply(briefing, 'briefing')
  assert.match(spoken, /नमस्ते! मैं क्रिस्टी हूँ/)
  assert.match(spoken, /के एम जे टेक्नो वेबसाइट बिल्कुल लाइव है/)
  assert.match(spoken, /18%/)
  assert.ok(spoken.length < 220)
})

test('v5.2 mobile-app: serves authenticated /api/voice/config, /api/voice/tts, /api/voice/stt and Voice Studio UI (zero Jarvis)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v52-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'voice-v52-secret-2026-kmj')
    const token = 'kristi-v52-test-token-2026'

    const server = createKristiMobileApp({
      appToken: token,
      queue,
      memory,
      gate,
      groqKey: 'gsk_test_001',
      voiceTtsFn: async ({ text, persona }) => ({
        ok: true,
        audio: Buffer.from(`MP3:${persona}:${text.slice(0, 12)}`),
        contentType: 'audio/mpeg',
        voice: persona === 'neerja' ? 'en-IN-NeerjaNeural' : 'hi-IN-SwaraNeural',
        provider: 'edge-neural',
      }),
      voiceSttFn: async () => ({
        ok: true,
        text: 'KMJTechno status batao',
        normalized: 'kmjtechno status batao',
        provider: 'groq-whisper-v3-turbo',
      }),
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`

    try {
      // Unauthenticated requests are rejected with 401
      const unauth = await fetch(`${base}/api/voice/config`)
      assert.equal(unauth.status, 401)

      // GET /api/voice/config reports neural capabilities without leaking keys
      const cfgRes = await fetch(`${base}/api/voice/config`, { headers: { Authorization: `Bearer ${token}` } })
      assert.equal(cfgRes.status, 200)
      const cfg = await cfgRes.json()
      assert.equal(cfg.neuralTts, true)
      assert.equal(cfg.neuralStt, true)
      assert.equal(cfg.sttProvider, 'groq-whisper-v3-turbo')
      assert.equal(JSON.stringify(cfg).includes('gsk_test_001'), false)

      // POST /api/voice/tts streams audio/mpeg with SwaraNeural header
      const ttsRes = await fetch(`${base}/api/voice/tts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'नमस्ते के एम जे टेक्नो', persona: 'swara', lang: 'hi-IN', rate: 1.0 }),
      })
      assert.equal(ttsRes.status, 200)
      assert.equal(ttsRes.headers.get('content-type'), 'audio/mpeg')
      assert.equal(ttsRes.headers.get('x-kristi-voice'), 'hi-IN-SwaraNeural')
      const mp3Buf = Buffer.from(await ttsRes.arrayBuffer())
      assert.ok(mp3Buf.length > 0)

      // POST /api/voice/stt returns normalized transcript
      const sttRes = await fetch(`${base}/api/voice/stt?lang=hi-IN`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'audio/webm' },
        body: Buffer.from('fake-audio'),
      })
      assert.equal(sttRes.status, 200)
      const stt = await sttRes.json()
      assert.equal(stt.ok, true)
      assert.equal(stt.normalized, 'kmjtechno status batao')

      // Verify Voice Studio UI controls, v5.3/v5.4 Realtime Voice UX + hybrid STT fallback, and zero legacy branding in HTML
      const html = await (await fetch(`${base}/`)).text()
      assert.match(html, /vsEngineSel/)
      assert.match(html, /vsPersonaSel/)
      assert.match(html, /vsSpeedRange/)
      assert.match(html, /vsHandsFreeBtn/)
      assert.match(html, /vsBargeInBtn/)
      assert.match(html, /vsTestVoiceBtn/)
      assert.match(html, /kvStopBtn/)
      assert.match(html, /kvReplayBtn/)
      assert.match(html, /kvOrbCore/)
      assert.match(html, /unlockMobileAudio/)
      assert.match(html, /splitNeuralTtsChunks/)
      assert.match(html, /matchLocalVoiceShortcut/)
      assert.match(html, /setOrbLevel/)
      assert.match(html, /NEURAL_STT_COOL_UNTIL/)
      assert.match(html, /startBrowserKvListen/)
      assert.match(html, /startBargeInMonitor/)
      assert.match(html, /stopBargeInMonitor/)
      assert.match(html, /lastInterim/)
      assert.match(html, /msg-speak/)
      assert.equal(/jarvis/i.test(html), false)

      const manifest = await (await fetch(`${base}/manifest.json`)).json()
      assert.ok(Array.isArray(manifest.shortcuts) && manifest.shortcuts.length >= 2)
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
