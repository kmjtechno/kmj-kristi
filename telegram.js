// Zero-dependency Node.js 24 Telegram Bot API adapter with 1-tap Tier-C inline approvals & Groq Whisper Hinglish STT.
// Strictly owner-only: ignores any message or callback whose chat/user ID does not match ownerChatId.
import { routeOwnerMessage } from './router.js'

const TG_API = 'https://api.telegram.org'
const GROQ_STT_URL = 'https://api.groq.com/openai/v1/audio/transcriptions'
const MAX_VOICE_BYTES = 20 * 1024 * 1024
const KMJ_VOICE_PROMPT = 'KMJ TECHNO, Kristi AI, CodeBridge, Main Platform, OmniDesk, CineCore, Calibration Studio, ModelFabric, Groq, OpenRouter, server status, dev fleet, SEO audit, yaad rakho, naya project banao.'

export function approvalKeyboard(proposal) {
  if (!proposal?.callbackData || Buffer.byteLength(proposal.callbackData, 'utf8') > 64) {
    throw Error('Invalid Telegram callback_data')
  }
  return {
    inline_keyboard: [[
      { text: 'Approve (1-Tap)', callback_data: proposal.callbackData },
      { text: 'Reject', callback_data: `no:${proposal.id}` },
    ]],
  }
}

export function evaluateVoiceConfidence(verboseJson) {
  const text = String(verboseJson?.text ?? '').trim()
  if (!text) return { ok: false, reason: 'EMPTY_TRANSCRIPT', text: '' }
  const segments = Array.isArray(verboseJson?.segments) ? verboseJson.segments : []
  if (segments.length) {
    const avgLogprob = segments.reduce((s, g) => s + (Number(g.avg_logprob) || 0), 0) / segments.length
    const maxNoSpeech = Math.max(...segments.map(g => Number(g.no_speech_prob) || 0))
    if (avgLogprob < -0.5 || maxNoSpeech > 0.6) {
      return { ok: false, reason: 'LOW_VOICE_CONFIDENCE', avgLogprob, maxNoSpeech, text }
    }
  }
  return { ok: true, text }
}

export async function transcribeVoiceGroq({ audioBytes, filename = 'voice.ogg', groqApiKey, language = 'hi', request = fetch }) {
  if (!groqApiKey) throw Error('GROQ_API_KEY_MISSING')
  if (!audioBytes || audioBytes.byteLength === 0 || audioBytes.byteLength > MAX_VOICE_BYTES) {
    throw Error('INVALID_AUDIO_SIZE')
  }
  const form = new FormData()
  form.append('file', new Blob([audioBytes], { type: 'audio/ogg' }), filename)
  form.append('model', 'whisper-large-v3')
  form.append('language', language)
  form.append('temperature', '0')
  form.append('response_format', 'verbose_json')
  form.append('prompt', KMJ_VOICE_PROMPT)

  const res = await request(GROQ_STT_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + groqApiKey },
    body: form,
    signal: AbortSignal.timeout(30000),
    redirect: 'error',
  })
  if (!res.ok) throw Object.assign(Error('GROQ_STT_HTTP_' + res.status), { status: res.status })
  const data = await res.json()
  return evaluateVoiceConfidence(data)
}

export class TelegramJarvis {
  constructor({ botToken, ownerChatId, groqApiKey = null, request = fetch }) {
    if (!botToken || !ownerChatId) throw Error('botToken and ownerChatId required')
    this.botToken = String(botToken)
    this.ownerChatId = String(ownerChatId)
    this.groqApiKey = groqApiKey ? String(groqApiKey) : null
    this.request = request
    this.offset = 0
  }

  async call(method, body) {
    const res = await this.request(`${TG_API}/bot${this.botToken}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(35000),
      redirect: 'error',
    })
    if (!res.ok) throw Error(`TELEGRAM_${method}_HTTP_${res.status}`)
    const data = await res.json()
    if (!data?.ok) throw Error(`TELEGRAM_${method}_FAILED`)
    return data.result
  }

  async sendMessage(text, replyMarkup = null) {
    const payload = { chat_id: this.ownerChatId, text: String(text).slice(0, 4000) }
    if (replyMarkup) payload.reply_markup = replyMarkup
    return this.call('sendMessage', payload)
  }

  async sendApprovalCard(proposal, summary) {
    return this.sendMessage(
      `[Tier ${proposal.tier} Approval Required]\nAction: ${proposal.action}\nTarget: ${proposal.target}\n${summary || ''}`.trim(),
      approvalKeyboard(proposal)
    )
  }

  async downloadVoice(fileId) {
    const meta = await this.call('getFile', { file_id: fileId })
    if (!meta?.file_path) throw Error('TELEGRAM_FILE_PATH_MISSING')
    if (meta.file_size && meta.file_size > MAX_VOICE_BYTES) throw Error('TELEGRAM_VOICE_TOO_LARGE')
    const res = await this.request(`${TG_API}/file/bot${this.botToken}/${meta.file_path}`, {
      method: 'GET',
      signal: AbortSignal.timeout(30000),
      redirect: 'error',
    })
    if (!res.ok) throw Error(`TELEGRAM_DOWNLOAD_HTTP_${res.status}`)
    return new Uint8Array(await res.arrayBuffer())
  }

  async handleUpdate(update, ctx) {
    const now = ctx.now ?? Date.now()

    // 1. Handle 1-tap inline approval button clicks
    if (update?.callback_query) {
      const cq = update.callback_query
      const chatId = String(cq.message?.chat?.id ?? cq.from?.id ?? '')
      if (chatId !== this.ownerChatId) return { ignored: true, reason: 'UNAUTHORIZED_CHAT' }
      const data = String(cq.data ?? '')
      let replyText = 'Invalid action.'
      try {
        const okMatch = data.match(/^ok:([a-f0-9]{8}):([a-f0-9]{32})$/)
        const noMatch = data.match(/^no:([a-f0-9]{8})$/)
        if (okMatch && ctx.gate) {
          const approved = ctx.gate.approve(okMatch[1], okMatch[2], null, now)
          replyText = `Approved: ${approved.action} on ${approved.target}`
        } else if (noMatch && ctx.gate) {
          const rejected = ctx.gate.reject(noMatch[1], now)
          replyText = rejected ? `Rejected approval ${noMatch[1]}.` : `Approval ${noMatch[1]} already closed.`
        }
      } catch (err) {
        replyText = `Blocked: ${err.message}`
      }
      await this.call('answerCallbackQuery', { callback_query_id: cq.id, text: replyText.slice(0, 180) })
      await this.sendMessage(replyText)
      return { handled: true, type: 'callback', text: replyText }
    }

    // 2. Handle owner text or voice message
    const msg = update?.message
    if (!msg) return { ignored: true, reason: 'NO_MESSAGE' }
    if (String(msg.chat?.id ?? '') !== this.ownerChatId) {
      return { ignored: true, reason: 'UNAUTHORIZED_CHAT' }
    }

    let text = String(msg.text ?? '').trim()
    let fromVoice = false

    if (!text && msg.voice?.file_id) {
      fromVoice = true
      if (!this.groqApiKey) {
        const errMsg = 'Voice note received, but GROQ_API_KEY is not configured.'
        await this.sendMessage(errMsg)
        return { handled: true, type: 'voice_unconfigured', text: errMsg }
      }
      const bytes = await this.downloadVoice(msg.voice.file_id)
      const stt = await transcribeVoiceGroq({ audioBytes: bytes, groqApiKey: this.groqApiKey, request: this.request })
      if (!stt.ok) {
        const retryMsg = 'Voice clear nahi sunai di (low confidence). Kripya dobara bolein ya text bhejein.'
        await this.sendMessage(retryMsg)
        return { handled: true, type: 'voice_rejected', reason: stt.reason, text: retryMsg }
      }
      text = stt.text
    }

    if (!text) return { ignored: true, reason: 'UNSUPPORTED_CONTENT' }
    const routed = routeOwnerMessage(text, { ...ctx, now })
    if (!routed.llmRequired) {
      await this.sendMessage(routed.text)
      return { handled: true, type: 'deterministic', fromVoice, routed }
    }
    // v8.2: Execute 0-LLM-token instant Jarvis actions (full system audit, auto-fix, vitals, 24x7 worker) on Telegram too
    if (ctx.kristiDeps) {
      try {
        const { tryJarvisInstantAction } = await import('./jarvis-core.js')
        const instant = await tryJarvisInstantAction(text, {
          ...ctx.kristiDeps,
          remote: ctx.remote,
          queue: ctx.queue,
          memory: ctx.memory,
          gate: ctx.gate,
        })
        if (instant?.reply) {
          await this.sendMessage(instant.reply)
          return { handled: true, type: 'jarvis_instant', route: instant.route, fromVoice, routed, text: instant.reply }
        }
      } catch (err) {
        await this.sendMessage(`Jarvis action error: ${String(err?.message || err).slice(0, 300)}`)
        return { handled: true, type: 'jarvis_error', fromVoice, routed }
      }
    }
    // v8.2: Fast ModelFabric AI reply on Telegram when answerFn is wired
    if (typeof ctx.answerFn === 'function') {
      try {
        const reply = await ctx.answerFn(text, { mode: 'chat' })
        const cleanReply = String(reply || '').trim() || 'Done.'
        await this.sendMessage(cleanReply)
        return { handled: true, type: 'llm_reply', fromVoice, routed, text: cleanReply }
      } catch (err) {
        const errMsg = `Kristi AI temporarily unavailable: ${String(err?.message || err).slice(0, 240)}`
        await this.sendMessage(errMsg)
        return { handled: true, type: 'llm_error', fromVoice, routed, text: errMsg }
      }
    }
    return { handled: true, type: 'llm_escalate', fromVoice, routed }
  }

  async pollOnce(ctx, timeoutSec = 25) {
    const updates = await this.call('getUpdates', {
      offset: this.offset,
      timeout: timeoutSec,
      allowed_updates: ['message', 'callback_query'],
    })
    const results = []
    for (const u of updates) {
      if (Number.isSafeInteger(u.update_id) && u.update_id >= this.offset) {
        this.offset = u.update_id + 1
      }
      results.push(await this.handleUpdate(u, ctx))
    }
    return results
  }
}
