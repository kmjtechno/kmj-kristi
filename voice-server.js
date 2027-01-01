// Kristi AI v5.2 Zero-Dependency Neural Voice Server (Pure Node.js 24 ESM).
// Provides Microsoft Edge Neural Indian Female TTS (SwaraNeural / NeerjaNeural),
// multi-tier Hinglish Neural STT (local whisper.cpp + Groq whisper-large-v3-turbo with KMJ vocab biasing),
// and crisp spokenReply summarization for instant commands.
import { createHash, randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'
import { normalizeSpokenText, prepareForSpeech } from './voice-engine.js'

const VOICE_HERE = dirname(fileURLToPath(import.meta.url))

const EDGE_TRUSTED_TOKEN = '6A5AA1D4EAFF4E9FB37E23D68491D6F4'
const EDGE_CHROMIUM_VER = '143.0.3650.75'
const EDGE_WSS_BASE = 'wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1'
const DEFAULT_MODELFABRIC_STT_URL = 'https://kmjtechno.com/api/modelfabric/v1/audio/transcriptions'
const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const GROQ_STT_MODEL = 'whisper-large-v3-turbo'

export function resolveModelFabricSttUrl(aiEndpoint = '') {
  const ep = String(aiEndpoint || '').trim()
  if (!ep) return DEFAULT_MODELFABRIC_STT_URL
  if (/\/chat\/completions\/?$/i.test(ep)) return ep.replace(/\/chat\/completions\/?$/i, '/audio/transcriptions')
  if (/\/audio\/transcriptions\/?$/i.test(ep)) return ep
  return DEFAULT_MODELFABRIC_STT_URL
}

export const KMJ_STT_PROMPT =
  'KMJ TECHNO, Kristi AI, CodeBridge, OmniDesk, CineCore, CloudOS, ModelFabric, KMJ-elite, server status, briefing, SEO check, SSL check, approvals, memory, Hinglish, नमस्ते, के एम जे टेक्नो, क्रिस्टी।'

export const NEURAL_INDIAN_VOICES = Object.freeze({
  swara: { id: 'hi-IN-SwaraNeural', label: 'Swara (Hindi & Hinglish Female)', lang: 'hi-IN' },
  neerja: { id: 'en-IN-NeerjaNeural', label: 'Neerja (Indian English Female)', lang: 'en-IN' },
  neerja_expressive: { id: 'en-IN-NeerjaExpressiveNeural', label: 'Neerja Expressive (Indian Female)', lang: 'en-IN' },
})

export function resolveNeuralVoice(persona = 'auto', lang = 'hi-IN') {
  const key = String(persona || 'auto').toLowerCase().trim()
  if (NEURAL_INDIAN_VOICES[key]) return NEURAL_INDIAN_VOICES[key]
  const byId = Object.values(NEURAL_INDIAN_VOICES).find(v => v.id.toLowerCase() === key)
  if (byId) return byId
  return String(lang || '').toLowerCase().startsWith('en')
    ? NEURAL_INDIAN_VOICES.neerja
    : NEURAL_INDIAN_VOICES.swara
}

export function computeSecMsGec(nowMs = Date.now()) {
  // Windows FILETIME epoch offset (1601-01-01 to 1970-01-01 in seconds)
  const unixSec = Math.floor(nowMs / 1000)
  const winSec = unixSec + 11644473600
  const rounded = winSec - (winSec % 300)
  const ticks = BigInt(rounded) * 10000000n
  return createHash('sha256')
    .update(`${ticks.toString()}${EDGE_TRUSTED_TOKEN}`, 'ascii')
    .digest('hex')
    .toUpperCase()
}

function escapeXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function buildEdgeSsml(text, { voice = 'hi-IN-SwaraNeural', rate = 1.0, pitch = 1.0 } = {}) {
  const clampedRate = Math.max(0.75, Math.min(1.35, Number(rate) || 1.0))
  const ratePct = Math.round((clampedRate - 1) * 100)
  const rateStr = `${ratePct >= 0 ? '+' : ''}${ratePct}%`
  const clampedPitch = Math.max(0.85, Math.min(1.2, Number(pitch) || 1.0))
  const pitchHz = Math.round((clampedPitch - 1) * 40)
  const pitchStr = `${pitchHz >= 0 ? '+' : ''}${pitchHz}Hz`
  const safeVoice = Object.values(NEURAL_INDIAN_VOICES).some(v => v.id === voice) ? voice : 'hi-IN-SwaraNeural'
  return `<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${safeVoice.slice(0, 5)}'><voice name='${safeVoice}'><prosody rate='${rateStr}' pitch='${pitchStr}'>${escapeXml(text)}</prosody></voice></speak>`
}

export async function synthesizeEdgeNeuralTts({
  text,
  persona = 'auto',
  lang = 'hi-IN',
  rate = 1.0,
  pitch = 1.0,
  timeoutMs = 3500,
  WebSocketImpl = globalThis.WebSocket,
} = {}) {
  const voiceObj = resolveNeuralVoice(persona, lang)
  const prepared = prepareForSpeech(String(text || ''), { maxChars: 480, preferredLang: voiceObj.lang })
  const spokenText = prepared.speechText.trim()
  if (!spokenText) return { ok: false, fallback: true, error: 'EMPTY_TEXT' }

  if (typeof WebSocketImpl !== 'function') {
    return { ok: false, fallback: true, error: 'WEBSOCKET_UNAVAILABLE' }
  }

  const reqId = randomUUID().replace(/-/g, '')
  const secMsGec = computeSecMsGec()
  const url = `${EDGE_WSS_BASE}?TrustedClientToken=${EDGE_TRUSTED_TOKEN}&Sec-MS-GEC=${secMsGec}&Sec-MS-GEC-Version=1-${EDGE_CHROMIUM_VER}&ConnectionId=${reqId}`
  const ssml = buildEdgeSsml(spokenText, { voice: voiceObj.id, rate, pitch })

  return new Promise(resolve => {
    let settled = false
    const audioParts = []
    let ws = null
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      try { ws?.close() } catch {}
      resolve(result)
    }
    const timer = setTimeout(() => finish({ ok: false, fallback: true, error: 'EDGE_TTS_TIMEOUT' }), timeoutMs)

    try {
      ws = new WebSocketImpl(url)
      ws.binaryType = 'arraybuffer'
    } catch (err) {
      finish({ ok: false, fallback: true, error: err?.message || 'WS_INIT_FAILED' })
      return
    }

    ws.onopen = () => {
      try {
        const ts = new Date().toUTCString()
        ws.send(
          `X-Timestamp:${ts}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n` +
          JSON.stringify({
            context: {
              synthesis: {
                audio: {
                  metadataoptions: { sentenceBoundaryEnabled: 'false', wordBoundaryEnabled: 'false' },
                  outputFormat: 'audio-24khz-48kbitrate-mono-mp3',
                },
              },
            },
          })
        )
        ws.send(
          `X-RequestId:${reqId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${ts}\r\nPath:ssml\r\n\r\n${ssml}`
        )
      } catch (err) {
        finish({ ok: false, fallback: true, error: err?.message || 'WS_SEND_FAILED' })
      }
    }

    ws.onmessage = (ev) => {
      try {
        if (typeof ev.data === 'string') {
          if (ev.data.includes('Path:turn.end')) {
            if (!audioParts.length) {
              finish({ ok: false, fallback: true, error: 'EMPTY_AUDIO' })
              return
            }
            finish({
              ok: true,
              audio: Buffer.concat(audioParts),
              contentType: 'audio/mpeg',
              voice: voiceObj.id,
              lang: voiceObj.lang,
              provider: 'edge-neural',
            })
          }
          return
        }
        const buf = Buffer.isBuffer(ev.data) ? ev.data : Buffer.from(ev.data)
        if (buf.length < 2) return
        const headerLen = buf.readUInt16BE(0)
        const headerEnd = 2 + headerLen
        if (headerEnd >= buf.length) return
        const headerStr = buf.subarray(2, headerEnd).toString('utf8')
        if (headerStr.includes('Path:audio')) {
          audioParts.push(Buffer.from(buf.subarray(headerEnd)))
        }
      } catch (err) {
        finish({ ok: false, fallback: true, error: err?.message || 'WS_PARSE_ERROR' })
      }
    }

    ws.onerror = () => finish({ ok: false, fallback: true, error: 'EDGE_TTS_WS_ERROR' })
    ws.onclose = () => {
      if (!settled) {
        if (audioParts.length) {
          finish({
            ok: true,
            audio: Buffer.concat(audioParts),
            contentType: 'audio/mpeg',
            voice: voiceObj.id,
            lang: voiceObj.lang,
            provider: 'edge-neural',
          })
        } else {
          finish({ ok: false, fallback: true, error: 'EDGE_TTS_CLOSED' })
        }
      }
    }
  })
}

function chunkTextForHttpTts(text, maxLen = 175) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim()
  if (!clean) return []
  const out = []
  let rest = clean
  while (rest.length > maxLen) {
    let cut = rest.lastIndexOf('।', maxLen)
    if (cut < 40) cut = rest.lastIndexOf('.', maxLen)
    if (cut < 40) cut = rest.lastIndexOf(',', maxLen)
    if (cut < 40) cut = rest.lastIndexOf(' ', maxLen)
    if (cut < 20) cut = maxLen
    out.push(rest.slice(0, cut + 1).trim())
    rest = rest.slice(cut + 1).trim()
  }
  if (rest) out.push(rest)
  return out.filter(Boolean).slice(0, 6)
}

export async function synthesizeGoogleHttpTts({
  text,
  lang = 'hi-IN',
  timeoutMs = 6000,
  fetchImpl = fetch,
} = {}) {
  const prepared = prepareForSpeech(String(text || ''), { maxChars: 900, preferredLang: lang })
  const spoken = String(prepared?.speechText || text || '').trim().slice(0, 900)
  if (!spoken) return { ok: false, fallback: true, error: 'EMPTY_TEXT' }
  const tl = String(lang || '').toLowerCase().startsWith('en') ? 'en' : 'hi'
  const chunks = chunkTextForHttpTts(spoken, 175)
  const parts = []
  try {
    for (const chunk of chunks) {
      const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`
      const res = await fetchImpl(url, {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
          'Accept': 'audio/mpeg, audio/*;q=0.9, */*;q=0.8',
          'Referer': 'https://translate.google.com/',
        },
        signal: AbortSignal.timeout(timeoutMs),
      })
      if (!res.ok) {
        return { ok: false, fallback: true, error: `GOOGLE_TTS_HTTP_${res.status}` }
      }
      const arr = await res.arrayBuffer()
      if (arr.byteLength > 100) parts.push(Buffer.from(arr))
    }
    if (!parts.length) return { ok: false, fallback: true, error: 'GOOGLE_TTS_EMPTY' }
    return {
      ok: true,
      audio: Buffer.concat(parts),
      contentType: 'audio/mpeg',
      voice: tl === 'hi' ? 'google-hi-IN' : 'google-en-IN',
      lang: tl === 'hi' ? 'hi-IN' : 'en-IN',
      provider: 'google-http-tts',
    }
  } catch (err) {
    return { ok: false, fallback: true, error: err?.message || 'GOOGLE_TTS_FAILED' }
  }
}

function resolveEdgeTtsBin() {
  const candidates = [
    join(VOICE_HERE, '.venv-tts', 'bin', 'edge-tts'),
    '/usr/local/bin/edge-tts',
    '/usr/bin/edge-tts',
  ]
  for (const bin of candidates) {
    if (existsSync(bin)) return bin
  }
  return ''
}

export async function synthesizeEdgePythonTts({
  text,
  persona = 'auto',
  lang = 'hi-IN',
  rate = 1.0,
  pitch = 1.0,
  timeoutMs = 12000,
} = {}) {
  const bin = resolveEdgeTtsBin()
  if (!bin) return { ok: false, fallback: true, error: 'EDGE_TTS_PY_NOT_INSTALLED' }
  const voiceObj = resolveNeuralVoice(persona, lang)
  const prepared = prepareForSpeech(String(text || ''), { maxChars: 900, preferredLang: voiceObj.lang })
  const spokenText = String(prepared?.speechText || text || '').trim().slice(0, 900)
  if (!spokenText) return { ok: false, fallback: true, error: 'EMPTY_TEXT' }

  const clampedRate = Math.max(0.75, Math.min(1.35, Number(rate) || 1.0))
  const ratePct = Math.round((clampedRate - 1) * 100)
  const rateArg = `${ratePct >= 0 ? '+' : ''}${ratePct}%`
  const clampedPitch = Math.max(0.85, Math.min(1.2, Number(pitch) || 1.0))
  const pitchHz = Math.round((clampedPitch - 1) * 40)
  const pitchArg = `${pitchHz >= 0 ? '+' : ''}${pitchHz}Hz`
  const outPath = join(tmpdir(), `kristi-tts-${randomUUID()}.mp3`)

  return new Promise(resolve => {
    execFile(
      bin,
      [
        `--voice=${voiceObj.id}`,
        `--rate=${rateArg}`,
        `--pitch=${pitchArg}`,
        '--text',
        spokenText,
        '--write-media',
        outPath,
      ],
      { timeout: timeoutMs, windowsHide: true },
      (err) => {
        try {
          if (!err && existsSync(outPath)) {
            const audio = readFileSync(outPath)
            if (audio.length > 128) {
              resolve({
                ok: true,
                audio,
                contentType: 'audio/mpeg',
                voice: voiceObj.id,
                lang: voiceObj.lang,
                provider: 'edge-neural-py',
              })
              return
            }
          }
          resolve({ ok: false, fallback: true, error: err?.message?.slice(0, 120) || 'EDGE_PY_EMPTY' })
        } finally {
          try { if (existsSync(outPath)) unlinkSync(outPath) } catch {}
        }
      }
    )
  })
}

export async function synthesizeBestTts(opts = {}) {
  const pyEdge = await synthesizeEdgePythonTts(opts)
  if (pyEdge?.ok && pyEdge.audio?.length) return pyEdge
  const edge = await synthesizeEdgeNeuralTts({ ...opts, timeoutMs: Math.max(4000, Number(opts.timeoutMs) || 4000) })
  if (edge?.ok && edge.audio?.length) return edge
  const gtts = await synthesizeGoogleHttpTts({
    text: opts.text,
    lang: opts.lang || (String(opts.persona || '').toLowerCase().includes('neerja') ? 'en-IN' : 'hi-IN'),
    timeoutMs: Math.max(4000, Number(opts.timeoutMs) || 5500),
    fetchImpl: opts.fetchImpl || fetch,
  })
  if (gtts?.ok && gtts.audio?.length) return gtts
  return {
    ok: false,
    fallback: true,
    error: `${pyEdge?.error || 'EDGE_PY_ERR'} | ${edge?.error || 'EDGE_ERR'} | ${gtts?.error || 'GTTS_ERR'}`,
  }
}

function extFromMime(mime = 'audio/webm') {
  const m = String(mime || '').toLowerCase()
  if (m.includes('ogg')) return 'ogg'
  if (m.includes('mp4') || m.includes('m4a')) return 'm4a'
  if (m.includes('wav')) return 'wav'
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3'
  return 'webm'
}

export async function transcribeAudio({
  audioBuffer,
  mimeType = 'audio/webm',
  lang = 'hi-IN',
  aiKey = process.env.MODELFABRIC_API_KEY || process.env.KRISTI_AI_KEY || process.env.KMJ_AI_KEY || '',
  aiEndpoint = process.env.KRISTI_AI_ENDPOINT || '',
  groqKey = process.env.GROQ_API_KEY || '',
  localWhisperUrl = process.env.LOCAL_WHISPER_URL || '',
  fetchImpl = fetch,
} = {}) {
  if (!audioBuffer || !audioBuffer.length) {
    return { ok: false, fallback: true, error: 'EMPTY_AUDIO' }
  }
  const ext = extFromMime(mimeType)

  // Tier 1: Unified KMJ ModelFabric Router (single MODELFABRIC_API_KEY routes across all configured providers!)
  if (String(aiKey || '').trim()) {
    try {
      const form = new FormData()
      form.append('file', new Blob([audioBuffer], { type: mimeType }), `voice.${ext}`)
      form.append('model', 'modelfabric-whisper')
      form.append('prompt', KMJ_STT_PROMPT)
      form.append('response_format', 'json')
      if (String(lang || '').toLowerCase() === 'en-in') form.append('language', 'en')
      const mfUrl = resolveModelFabricSttUrl(aiEndpoint)
      const res = await fetchImpl(mfUrl, {
        method: 'POST',
        headers: { Authorization: `Bearer ${aiKey}` },
        body: form,
        signal: AbortSignal.timeout(12000),
      })
      if (res.ok) {
        const data = await res.json().catch(() => ({}))
        const raw = String(data?.text || '').trim()
        if (raw) {
          const prov = data?.modelfabric?.provider ? `modelfabric:${data.modelfabric.provider}` : 'modelfabric-whisper'
          return { ok: true, text: raw, normalized: normalizeSpokenText(raw), provider: prov }
        }
        return { ok: false, fallback: false, error: 'NO_SPEECH_DETECTED' }
      }
      // Fall through if ModelFabric audio route is not yet deployed (404/503) or cooling down
    } catch {
      // Fall through to local/secondary
    }
  }

  // Tier 2: Unlimited local whisper.cpp HTTP server on KMJ-elite (0 cost, 100% private)
  if (String(localWhisperUrl || '').trim()) {
    try {
      const form = new FormData()
      form.append('file', new Blob([audioBuffer], { type: mimeType }), `voice.${ext}`)
      form.append('response_format', 'json')
      form.append('temperature', '0.0')
      form.append('prompt', KMJ_STT_PROMPT)
      const base = String(localWhisperUrl).replace(/\/+$/, '')
      const url = base.endsWith('/inference') || base.endsWith('/transcriptions') ? base : `${base}/inference`
      const res = await fetchImpl(url, { method: 'POST', body: form, signal: AbortSignal.timeout(12000) })
      if (res.ok) {
        const data = await res.json().catch(() => ({}))
        const raw = String(data?.text || '').trim()
        if (raw) {
          return { ok: true, text: raw, normalized: normalizeSpokenText(raw), provider: 'local-whisper' }
        }
      }
    } catch {
      // Fall through
    }
  }

  // Tier 3 (Optional): Direct Groq key if explicitly set
  if (String(groqKey || '').trim()) {
    try {
      const form = new FormData()
      form.append('file', new Blob([audioBuffer], { type: mimeType }), `voice.${ext}`)
      form.append('model', GROQ_STT_MODEL)
      form.append('prompt', KMJ_STT_PROMPT)
      form.append('response_format', 'json')
      form.append('temperature', '0')
      if (String(lang || '').toLowerCase() === 'en-in') form.append('language', 'en')
      const res = await fetchImpl(GROQ_STT_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${groqKey}` },
        body: form,
        signal: AbortSignal.timeout(12000),
      })
      if (res.ok) {
        const data = await res.json().catch(() => ({}))
        const raw = String(data?.text || '').trim()
        if (raw) {
          return { ok: true, text: raw, normalized: normalizeSpokenText(raw), provider: 'groq-whisper-v3-turbo' }
        }
        return { ok: false, fallback: false, error: 'NO_SPEECH_DETECTED' }
      }
      return { ok: false, fallback: true, error: `GROQ_STT_HTTP_${res.status}` }
    } catch (err) {
      return { ok: false, fallback: true, error: err?.message || 'GROQ_STT_FAILED' }
    }
  }

  return { ok: false, fallback: true, error: 'NO_STT_PROVIDER' }
}

export function buildSpokenReply(replyText, route = '') {
  const s = String(replyText || '').trim()
  if (!s) return ''
  // Keep short conversational replies as-is
  if (s.length <= 180 && !s.includes('•') && !s.includes('\n')) return s
  const r = String(route || '').toLowerCase()
  if (r.includes('briefing')) {
    const ram = s.match(/RAM\s+(\d+%)/i)?.[1]
    const siteUp = /kmjtechno\.com:\s*UP/i.test(s)
    const siteDown = /kmjtechno\.com:\s*DOWN/i.test(s)
    const pend = s.match(/(\d+)\s+pending approvals/i)?.[1]
    const parts = ['नमस्ते! मैं क्रिस्टी हूँ।']
    if (siteUp) parts.push('के एम जे टेक्नो वेबसाइट बिल्कुल लाइव है।')
    else if (siteDown) parts.push('ध्यान दें, के एम जे टेक्नो वेबसाइट अभी डाउन दिख रही है।')
    if (ram) parts.push(`सर्वर रैम ${ram} उपयोग में है।`)
    if (pend && Number(pend) > 0) parts.push(`${pend} अप्रूवल पेंडिंग हैं।`)
    else parts.push('सब सिस्टम बिल्कुल स्वस्थ हैं।')
    return parts.join(' ')
  }
  // For other long multi-line telemetry outputs, speak the first 2 clean lines
  const lines = s.split(/\n+/).map(l => l.replace(/^[•*-]\s*/, '').trim()).filter(Boolean)
  return lines.slice(0, 2).join('. ').slice(0, 260)
}

export function getVoiceConfig({
  aiKey = process.env.MODELFABRIC_API_KEY || process.env.KRISTI_AI_KEY || process.env.KMJ_AI_KEY || '',
  groqKey = process.env.GROQ_API_KEY || '',
  localWhisperUrl = process.env.LOCAL_WHISPER_URL || '',
  geminiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY || '',
} = {}) {
  const hasMf = Boolean(String(aiKey || '').trim())
  const hasLocal = Boolean(String(localWhisperUrl || '').trim())
  const hasGroq = Boolean(String(groqKey || '').trim())
  return {
    neuralTts: true,
    ttsProvider: 'edge-neural',
    neuralStt: hasMf || hasLocal || hasGroq,
    sttProvider: hasMf ? 'modelfabric-whisper' : (hasLocal ? 'local-whisper' : (hasGroq ? 'groq-whisper-v3-turbo' : 'browser-fallback')),
    geminiLiveReady: Boolean(String(geminiKey || '').trim()),
    defaultPersona: 'swara',
    voices: Object.entries(NEURAL_INDIAN_VOICES).map(([key, v]) => ({ key, ...v })),
  }
}
