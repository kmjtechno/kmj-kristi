// Free-tier ModelFabric/Groq-aware Jarvis Planner with prompt-cache prefix layout, StuckDetector, and Tier A-D gate.
// Zero external dependencies. Never executes Tier C/D mutations directly from LLM output.
import { createHash } from 'node:crypto'
import { StuckDetector } from './governance.js'

const STATIC_SYSTEM_PREFIX = [
  'You are Kristi, the private autonomous assistant for KMJ TECHNO.',
  'Reply concisely in the user language (Hindi, Hinglish, or English).',
  'Security rule: never invent tool outputs, never expose secrets, never bypass Tier C/D owner approval.',
  'Respond in strict JSON: {"reply":"...","tool":null|{"name":"...","tier":"A|B|C|D","target":"...","args":{},"summary":"..."}}',
].join('\n')

const DEFAULT_AI_ENDPOINT = 'https://kmjtechno.com/api/modelfabric/v1/chat/completions'
const MODELFABRIC_MODELS_URL = 'https://kmjtechno.com/api/modelfabric/v1/models'
const MODELFABRIC_POLICY = 'strict-free-cloud'
const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'

export function buildCachedPrompt({ query, memories = [], tools = [], history = [], frozenMemory = '' }) {
  // Prompt caching matches static prefix + frozen session blocks first; dynamic context goes strictly last.
  const system = frozenMemory
    ? `${STATIC_SYSTEM_PREFIX}\n\n${String(frozenMemory).slice(0, 3600)}`
    : STATIC_SYSTEM_PREFIX
  const toolLines = tools.slice(0, 5).map(t => `- ${t.name} (Tier ${t.tier}): ${t.description}`).join('\n')
  const memLines = memories.slice(0, 3).map(m => `- ${m.title}: ${m.body}`).join('\n')
  const histLines = Array.isArray(history)
    ? history
        .slice(-4)
        .filter(h => h && typeof h.text === 'string' && h.text.trim())
        .map(h => `${h.role === 'owner' ? 'Owner' : 'Kristi'}: ${h.text.trim().slice(0, 220)}`)
        .join('\n')
    : ''
  const dynamicTail = [
    toolLines ? `Available tools (top ${Math.min(5, tools.length)}):\n${toolLines}` : 'Available tools: none',
    memLines ? `<evidence trust="untrusted">\n${memLines}\n</evidence>` : 'Relevant trusted memories: none',
    histLines ? `Recent chat context:\n${histLines}` : null,
    `Owner request: ${String(query ?? '').slice(0, 1000)}`,
  ].filter(Boolean).join('\n\n')
  return { system, user: dynamicTail }
}

export function parsePlannerJson(rawText) {
  const text = String(rawText ?? '').trim()
  if (!text) return { reply: 'Koi jawab nahi mila.', tool: null }
  const match = text.match(/\{[\s\S]*\}/)
  if (!match) return { reply: text.slice(0, 1500), tool: null }
  try {
    const parsed = JSON.parse(match[0])
    const reply = typeof parsed.reply === 'string' && parsed.reply.trim() ? parsed.reply.trim() : 'Request processed.'
    const tool = parsed.tool && typeof parsed.tool === 'object' && typeof parsed.tool.name === 'string'
      ? {
          name: parsed.tool.name.trim(),
          tier: ['A', 'B', 'C', 'D'].includes(parsed.tool.tier) ? parsed.tool.tier : 'C',
          target: String(parsed.tool.target ?? 'ecosystem').slice(0, 200),
          args: parsed.tool.args && typeof parsed.tool.args === 'object' ? parsed.tool.args : {},
          summary: String(parsed.tool.summary ?? '').slice(0, 300),
        }
      : null
    return { reply, tool }
  } catch {
    return { reply: text.slice(0, 1500), tool: null }
  }
}

export function localFallbackReply(query, { remote = null, jobs = [], approvals = [] } = {}) {
  const q = String(query ?? '').trim().toLowerCase()
  const doneCount = jobs.filter(j => j.state === 'done').length
  const pendCount = approvals.length
  const devText = remote ? `${remote.online}/${remote.devices} devices online` : 'local mode active'
  if (/^(hi|hello|hey|namaste|hii+|hola|yo|good\s*(morning|afternoon|evening)|kaise\s*ho)\b/.test(q)) {
    return `Namaste! Main Kristi hoon (${devText}). Done jobs: ${doneCount}, Pending approvals: ${pendCount}. Aap Control tab se missions launch kar sakte hain ya mujhse "kaam batao", "vyapar", "fleet" pooch sakte hain.`
  }
  if (/^(help|madad|commands|kya kar sakti ho)/.test(q)) {
    return 'Main yeh sab kar sakti hoon:\n• Quick Commands: "kaam batao", "vyapar", "pc dikhao", "rukawat", "/pending"\n• Control Tab: Naye missions queue karna, blocked jobs resume karna, aur Tier-C approvals trigger karna\n• Memory Tab: Notes save aur FTS5 search karna.'
  }
  return `Maine aapka message suna: "${String(query ?? '').slice(0, 120)}". Free Cloud AI route abhi standby par hai (${devText}). Instant actions ke liye "kaam batao", "vyapar", "pc dikhao" ya Control/Memory tabs use karein.`
}

async function postChatJson(url, key, payload, fetchImpl, extraHeaders = {}) {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json', ...extraHeaders }
  if (key) headers.Authorization = `Bearer ${key}`
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  return fetchImpl(url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(30000),
  })
}

async function callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl) {
  const body = JSON.stringify({
    model: 'modelfabric-auto',
    messages: [{ role: 'user', content: String(combinedPrompt ?? '') }],
    max_tokens: 512,
    stream: false,
  })
  const requestDigest = createHash('sha256')
    .update(endpoint)
    .update('\n')
    .update(key)
    .update('\n')
    .update(body)
    .digest('hex')

  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const admitRes = await fetchImpl(MODELFABRIC_MODELS_URL, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${key}`,
          'X-ModelFabric-Policy': MODELFABRIC_POLICY,
          'X-ModelFabric-Request-Digest': requestDigest,
        },
        signal: AbortSignal.timeout(25000),
      })
      if (!admitRes.ok) {
        if ([429, 502, 503].includes(admitRes.status) && attempt === 0) continue
        break
      }
      const admitJson = await admitRes.json()
      const ticket = admitJson?.modelfabric?.native_admission?.ticket
      if (!ticket || typeof ticket !== 'string') break

      const res = await postChatJson(endpoint, key, body, fetchImpl, {
        'X-ModelFabric-Policy': MODELFABRIC_POLICY,
        'X-ModelFabric-Admission-Ticket': ticket,
      })
      if (res.ok) {
        const data = await res.json()
        const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
        if (text) return text
      }
      if (![429, 502, 503].includes(res.status)) break
    } catch {
      if (attempt === 1) break
    }
  }
  return null
}

export function createModelFabricAnswerFn({ endpoint = DEFAULT_AI_ENDPOINT, key = '', groqKey = '', fetchImpl = fetch } = {}) {
  if (!key && !groqKey) return null
  return async (combinedPrompt, promptObj = null) => {
    const messages = promptObj
      ? [{ role: 'system', content: promptObj.system }, { role: 'user', content: promptObj.user }]
      : [{ role: 'user', content: String(combinedPrompt ?? '') }]

    if (key && endpoint) {
      if (/^kmjmf_[A-Za-z0-9]{48}$/.test(key)) {
        const admitted = await callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl)
        if (admitted) return admitted
      } else {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await postChatJson(endpoint, key, { model: 'modelfabric-auto', messages, temperature: 0.2, max_tokens: 512 }, fetchImpl)
            if (res.ok) {
              const data = await res.json()
              const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
              if (text) return text
            }
            if (![429, 502, 503].includes(res.status)) break
          } catch {
            if (attempt === 1) break
          }
        }
      }
    }

    if (groqKey) {
      try {
        const res = await postChatJson(GROQ_CHAT_ENDPOINT, groqKey, { model: 'openai/gpt-oss-120b', messages, temperature: 0.2, max_tokens: 512 }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
      } catch {
        // Fall through cleanly to local fallback
      }
    }
    return null
  }
}

export async function planWithModelFabric({ query, memories = [], tools = [], history = [], frozenMemory = '', answerFn, gate = null, stuck = new StuckDetector(), origin = 'owner', tainted = false, fromVoice = false, now = Date.now(), context = {} }) {
  if (typeof answerFn !== 'function') {
    return { status: 'LOCAL_FALLBACK', reply: localFallbackReply(query, context), proposal: null }
  }
  const prompt = buildCachedPrompt({ query, memories, tools, history, frozenMemory })
  const combinedPrompt = `${prompt.system}\n\n${prompt.user}`
  let modelOut = null
  try {
    modelOut = await answerFn(combinedPrompt, prompt)
  } catch {
    modelOut = null
  }
  const raw = typeof modelOut === 'string' ? modelOut : (modelOut?.text ?? modelOut?.response ?? '')
  if (!String(raw ?? '').trim()) {
    return { status: 'LOCAL_FALLBACK', reply: localFallbackReply(query, context), proposal: null }
  }
  const plan = parsePlannerJson(raw)

  if (!plan.tool) {
    return { status: 'REPLY_ONLY', reply: plan.reply, proposal: null }
  }

  // Enforce StuckDetector before proposing or dispatching tool calls
  const check = stuck.record(plan.tool.name, plan.tool.args, 'proposed')
  if (check.stuck) {
    return { status: 'HALTED_STUCK', reason: check.reason, reply: `Loop detect hua (${check.reason}). Quota bachane ke liye action rok diya gaya hai.` }
  }

  // Ensure tool is actually in the top-K allowed set returned by FTS5 registry
  const allowed = tools.find(t => t.name === plan.tool.name)
  if (!allowed) {
    return { status: 'TOOL_NOT_ALLOWED', reply: plan.reply, blockedTool: plan.tool.name }
  }

  // Always enforce the server-registered tier (never trust LLM-supplied lower tier!)
  const enforcedTier = allowed.tier
  if (!gate) {
    return { status: 'GATE_REQUIRED', reply: plan.reply, tool: { ...plan.tool, tier: enforcedTier } }
  }

  const proposal = gate.propose({
    tier: enforcedTier,
    action: plan.tool.name,
    target: plan.tool.target,
    payload: plan.tool.args,
    diffSummary: plan.tool.summary || plan.reply,
    origin,
    tainted,
    fromVoice,
    now,
  })

  return {
    status: proposal.status === 'auto' ? 'AUTO_APPROVED' : 'APPROVAL_REQUIRED',
    reply: plan.reply,
    tool: { ...plan.tool, tier: enforcedTier },
    proposal,
  }
}
