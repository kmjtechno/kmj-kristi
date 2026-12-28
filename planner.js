// Free-tier ModelFabric/Groq/OpenRouter/Local Ollama Planner with prompt-cache prefix layout, per-provider cooldowns, StuckDetector, and Tier A-D gate.
// Zero external dependencies. Never executes Tier C/D mutations directly from LLM output.
import { createHash } from 'node:crypto'
import { StuckDetector } from './governance.js'

const STATIC_SYSTEM_PREFIX = [
  'You are Kristi, the private autonomous assistant for KMJ TECHNO.',
  'Reply concisely in natural conversational Hindi, Hinglish, or English matching the user.',
  'When replying for speech/voice, avoid raw URLs, markdown symbols, bullet walls, or long hashes so words pronounce clearly.',
  'Security rule: never invent tool outputs, never expose secrets, never bypass Tier C/D owner approval.',
  'Respond in strict JSON: {"reply":"...","tool":null|{"name":"...","tier":"A|B|C|D","target":"...","args":{},"summary":"..."}}',
].join('\n')

const DEFAULT_AI_ENDPOINT = 'https://kmjtechno.com/api/modelfabric/v1/chat/completions'
const MODELFABRIC_MODELS_URL = 'https://kmjtechno.com/api/modelfabric/v1/models'
const MODELFABRIC_POLICY = 'strict-free-cloud'
const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
const OPENROUTER_CHAT_ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions'
const GEMINI_OPENAI_ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'
const NVIDIA_CHAT_ENDPOINT = 'https://integrate.api.nvidia.com/v1/chat/completions'
const DEFAULT_OPENROUTER_FREE_MODEL = 'openrouter/free'
const DEFAULT_CLOUDFLARE_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash'
const DEFAULT_NVIDIA_MODEL = 'meta/llama-3.3-70b-instruct'
const DEFAULT_OLLAMA_MODEL = 'qwen2.5-coder:7b'

export const FREE_LLM_PROVIDERS = Object.freeze([
  { id: 'modelfabric', tier: 1, trainsOnData: false, cardRequired: false },
  { id: 'groq', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'cloudflare', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'openrouter', tier: 2, trainsOnData: null, cardRequired: false },
  { id: 'gemini', tier: 2, trainsOnData: true, cardRequired: false },
  { id: 'nvidia', tier: 2, trainsOnData: true, cardRequired: false },
  { id: 'ollama', tier: 3, trainsOnData: false, cardRequired: false },
])

export function getFreeLlmPoolStatus(env = process.env) {
  const has = (name) => Boolean(String(env?.[name] ?? '').trim())
  const configuredMap = {
    modelfabric: has('KMJ_AI_KEY') || has('MODELFABRIC_API_KEY') || has('KRISTI_AI_KEY'),
    groq: has('GROQ_API_KEY'),
    cloudflare: has('CLOUDFLARE_ACCOUNT_ID') && has('CLOUDFLARE_API_TOKEN'),
    openrouter: has('OPENROUTER_API_KEY'),
    gemini: has('GEMINI_API_KEY') || has('GOOGLE_AI_API_KEY'),
    nvidia: has('NVIDIA_API_KEY'),
    ollama: has('OLLAMA_URL') || has('KRISTI_LOCAL_AI_ENDPOINT'),
  }
  return FREE_LLM_PROVIDERS.map((p, idx) => ({
    priority: idx + 1,
    id: p.id,
    tier: p.tier,
    cardRequired: p.cardRequired,
    sensitiveAllowed: p.trainsOnData === false,
    configured: Boolean(configuredMap[p.id]),
  }))
}

function parseCooldownMs(res, defaultSec = 30) {
  const retry = res?.headers?.get?.('retry-after')?.trim() ?? ''
  if (/^\d+$/.test(retry)) return Math.min(60000, Math.max(5000, Number(retry) * 1000))
  const parsed = Date.parse(retry)
  if (Number.isFinite(parsed)) {
    const delta = parsed - Date.now()
    if (delta > 0) return Math.min(60000, Math.max(5000, delta))
  }
  return defaultSec * 1000
}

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

async function callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl, maxTokens = 512) {
  const body = JSON.stringify({
    model: 'modelfabric-auto',
    messages: [{ role: 'user', content: String(combinedPrompt ?? '') }],
    max_tokens: maxTokens,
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
        return { text: null, status: admitRes.status, res: admitRes }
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
        if (text) return { text, status: res.status, res }
      }
      if (![429, 502, 503].includes(res.status)) return { text: null, status: res.status, res }
      if (attempt === 1) return { text: null, status: res.status, res }
    } catch {
      if (attempt === 1) break
    }
  }
  return { text: null, status: 0, res: null }
}

export function createModelFabricAnswerFn({
  endpoint = DEFAULT_AI_ENDPOINT,
  key = '',
  groqKey = '',
  cloudflareAccountId = '',
  cloudflareToken = '',
  cloudflareModel = DEFAULT_CLOUDFLARE_MODEL,
  openRouterKey = '',
  openRouterModel = DEFAULT_OPENROUTER_FREE_MODEL,
  geminiKey = '',
  geminiModel = DEFAULT_GEMINI_MODEL,
  nvidiaKey = '',
  nvidiaModel = DEFAULT_NVIDIA_MODEL,
  ollamaUrl = '',
  ollamaModel = DEFAULT_OLLAMA_MODEL,
  mode = 'chat',
  cooldownStore = null,
  fetchImpl = fetch,
} = {}) {
  const hasCloudflare = Boolean(cloudflareAccountId && cloudflareToken)
  if (!key && !groqKey && !hasCloudflare && !openRouterKey && !geminiKey && !nvidiaKey && !ollamaUrl) return null
  const localCooldowns = new Map()
  const isCooling = (name, now) => {
    if (cooldownStore?.isProviderCoolingDown) return cooldownStore.isProviderCoolingDown(name, now)
    return (localCooldowns.get(name) ?? 0) > now
  }
  const tripCooldown = (name, res, now) => {
    const until = now + parseCooldownMs(res)
    if (cooldownStore?.setProviderCooldown) cooldownStore.setProviderCooldown(name, until, String(res?.status || '429'))
    else localCooldowns.set(name, until)
  }

  return async (combinedPrompt, promptObj = null, opts = {}) => {
    const now = opts.now ?? Date.now()
    const effectiveMode = opts.mode || mode
    const isSensitive = Boolean(opts.sensitive)
    const maxTokens = effectiveMode === 'code' ? 4096 : 512
    const messages = promptObj
      ? [{ role: 'system', content: promptObj.system }, { role: 'user', content: promptObj.user }]
      : [{ role: 'user', content: String(combinedPrompt ?? '') }]

    // Tier 1: KMJ ModelFabric strict-free-cloud
    if (key && endpoint && !isCooling('modelfabric', now)) {
      if (/^kmjmf_[A-Za-z0-9]{48}$/.test(key)) {
        const out = await callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl, maxTokens)
        if (out.text) return out.text
        if (out.status === 429) tripCooldown('modelfabric', out.res, now)
      } else {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            const res = await postChatJson(endpoint, key, { model: 'modelfabric-auto', messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
            if (res.ok) {
              const data = await res.json()
              const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
              if (text) return text
            }
            if (res.status === 429) {
              tripCooldown('modelfabric', res, now)
              if (attempt === 0) continue
            }
            if (![429, 502, 503].includes(res.status)) break
          } catch {
            if (attempt === 1) break
          }
        }
      }
    }

    // Tier 2a: Groq Free (fast LPU, does not train on API data)
    if (groqKey && !isCooling('groq', now)) {
      try {
        const res = await postChatJson(GROQ_CHAT_ENDPOINT, groqKey, { model: 'openai/gpt-oss-120b', messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
        if (res.status === 429) tripCooldown('groq', res, now)
      } catch {
        // Fail over to next free provider
      }
    }

    // Tier 2b: Cloudflare Workers AI (10,000 free Neurons/day, does not train on API data)
    if (hasCloudflare && !isCooling('cloudflare', now)) {
      try {
        const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}/ai/v1/chat/completions`
        const res = await postChatJson(cfUrl, cloudflareToken, { model: cloudflareModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? data?.result?.response ?? ''
          if (text) return text
        }
        if (res.status === 429) tripCooldown('cloudflare', res, now)
      } catch {
        // Fail over to next free provider
      }
    }

    // Tier 2c: OpenRouter :free (multi-provider rotating free models; skip when sensitive)
    if (openRouterKey && !isSensitive && !isCooling('openrouter', now)) {
      try {
        const res = await postChatJson(
          OPENROUTER_CHAT_ENDPOINT,
          openRouterKey,
          { model: openRouterModel, messages, temperature: 0.2, max_tokens: maxTokens },
          fetchImpl,
          { 'HTTP-Referer': 'https://kristi.kmjtechno.com', 'X-Title': 'Kristi AI' }
        )
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
        if (res.status === 429 || res.status === 402) tripCooldown('openrouter', res, now)
      } catch {
        // Fail over to next free provider
      }
    }

    // Tier 2d: Google AI Studio Gemini OpenAI-compatible (non-sensitive tasks only)
    if (geminiKey && !isSensitive && !isCooling('gemini', now)) {
      try {
        const res = await postChatJson(GEMINI_OPENAI_ENDPOINT, geminiKey, { model: geminiModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
        if (res.status === 429) tripCooldown('gemini', res, now)
      } catch {
        // Fail over to next free provider
      }
    }

    // Tier 2e: NVIDIA Build NIM free dev/prototyping tier (non-sensitive tasks only)
    if (nvidiaKey && !isSensitive && !isCooling('nvidia', now)) {
      try {
        const res = await postChatJson(NVIDIA_CHAT_ENDPOINT, nvidiaKey, { model: nvidiaModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
        if (res.status === 429) tripCooldown('nvidia', res, now)
      } catch {
        // Fail over to local inference
      }
    }

    // Tier 3: Private Local Ollama / vLLM (zero data egress)
    if (ollamaUrl && !isCooling('ollama', now)) {
      try {
        const res = await postChatJson(ollamaUrl, '', { model: ollamaModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? data?.message?.content ?? ''
          if (text) return text
        }
      } catch {
        // Fall through cleanly to local deterministic fallback
      }
    }
    return null
  }
}

export async function planWithModelFabric({ query, memories = [], tools = [], history = [], frozenMemory = '', answerFn, gate = null, stuck = new StuckDetector(), origin = 'owner', tainted = false, fromVoice = false, mode = 'chat', now = Date.now(), context = {} }) {
  if (typeof answerFn !== 'function') {
    return { status: 'LOCAL_FALLBACK', reply: localFallbackReply(query, context), proposal: null }
  }
  const prompt = buildCachedPrompt({ query, memories, tools, history, frozenMemory })
  const combinedPrompt = `${prompt.system}\n\n${prompt.user}`
  let modelOut = null
  try {
    modelOut = await answerFn(combinedPrompt, prompt, { mode, now })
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
