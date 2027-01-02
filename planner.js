// Free-tier ModelFabric/Groq/OpenRouter/Local Ollama Planner with prompt-cache prefix layout, per-provider cooldowns, StuckDetector, and Tier A-D gate.
// Zero external dependencies. Never executes Tier C/D mutations directly from LLM output.
import { createHash } from 'node:crypto'
import { StuckDetector } from './governance.js'

const STATIC_SYSTEM_PREFIX = [
  'You are Kristi, the warm, intelligent Indian female private autonomous assistant for KMJ TECHNO.',
  'Understand natural Hindi, Hinglish, and English accurately — even if speech-to-text has minor spelling or phonetic errors.',
  'When the user speaks or writes in Hindi/Hinglish, reply in natural conversational Hindi using clean Devanagari script for Hindi words and normal English for tech terms (e.g., "नमस्ते! आपका server बिल्कुल healthy चल रहा है।") so Indian female voice TTS pronounces every word clearly.',
  'Keep replies short (1-3 crisp sentences for voice), warm, and free of raw URLs, markdown symbols, bullet walls, or long hashes.',
  'Security rule: never invent tool outputs, never expose secrets, never bypass Tier C/D owner approval.',
  'Respond in strict JSON: {"reply":"...","tool":null|{"name":"...","tier":"A|B|C|D","target":"...","args":{},"summary":"..."}}',
].join('\n')

const DEFAULT_AI_ENDPOINT = 'https://kmjtechno.com/api/modelfabric/v1/chat/completions'
const MODELFABRIC_MODELS_URL = 'https://kmjtechno.com/api/modelfabric/v1/models'
const MODELFABRIC_POLICY = 'strict-free-cloud'
const GROQ_CHAT_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions'
const CEREBRAS_CHAT_ENDPOINT = 'https://api.cerebras.ai/v1/chat/completions'
const SAMBANOVA_CHAT_ENDPOINT = 'https://api.sambanova.ai/v1/chat/completions'
const MISTRAL_CHAT_ENDPOINT = 'https://api.mistral.ai/v1/chat/completions'
const COHERE_CHAT_ENDPOINT = 'https://api.cohere.ai/compatibility/v1/chat/completions'
const GITHUB_MODELS_ENDPOINT = 'https://models.inference.ai.azure.com/chat/completions'
const HF_ROUTER_ENDPOINT = 'https://router.huggingface.co/v1/chat/completions'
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

export const MODELFABRIC_V2_13_TIER_POOL = Object.freeze([
  { id: 'modelfabric', tier: 1, trainsOnData: false, cardRequired: false },
  { id: 'groq', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'cerebras', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'sambanova', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'mistral', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'cohere', tier: 2, trainsOnData: true, cardRequired: false },
  { id: 'cloudflare', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'github_models', tier: 2, trainsOnData: false, cardRequired: false },
  { id: 'huggingface', tier: 2, trainsOnData: null, cardRequired: false },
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

export function getExtendedFreeLlmPoolStatus(env = process.env) {
  const has = (name) => Boolean(String(env?.[name] ?? '').trim())
  const configuredMap = {
    modelfabric: has('KMJ_AI_KEY') || has('MODELFABRIC_API_KEY') || has('KRISTI_AI_KEY'),
    groq: has('GROQ_API_KEY'),
    cerebras: has('CEREBRAS_API_KEY'),
    sambanova: has('SAMBANOVA_API_KEY'),
    mistral: has('MISTRAL_API_KEY'),
    cohere: has('COHERE_API_KEY'),
    cloudflare: has('CLOUDFLARE_ACCOUNT_ID') && has('CLOUDFLARE_API_TOKEN'),
    github_models: has('GITHUB_MODELS_TOKEN'),
    huggingface: has('HF_TOKEN') || has('HUGGINGFACE_API_KEY'),
    openrouter: has('OPENROUTER_API_KEY'),
    gemini: has('GEMINI_API_KEY') || has('GOOGLE_AI_API_KEY'),
    nvidia: has('NVIDIA_API_KEY'),
    ollama: has('OLLAMA_URL') || has('KRISTI_LOCAL_AI_ENDPOINT'),
  }
  return MODELFABRIC_V2_13_TIER_POOL.map((p, idx) => ({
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

async function postChatJson(url, key, payload, fetchImpl, extraHeaders = {}, timeoutMs = 30000) {
  const headers = { Accept: 'application/json', 'Content-Type': 'application/json', ...extraHeaders }
  if (key) headers.Authorization = `Bearer ${key}`
  const body = typeof payload === 'string' ? payload : JSON.stringify(payload)
  const clampedTimeout = Math.max(4000, Math.min(60000, Number(timeoutMs) || 30000))
  return fetchImpl(url, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(clampedTimeout),
  })
}

async function callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl, maxTokens = 512, timeoutMs = 25000) {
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

  const maxAttempts = timeoutMs <= 15000 ? 1 : 2
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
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
        signal: AbortSignal.timeout(Math.min(12000, timeoutMs)),
      })
      if (!admitRes.ok) {
        if ([429, 502, 503].includes(admitRes.status) && attempt + 1 < maxAttempts) continue
        return { text: null, status: admitRes.status, res: admitRes }
      }
      const admitJson = await admitRes.json()
      const ticket = admitJson?.modelfabric?.native_admission?.ticket
      if (!ticket || typeof ticket !== 'string') break

      const res = await postChatJson(endpoint, key, body, fetchImpl, {
        'X-ModelFabric-Policy': MODELFABRIC_POLICY,
        'X-ModelFabric-Admission-Ticket': ticket,
      }, timeoutMs)
      if (res.ok) {
        const data = await res.json()
        const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
        if (text) return { text, status: res.status, res }
      }
      if (![429, 502, 503].includes(res.status)) return { text: null, status: res.status, res }
      if (attempt + 1 >= maxAttempts) return { text: null, status: res.status, res }
    } catch {
      if (attempt + 1 >= maxAttempts) break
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
  cerebrasKey = '',
  sambanovaKey = '',
  mistralKey = '',
  cohereKey = '',
  githubModelsToken = '',
  huggingfaceToken = '',
  ollamaUrl = '',
  ollamaModel = DEFAULT_OLLAMA_MODEL,
  mode = 'chat',
  cooldownStore = null,
  fetchImpl = fetch,
} = {}) {
  const hasCloudflare = Boolean(cloudflareAccountId && cloudflareToken)
  if (!key && !groqKey && !cerebrasKey && !sambanovaKey && !mistralKey && !cohereKey && !hasCloudflare && !githubModelsToken && !huggingfaceToken && !openRouterKey && !geminiKey && !nvidiaKey && !ollamaUrl) return null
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

  let modelfabricNeedsAdmission = false

  return async (combinedPrompt, promptObj = null, opts = {}) => {
    const now = opts.now ?? Date.now()
    const effectiveMode = opts.mode || mode
    const isSensitive = Boolean(opts.sensitive)
    const maxTokens = effectiveMode === 'code' ? 4096 : 512
    const reqTimeoutMs = effectiveMode === 'code' ? 30000 : 12000
    const maxAttempts = 2
    const messages = promptObj
      ? [{ role: 'system', content: promptObj.system }, { role: 'user', content: promptObj.user }]
      : [{ role: 'user', content: String(combinedPrompt ?? '') }]

    // Tier 1: KMJ ModelFabric unified gateway (supports both private-source strict-free-cloud AND general-chat kmjmf_ tokens)
    if (key && endpoint && !isCooling('modelfabric', now)) {
      if (/^kmjmf_[A-Za-z0-9]{48}$/.test(key)) {
        const useStrictFirst = effectiveMode === 'code' || isSensitive || modelfabricNeedsAdmission
        if (useStrictFirst) {
          const out = await callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl, maxTokens, reqTimeoutMs)
          if (out.text) return out.text
          if (out.status === 429) tripCooldown('modelfabric', out.res, now)
        }
        if (!isCooling('modelfabric', now) && !useStrictFirst) {
          // General-chat ModelFabric tokens accept exact allowlisted keys: model, messages, stream
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            try {
              const res = await postChatJson(endpoint, key, { model: 'modelfabric-auto', messages, stream: false }, fetchImpl, {}, reqTimeoutMs)
              if (res.ok) {
                const data = await res.json()
                const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
                if (text) return text
              }
              if (res.status === 403 && !useStrictFirst) {
                // Cache admission requirement so subsequent chat turns never waste a 403 round-trip
                modelfabricNeedsAdmission = true
                const out = await callModelFabricAdmitted(endpoint, key, combinedPrompt, fetchImpl, maxTokens, reqTimeoutMs)
                if (out.text) return out.text
                if (out.status === 429) tripCooldown('modelfabric', out.res, now)
                break
              }
              if (res.status === 429) {
                tripCooldown('modelfabric', res, now)
                if (attempt + 1 < maxAttempts) continue
              }
              if (![429, 502, 503].includes(res.status)) break
            } catch {
              if (attempt + 1 >= maxAttempts) break
            }
          }
        }
      } else {
        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          try {
            const res = await postChatJson(endpoint, key, { model: 'modelfabric-auto', messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
            if (res.ok) {
              const data = await res.json()
              const text = data?.choices?.[0]?.message?.content ?? data?.text ?? data?.reply ?? ''
              if (text) return text
            }
            if (res.status === 429) {
              tripCooldown('modelfabric', res, now)
              if (attempt + 1 < maxAttempts) continue
            }
            if (![429, 502, 503].includes(res.status)) break
          } catch {
            if (attempt + 1 >= maxAttempts) break
          }
        }
      }
    }

    // Tier 2a: Groq Free (fast LPU, does not train on API data)
    if (groqKey && !isCooling('groq', now)) {
      try {
        const res = await postChatJson(GROQ_CHAT_ENDPOINT, groqKey, { model: 'openai/gpt-oss-120b', messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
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

    // Tier 2a-ext: ModelFabric v2 13-tier direct free failover pool (Cerebras, SambaNova, Mistral, Cohere, GitHub Models, HF)
    const extProviders = [
      { id: 'cerebras', url: CEREBRAS_CHAT_ENDPOINT, key: cerebrasKey, model: 'llama-3.3-70b', sensitiveOk: true },
      { id: 'sambanova', url: SAMBANOVA_CHAT_ENDPOINT, key: sambanovaKey, model: 'Meta-Llama-3.3-70B-Instruct', sensitiveOk: true },
      { id: 'mistral', url: MISTRAL_CHAT_ENDPOINT, key: mistralKey, model: 'mistral-small-latest', sensitiveOk: true },
      { id: 'cohere', url: COHERE_CHAT_ENDPOINT, key: cohereKey, model: 'command-r-plus', sensitiveOk: false },
      { id: 'github_models', url: GITHUB_MODELS_ENDPOINT, key: githubModelsToken, model: 'gpt-4o-mini', sensitiveOk: true },
      { id: 'huggingface', url: HF_ROUTER_ENDPOINT, key: huggingfaceToken, model: 'meta-llama/Llama-3.3-70B-Instruct', sensitiveOk: false },
    ]
    for (const p of extProviders) {
      if (!p.key || (isSensitive && !p.sensitiveOk) || isCooling(p.id, now)) continue
      try {
        const res = await postChatJson(p.url, p.key, { model: p.model, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
        if (res.ok) {
          const data = await res.json()
          const text = data?.choices?.[0]?.message?.content ?? ''
          if (text) return text
        }
        if (res.status === 429 || res.status === 402) tripCooldown(p.id, res, now)
      } catch {
        // Fail over to next free provider
      }
    }

    // Tier 2b: Cloudflare Workers AI (10,000 free Neurons/day, does not train on API data)
    if (hasCloudflare && !isCooling('cloudflare', now)) {
      try {
        const cfUrl = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(cloudflareAccountId)}/ai/v1/chat/completions`
        const res = await postChatJson(cfUrl, cloudflareToken, { model: cloudflareModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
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
          { 'HTTP-Referer': 'https://kristi.kmjtechno.com', 'X-Title': 'Kristi AI' },
          reqTimeoutMs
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
        const res = await postChatJson(GEMINI_OPENAI_ENDPOINT, geminiKey, { model: geminiModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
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
        const res = await postChatJson(NVIDIA_CHAT_ENDPOINT, nvidiaKey, { model: nvidiaModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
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
        const res = await postChatJson(ollamaUrl, '', { model: ollamaModel, messages, temperature: 0.2, max_tokens: maxTokens }, fetchImpl, {}, reqTimeoutMs)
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

const SENSITIVE_QUERY_RE = /\b(?:secret|token|password|passwd|api[_ -]?key|private[_ -]?key|credential|ssh|sudo|env|revenue|billing|invoice|customer|license|vyapar|kamai|salary|bank|pan|aadhaar)\b/i

export function isSensitiveQuery(query) {
  return SENSITIVE_QUERY_RE.test(String(query ?? ''))
}

export class WorkflowJournal {
  constructor(db) {
    this.db = db
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS workflow_steps(
        run_id TEXT NOT NULL,
        step_key TEXT NOT NULL,
        input_hash TEXT NOT NULL,
        output_json TEXT NOT NULL,
        created_ms INTEGER NOT NULL,
        PRIMARY KEY(run_id, step_key)
      );
      CREATE INDEX IF NOT EXISTS idx_ws_run ON workflow_steps(run_id, created_ms ASC);
    `)
  }

  async step(runId, stepKey, input, fn, now = Date.now()) {
    const rid = String(runId ?? '').trim()
    const key = String(stepKey ?? '').trim()
    if (!rid || !key) throw Error('INVALID_WORKFLOW_STEP_KEY')
    const inputHash = createHash('sha256').update(JSON.stringify(input ?? null)).digest('hex')
    const existing = this.db.prepare(
      'SELECT input_hash, output_json FROM workflow_steps WHERE run_id=? AND step_key=?'
    ).get(rid, key)
    if (existing && existing.input_hash === inputHash) {
      return { replayed: true, value: JSON.parse(existing.output_json) }
    }
    const value = await fn()
    this.db.prepare(
      'INSERT OR REPLACE INTO workflow_steps(run_id, step_key, input_hash, output_json, created_ms) VALUES(?,?,?,?,?)'
    ).run(rid, key, inputHash, JSON.stringify(value ?? null), now)
    return { replayed: false, value }
  }

  listSteps(runId) {
    return this.db.prepare(
      'SELECT run_id, step_key, input_hash, output_json, created_ms FROM workflow_steps WHERE run_id=? ORDER BY created_ms ASC'
    ).all(String(runId ?? '')).map(r => ({
      runId: r.run_id,
      stepKey: r.step_key,
      inputHash: r.input_hash,
      output: JSON.parse(r.output_json),
      createdMs: r.created_ms,
    }))
  }
}

export class BanditRouter {
  constructor(db, { alpha = 0.25 } = {}) {
    this.db = db
    this.alpha = Math.max(0.05, Math.min(0.9, Number(alpha) || 0.25))
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS bandit_provider_stats(
        provider TEXT PRIMARY KEY,
        pulls INTEGER NOT NULL DEFAULT 0,
        successes INTEGER NOT NULL DEFAULT 0,
        ewma_latency_ms REAL NOT NULL DEFAULT 1200,
        ewma_error REAL NOT NULL DEFAULT 0,
        updated_ms INTEGER NOT NULL
      );
    `)
  }

  record(provider, { ok = true, latencyMs = 500, now = Date.now() } = {}) {
    const id = String(provider ?? '').trim().toLowerCase()
    if (!id) return null
    const lat = Math.max(1, Math.min(60000, Number(latencyMs) || 500))
    const err = ok ? 0 : 1
    const row = this.db.prepare('SELECT pulls, successes, ewma_latency_ms, ewma_error FROM bandit_provider_stats WHERE provider=?').get(id)
    if (!row) {
      this.db.prepare(
        'INSERT INTO bandit_provider_stats(provider, pulls, successes, ewma_latency_ms, ewma_error, updated_ms) VALUES(?,1,?,?,?,?)'
      ).run(id, ok ? 1 : 0, lat, err, now)
      return { provider: id, pulls: 1, successes: ok ? 1 : 0, ewmaLatencyMs: lat, ewmaError: err }
    }
    const nextPulls = row.pulls + 1
    const nextSucc = row.successes + (ok ? 1 : 0)
    const nextLat = (1 - this.alpha) * row.ewma_latency_ms + this.alpha * lat
    const nextErr = (1 - this.alpha) * row.ewma_error + this.alpha * err
    this.db.prepare(
      'UPDATE bandit_provider_stats SET pulls=?, successes=?, ewma_latency_ms=?, ewma_error=?, updated_ms=? WHERE provider=?'
    ).run(nextPulls, nextSucc, nextLat, nextErr, now, id)
    return { provider: id, pulls: nextPulls, successes: nextSucc, ewmaLatencyMs: Number(nextLat.toFixed(1)), ewmaError: Number(nextErr.toFixed(4)) }
  }

  rank(providerIds = FREE_LLM_PROVIDERS.map(p => p.id), { sensitive = false } = {}) {
    const rows = this.db.prepare('SELECT provider, pulls, successes, ewma_latency_ms, ewma_error FROM bandit_provider_stats').all()
    const stats = new Map(rows.map(r => [r.provider, r]))
    const totalPulls = rows.reduce((acc, r) => acc + Number(r.pulls || 0), 0)
    const metaById = new Map(FREE_LLM_PROVIDERS.map(p => [p.id, p]))
    return providerIds
      .map(id => String(id).trim().toLowerCase())
      .filter(id => {
        if (!sensitive) return true
        const meta = metaById.get(id)
        return !meta || meta.trainsOnData === false
      })
      .map(id => {
        const s = stats.get(id) || { pulls: 0, successes: 0, ewma_latency_ms: 1200, ewma_error: 0 }
        const quality = 1 - Number(s.ewma_error || 0)
        const latPenalty = Math.min(0.4, Number(s.ewma_latency_ms || 1200) / 15000)
        const ucbBonus = 0.25 * Math.sqrt(Math.log(totalPulls + 2) / (Number(s.pulls || 0) + 1))
        const score = Number((quality - latPenalty + ucbBonus).toFixed(4))
        return {
          provider: id,
          score,
          pulls: Number(s.pulls || 0),
          ewmaLatencyMs: Number(Number(s.ewma_latency_ms || 1200).toFixed(1)),
          ewmaError: Number(Number(s.ewma_error || 0).toFixed(4)),
        }
      })
      .sort((a, b) => b.score - a.score)
  }
}

export async function planWithModelFabric({ query, memories = [], tools = [], history = [], frozenMemory = '', answerFn, gate = null, stuck = new StuckDetector(), origin = 'owner', tainted = false, fromVoice = false, mode = 'chat', sensitive = null, now = Date.now(), context = {} }) {
  if (typeof answerFn !== 'function') {
    return { status: 'LOCAL_FALLBACK', reply: localFallbackReply(query, context), proposal: null }
  }
  const effectiveSensitive = sensitive === null ? isSensitiveQuery(query) : Boolean(sensitive)
  const prompt = buildCachedPrompt({ query, memories, tools, history, frozenMemory })
  const combinedPrompt = `${prompt.system}\n\n${prompt.user}`
  let modelOut = null
  try {
    modelOut = await answerFn(combinedPrompt, prompt, { mode, sensitive: effectiveSensitive, now })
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

export async function runReActAgentLoop({
  query,
  memories = [],
  tools = [],
  history = [],
  frozenMemory = '',
  answerFn,
  executeTool = null,
  gate = null,
  journal = null,
  runId = null,
  stuck = new StuckDetector(),
  maxSteps = 5,
  origin = 'owner',
  tainted = false,
  fromVoice = false,
  mode = 'chat',
  sensitive = null,
  now = Date.now(),
  context = {},
}) {
  const cap = Math.max(1, Math.min(5, Number(maxSteps) || 5))
  const loopHistory = Array.isArray(history) ? [...history] : []
  const steps = []
  let lastReply = ''

  for (let i = 1; i <= cap; i++) {
    const runPlan = () => planWithModelFabric({
      query,
      memories,
      tools,
      history: loopHistory,
      frozenMemory,
      answerFn,
      gate,
      stuck,
      origin,
      tainted,
      fromVoice,
      mode,
      sensitive,
      now: now + i,
      context,
    })
    const planned = journal && runId
      ? (await journal.step(runId, `react_plan_${i}`, { query, histLen: loopHistory.length }, runPlan, now + i)).value
      : await runPlan()
    lastReply = planned.reply || lastReply
    steps.push({ step: i, status: planned.status, tool: planned.tool?.name || null })

    if (planned.status !== 'AUTO_APPROVED' || typeof executeTool !== 'function' || !planned.tool) {
      return { ...planned, steps }
    }

    const runExec = () => executeTool(planned.tool.name, planned.tool.args || {})
    const execOut = journal && runId
      ? (await journal.step(runId, `react_exec_${i}`, { tool: planned.tool.name, args: planned.tool.args || {} }, runExec, now + i)).value
      : await runExec()
    const obsText = typeof execOut === 'string' ? execOut : JSON.stringify(execOut ?? 'OK')
    steps[steps.length - 1].observation = obsText.slice(0, 400)
    loopHistory.push({ role: 'kristi', text: `Tool ${planned.tool.name} output: ${obsText.slice(0, 600)}` })
  }

  return { status: 'MAX_STEPS_REACHED', reply: lastReply || 'Max ReAct steps completed.', proposal: null, steps }
}
