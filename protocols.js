// Kristi v4.0 Open 2026 Protocols (Zero npm dependencies):
// 1. Stateless MCP 2026-07-28 (server/discover + deterministic tools/list + MRTR tools/call + Origin 403 guard)
// 2. Linux Foundation A2A v1.0.0 Agent Card (/.well-known/agent-card.json) with deterministic signature + Stateful Task API
import { createHmac, randomUUID } from 'node:crypto'

export const DEFAULT_ALLOWED_MCP_ORIGINS = Object.freeze([
  'https://kristi.kmjtechno.com',
  'https://kmjtechno.com',
  'http://127.0.0.1',
  'http://localhost',
])

export function validateMcpOrigin(originHeader, allowedOrigins = DEFAULT_ALLOWED_MCP_ORIGINS) {
  if (!originHeader) return { allowed: true, reason: 'NO_BROWSER_ORIGIN' }
  const clean = String(originHeader).trim().toLowerCase()
  const ok = allowedOrigins.some(a => {
    const base = String(a).toLowerCase()
    return clean === base || clean.startsWith(`${base}:`)
  })
  return ok ? { allowed: true, reason: 'ORIGIN_ALLOWLISTED' } : { allowed: false, status: 403, reason: 'ORIGIN_FORBIDDEN' }
}

export function validateMcpHeaders(headers = {}, rpcMethod = '', toolName = '') {
  const hMethod = String(headers['mcp-method'] ?? headers['Mcp-Method'] ?? '').trim()
  const hName = String(headers['mcp-name'] ?? headers['Mcp-Name'] ?? '').trim()
  if (hMethod && rpcMethod && hMethod !== rpcMethod) {
    return { valid: false, status: 400, reason: 'MCP_METHOD_HEADER_MISMATCH' }
  }
  if (hName && toolName && hName !== toolName) {
    return { valid: false, status: 400, reason: 'MCP_NAME_HEADER_MISMATCH' }
  }
  return { valid: true, reason: 'OK' }
}

export function signAgentCard(card, secret) {
  if (!secret || String(secret).length < 16) throw Error('CARD_SIGNING_SECRET_REQUIRED')
  const { signatures: _ignored, ...unsigned } = card
  const canonical = JSON.stringify(unsigned, Object.keys(unsigned).sort())
  const sig = createHmac('sha256', String(secret)).update(canonical).digest('base64url')
  return {
    ...unsigned,
    signatures: [{ protected: 'HS256', signature: sig }],
  }
}

export function buildA2AAgentCard({ baseUrl = 'https://kristi.kmjtechno.com', version = '4.0.0' } = {}) {
  return {
    name: 'Kristi',
    description: 'KMJ TECHNO private autonomous AI Chief of Staff & 24x7 Engineering Coordinator with CodeBridge multi-repo dispatch, Project Factory, SEO/GEO growth automation, kristi@kmjtechno.com mail bridge, Tier A-D HMAC approvals, and SQLite FTS5 memory.',
    version,
    supportedInterfaces: [
      { url: `${baseUrl}/a2a`, protocolBinding: 'HTTP+JSON', protocolVersion: '1.0' },
    ],
    capabilities: {
      streaming: false,
      pushNotifications: true,
      extensions: [],
      extendedAgentCard: false,
    },
    defaultInputModes: ['text/plain', 'application/json'],
    defaultOutputModes: ['text/plain', 'application/json'],
    skills: [
      { id: 'briefing.full', name: 'Live Kristi Briefing', description: 'Live KMJ-elite server vitals, kmjtechno.com health, and mission queue summary.' },
      { id: 'dev.orchestrate', name: '24x7 Multi-Repo Dev Orchestrator', description: 'Plans Intent-Capsule missions and bounded 3-attempt CI self-healing across all 8 KMJ repos.' },
      { id: 'factory.scaffold', name: 'Greenfield KMJ Project Factory', description: 'Scaffolds vetted Node 24, PHP, Rust, or Python repos with AGENTS.md, pinned CI, Gitleaks, and Tier-C HMAC gate.' },
      { id: 'growth.audit', name: 'SEO & GEO Growth Audit', description: 'Automated SEO + Generative Engine Optimization (GEO) audit for kmjtechno.com.' },
      { id: 'host.vitals', name: 'Host Vitals Probe', description: 'Read-only CPU, RAM, Disk, and Uptime check.' },
      { id: 'site.health', name: 'Public Site Probe', description: 'Live HTTPS status and latency check for kmjtechno.com.' },
    ],
  }
}

export class ProtocolBridge {
  constructor(db, { version = '4.0.0', baseUrl = 'https://kristi.kmjtechno.com' } = {}) {
    this.db = db
    this.version = version
    this.baseUrl = baseUrl
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS a2a_tasks(
        id TEXT PRIMARY KEY,
        context_id TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('TASK_STATE_SUBMITTED','TASK_STATE_WORKING','TASK_STATE_COMPLETED','TASK_STATE_FAILED','TASK_STATE_CANCELED','TASK_STATE_INPUT_REQUIRED')),
        input_text TEXT NOT NULL,
        artifact_text TEXT,
        updated_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_a2a_ctx ON a2a_tasks(context_id, updated_ms DESC);
    `)
  }

  agentCard() {
    return buildA2AAgentCard({ baseUrl: this.baseUrl, version: this.version })
  }

  // Stateless MCP 2026-07-28 JSON-RPC handler
  async handleMcpRpc(reqBody, { registry, executeTool, gate = null }) {
    const id = reqBody?.id ?? null
    const method = String(reqBody?.method ?? '')
    const params = reqBody?.params && typeof reqBody.params === 'object' ? reqBody.params : {}

    if (method === 'server/discover') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          serverInfo: { name: 'kristi-mcp', version: this.version },
          protocolVersions: ['2026-07-28'],
          capabilities: { tools: { listChanged: false } },
          ttlMs: 300000,
          cacheScope: 'private',
        },
      }
    }

    if (method === 'tools/list') {
      // Deterministic alphabetical order maximizes LLM prompt-cache hits (MCP 2026-07-28 guidance)
      const tools = registry
        ? registry.db.prepare('SELECT name, tier, description, schema_json FROM jarvis_tools ORDER BY name ASC').all().map(t => {
            let parsedSchema = null
            try { parsedSchema = JSON.parse(t.schema_json || '{}') } catch { parsedSchema = {} }
            const props = parsedSchema && typeof parsedSchema.properties === 'object' ? parsedSchema.properties : {}
            const inputSchema = {
              $schema: 'https://json-schema.org/draft/2020-12/schema',
              type: 'object',
              properties: props,
              additionalProperties: Object.keys(props).length === 0 ? false : Boolean(parsedSchema?.additionalProperties),
              ...(Array.isArray(parsedSchema?.required) && parsedSchema.required.length ? { required: parsedSchema.required } : {}),
            }
            return {
              name: t.name,
              description: `[Tier ${t.tier}] ${t.description}`,
              inputSchema,
              annotations: {
                readOnlyHint: t.tier === 'A',
                destructiveHint: t.tier === 'C' || t.tier === 'D',
              },
            }
          })
        : []
      return { jsonrpc: '2.0', id, result: { tools } }
    }

    if (method === 'tools/call') {
      const name = String(params.name ?? '')
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {}
      const meta = registry?.db.prepare('SELECT name, tier FROM jarvis_tools WHERE name=?').get(name)
      if (!meta) {
        return { jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown tool: ${name}` } }
      }
      // MRTR (SEP-2322): Tier C/D tools return input_required instead of executing directly
      if (meta.tier === 'C' || meta.tier === 'D') {
        const proposal = gate
          ? gate.propose({ tier: meta.tier, action: name, target: String(args.target || 'ecosystem'), payload: args, diffSummary: `MCP requested ${name}`, origin: 'owner' })
          : null
        return {
          jsonrpc: '2.0',
          id,
          result: {
            resultType: 'input_required',
            inputRequests: [{
              id: proposal?.id || randomUUID().slice(0, 8),
              prompt: `Owner Tier ${meta.tier} HMAC approval required in Kristi app for ${name}.`,
            }],
          },
        }
      }
      const out = executeTool ? await executeTool(name, args) : null
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resultType: 'complete',
          content: [{ type: 'text', text: out || `Tool ${name} completed.` }],
        },
      }
    }

    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }
  }

  // Linux Foundation A2A v1.0.0 Task Execution
  async a2aSendMessage(body, { executeBriefing }) {
    const taskId = randomUUID()
    const contextId = String(body?.contextId || randomUUID())
    const parts = body?.message?.parts || []
    const text = parts.map(p => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n').trim() || 'briefing'
    const now = Date.now()
    this.db.prepare(
      "INSERT INTO a2a_tasks(id, context_id, state, input_text, artifact_text, updated_ms) VALUES(?,?,'TASK_STATE_WORKING',?,NULL,?)"
    ).run(taskId, contextId, text.slice(0, 1000), now)

    const reply = executeBriefing ? await executeBriefing(text) : `Kristi received: ${text}`
    const doneNow = Date.now()
    this.db.prepare(
      "UPDATE a2a_tasks SET state='TASK_STATE_COMPLETED', artifact_text=?, updated_ms=? WHERE id=?"
    ).run(String(reply).slice(0, 4000), doneNow, taskId)

    return this.a2aGetTask(taskId)
  }

  a2aGetTask(id) {
    const row = this.db.prepare('SELECT * FROM a2a_tasks WHERE id=?').get(String(id ?? ''))
    if (!row) return null
    return {
      id: row.id,
      contextId: row.context_id,
      status: { state: row.state, timestamp: new Date(row.updated_ms).toISOString() },
      artifacts: row.artifact_text ? [{ artifactId: `${row.id}-out`, parts: [{ text: row.artifact_text }] }] : [],
    }
  }

  a2aListTasks(limit = 20) {
    return this.db.prepare('SELECT * FROM a2a_tasks ORDER BY updated_ms DESC LIMIT ?').all(Math.max(1, Math.min(50, Number(limit) || 20)))
      .map(r => ({
        id: r.id,
        contextId: r.context_id,
        status: { state: r.state, timestamp: new Date(r.updated_ms).toISOString() },
      }))
  }

  a2aCancelTask(id) {
    const changed = this.db.prepare(
      "UPDATE a2a_tasks SET state='TASK_STATE_CANCELED', updated_ms=? WHERE id=? AND state IN ('TASK_STATE_SUBMITTED','TASK_STATE_WORKING','TASK_STATE_INPUT_REQUIRED')"
    ).run(Date.now(), String(id ?? '')).changes
    return changed === 1 ? this.a2aGetTask(id) : null
  }
}
