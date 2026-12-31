// Kristi AI v4.3 Voice Intelligence Tests: Devanagari/Hinglish STT normalization, wake-word stripping, and natural Indian TTS formatting.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeSpokenText, pickBestTranscript, prepareForSpeech, detectSpeechLang, selectIndianFemaleVoice } from './voice-engine.js'
import { tryJarvisInstantAction } from './jarvis-core.js'
import { Missions } from './core.js'
import { ApprovalGate } from './governance.js'
import { JarvisMemory } from './memory.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v4.3 voice-engine: normalizes Devanagari, ASR mishearings, and wake-words into clean Hinglish commands', () => {
  assert.equal(normalizeSpokenText('क्रिस्टी, सर्वर स्टेटस बताओ'), 'server status batao')
  assert.equal(normalizeSpokenText('Hey Christy dev fleet'), 'dev fleet')
  assert.equal(normalizeSpokenText('केएमजे इकोसिस्टम स्टेटस'), 'kmj ecosystem status')
  assert.equal(normalizeSpokenText('केजे टेक्नो स्टेटस बताओ'), 'kmjtechno status batao')
  assert.equal(normalizeSpokenText('kj techno status'), 'kmjtechno status')
  assert.equal(normalizeSpokenText('याद रखो डिप्लॉय हमेशा रात को करना है'), 'yaad rakho डिप्लॉय हमेशा रात को करना है')
  assert.equal(normalizeSpokenText('नया प्रोजेक्ट बनाओ kmj-voice-bot'), 'naya project banao kmj-voice-bot')

  const picked = pickBestTranscript([
    { transcript: 'crispy server status', confidence: 0.85 },
    { transcript: 'kristi server status', confidence: 0.84 },
  ])
  assert.equal(picked.normalized, 'server status')
})

test('v4.3 voice-engine: prepareForSpeech cleans URLs/markdown/hashes, expands acronyms, and picks en-IN vs hi-IN', () => {
  const out = prepareForSpeech('• **KMJ** SEO 95/100 on https://kristi.kmjtechno.com/api/version (sha 58d8389b133ed8ba) · latency 42ms · RAM 50%')
  assert.equal(out.lang, 'en-IN')
  assert.match(out.speechText, /K M J/)
  assert.match(out.speechText, /S E O 95 out of 100/)
  assert.match(out.speechText, /kristi dot K M J Techno dot com/)
  assert.match(out.speechText, /42 milliseconds/)
  assert.match(out.speechText, /50 percent/)
  assert.equal(/https?:\/\//.test(out.speechText), false)
  assert.equal(/58d8389b133ed8ba/.test(out.speechText), false)
  assert.ok(out.chunks.every(c => c.length <= 160))

  const hiOut = prepareForSpeech('नमस्ते! kmjtechno और KMJ-elite बिल्कुल ठीक हैं।', { preferredLang: 'hi-IN' })
  assert.equal(hiOut.lang, 'hi-IN')
  assert.match(hiOut.speechText, /के एम जे टेक्नो/)
  assert.match(hiOut.speechText, /के एम जे एलीट/)

  assert.equal(detectSpeechLang('नमस्ते, आपका सर्वर बिल्कुल ठीक चल रहा है।'), 'hi-IN')
  assert.equal(detectSpeechLang('Namaste! Aapka server bilkul theek chal raha hai.'), 'en-IN')
})

test('v4.3 voice-engine: selectIndianFemaleVoice excludes Indian male voices and picks Indian female voices', () => {
  const voices = [
    { name: 'Microsoft Prabhat Online (Natural) - English (India)', lang: 'en-IN' },
    { name: 'Microsoft Ravi - English (India)', lang: 'en-IN' },
    { name: 'Microsoft Neerja Online (Natural) - English (India)', lang: 'en-IN' },
    { name: 'Microsoft Madhur Online (Natural) - Hindi (India)', lang: 'hi-IN' },
    { name: 'Microsoft Swara Online (Natural) - Hindi (India)', lang: 'hi-IN' },
  ]
  const enPick = selectIndianFemaleVoice(voices, 'Namaste! Server bilkul healthy hai.')
  assert.equal(enPick.voice?.name, 'Microsoft Neerja Online (Natural) - English (India)')
  assert.equal(enPick.lang, 'en-IN')

  const hiPick = selectIndianFemaleVoice(voices, 'नमस्ते, आपका सर्वर ठीक चल रहा है।')
  assert.equal(hiPick.voice?.name, 'Microsoft Swara Online (Natural) - Hindi (India)')
  assert.equal(hiPick.lang, 'hi-IN')
})

test('v4.3 voice-engine: Devanagari & wake-word spoken commands trigger 0-token instant actions and mobile UI has voice lang toggle', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v43-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'voice-v43-secret-2026-kmj')

    // Devanagari "देव फ्लीट" and "क्रिस्टी, फैक्ट्री ब्लूप्रिंट्स" work at 0 LLM tokens!
    const devRes = await tryJarvisInstantAction('क्रिस्टी, देव फ्लीट', { memory, gate })
    assert.equal(devRes.route, 'kristi_dev_fleet')
    assert.match(devRes.reply, /kmj-main-platform/)

    const bpRes = await tryJarvisInstantAction('Hey Christy factory blueprints', { memory, gate })
    assert.equal(bpRes.route, 'kristi_factory_blueprints')

    const memRes = await tryJarvisInstantAction('याद रखो शाम को बैकअप चेक करना है', { memory, gate })
    assert.equal(memRes.route, 'jarvis_remember')

    // Verify mobile-app HTML includes Voice Language toggle and natural TTS voice picker (zero Jarvis)
    const server = createKristiMobileApp({ appToken: 'voice-v43-token-1234567890', queue, memory, gate })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    try {
      const html = await (await fetch(`http://127.0.0.1:${port}/`)).text()
      assert.match(html, /kvLangSel/)
      assert.match(html, /pickBestIndianVoice/)
      assert.match(html, /cleanSpeechText/)
      assert.equal(/jarvis/i.test(html), false)
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
