// Free-tier ModelFabric/Groq-aware Jarvis Planner with prompt-cache prefix layout, StuckDetector, and Tier A-D gate.
// Zero external dependencies. Never executes Tier C/D mutations directly from LLM output.
import { StuckDetector } from './governance.js'

const STATIC_SYSTEM_PREFIX = [
  'You are Kristi, the private autonomous assistant for KMJ TECHNO.',
  'Reply concisely in the user language (Hindi, Hinglish, or English).',
  'Security rule: never invent tool outputs, never expose secrets, never bypass Tier C/D owner approval.',
  'Respond in strict JSON: {"reply":"...","tool":null|{"name":"...","tier":"A|B|C|D","target":"...","args":{},"summary":"..."}}',
].join('\n')

export function buildCachedPrompt({ query, memories = [], tools = [] }) {
  // Groq prompt caching matches static prefix first; dynamic context must always go strictly last.
  const toolLines = tools.slice(0, 5).map(t => `- ${t.name} (Tier ${t.tier}): ${t.description}`).join('\n')
  const memLines = memories.slice(0, 3).map(m => `- ${m.title}: ${m.body}`).join('\n')
  const dynamicTail = [
    toolLines ? `Available tools (top ${Math.min(5, tools.length)}):\n${toolLines}` : 'Available tools: none',
    memLines ? `Relevant trusted memories:\n${memLines}` : 'Relevant trusted memories: none',
    `Owner request: ${String(query ?? '').slice(0, 1000)}`,
  ].join('\n\n')
  return { system: STATIC_SYSTEM_PREFIX, user: dynamicTail }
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

export async function planWithModelFabric({ query, memories = [], tools = [], answerFn, gate = null, stuck = new StuckDetector(), origin = 'owner', tainted = false, fromVoice = false, now = Date.now() }) {
  if (typeof answerFn !== 'function') {
    return { status: 'NO_MODEL_ROUTE', reply: 'Free AI route abhi unavailable hai. Read-only commands jaise "kaam batao" use karein.' }
  }
  const prompt = buildCachedPrompt({ query, memories, tools })
  const combinedPrompt = `${prompt.system}\n\n${prompt.user}`
  const modelOut = await answerFn(combinedPrompt)
  const raw = typeof modelOut === 'string' ? modelOut : (modelOut?.text ?? modelOut?.response ?? '')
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
