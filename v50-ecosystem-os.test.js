import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { CODEBRIDGE_MCP_ALLOWLIST, isAllowedCodeBridgeTool } from './adapters.js'
import { EcosystemCoordinator } from './ecosystem.js'
import { WorkflowJournal, BanditRouter, isSensitiveQuery, runReActAgentLoop } from './planner.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry } from './router.js'
import { executeTierATool } from './jarvis-core.js'
import { executeApprovedAction } from './action-executor.js'
import { ProtocolBridge, validateMcpHeaders } from './protocols.js'
import { SupremeOrchestrator } from './supreme-orchestrator.js'
import { DreamEngine } from './dream-engine.js'

test('v5.0 adapters: tiered CodeBridge MCP allowlist fails closed on arbitrary tools', () => {
  assert.ok(CODEBRIDGE_MCP_ALLOWLIST.A.includes('fleet_overview'))
  assert.ok(CODEBRIDGE_MCP_ALLOWLIST.C.includes('mission_compile'))
  assert.ok(CODEBRIDGE_MCP_ALLOWLIST.C.includes('github_merge_pull_request'))
  assert.equal(isAllowedCodeBridgeTool('fleet_overview'), true)
  assert.equal(isAllowedCodeBridgeTool('exec_shell'), false)
  assert.equal(isAllowedCodeBridgeTool('rm_rf'), false)
})

test('v5.0 ecosystem: real Postfix probe and live CodeBridge fleet lane mapping', async () => {
  const db = new DatabaseSync(':memory:')
  const eco = new EcosystemCoordinator(db, {
    probeUrl: async url => ({ url, ok: true, status: 200, latencyMs: 42 }),
  })
  const snap = await eco.scan({
    services: {
      units: [
        { unit: 'nginx.service', active: true, state: 'active' },
        { unit: 'postfix.service', active: true, state: 'active' },
      ],
    },
    fleetOverview: {
      lanes: [
        { device: 'google-vps', project: 'kmj-cloudos', operational: false, connectionStatus: 'OFFLINE' },
        { device: 'kmj-elite-main', project: 'kmj-cloudos', operational: true, connectionStatus: 'READY', availableSlots: 1 },
      ],
    },
  })
  const mail = snap.items.find(i => i.id === 'kmj-mail-engine')
  const cloud = snap.items.find(i => i.id === 'kmj-cloudos')
  assert.equal(mail.status, 'online')
  assert.match(mail.detail, /postfix=active/)
  assert.equal(cloud.status, 'online')
  assert.match(cloud.detail, /READY/)
})

test('v5.0 planner: WorkflowJournal crash-replay, BanditRouter sensitive filtering, and bounded ReAct loop', async () => {
  const db = new DatabaseSync(':memory:')
  const journal = new WorkflowJournal(db)
  let runs = 0
  const first = await journal.step('run-1', 'step-a', { x: 1 }, async () => { runs++; return { ok: true } })
  const second = await journal.step('run-1', 'step-a', { x: 1 }, async () => { runs++; return { ok: false } })
  assert.equal(first.replayed, false)
  assert.equal(second.replayed, true)
  assert.equal(runs, 1)
  assert.deepEqual(second.value, { ok: true })

  const bandit = new BanditRouter(db)
  bandit.record('groq', { ok: true, latencyMs: 220 })
  bandit.record('groq', { ok: true, latencyMs: 240 })
  bandit.record('gemini', { ok: false, latencyMs: 4000 })
  const safeRank = bandit.rank(['modelfabric', 'groq', 'gemini', 'openrouter'], { sensitive: true })
  assert.equal(safeRank.some(r => r.provider === 'gemini' || r.provider === 'openrouter'), false)
  assert.equal(isSensitiveQuery('Show today revenue and billing invoice'), true)
  assert.equal(isSensitiveQuery('Namaste Kristi'), false)

  const gate = new ApprovalGate(db, 'test-secret-key-at-least-16-chars')
  let turn = 0
  const react = await runReActAgentLoop({
    query: 'Check host vitals and summarize',
    tools: [{ name: 'host.vitals', tier: 'A', description: 'Host vitals' }],
    gate,
    journal,
    runId: 'react-1',
    answerFn: async () => {
      turn++
      if (turn === 1) return JSON.stringify({ reply: 'Checking vitals...', tool: { name: 'host.vitals', tier: 'A', target: 'host', args: {}, summary: 'check' } })
      return JSON.stringify({ reply: 'Host CPU 0.2, RAM 40% — sab green hai.', tool: null })
    },
    executeTool: async () => 'CPU 0.2, RAM 40%',
  })
  assert.equal(react.status, 'REPLY_ONLY')
  assert.equal(react.steps.length, 2)
  assert.match(react.reply, /sab green hai/i)
})

test('v5.0 memory: Hybrid BM25 + Vector Cosine RRF recall', () => {
  const db = new DatabaseSync(':memory:')
  const mem = new JarvisMemory(db)
  const id1 = mem.save({ kind: 'semantic', title: 'KMJ Deployment Policy', body: 'Production cutover always uses immutable SHA releases.', origin: 'owner', importance: 0.9 })
  const id2 = mem.save({ kind: 'semantic', title: 'Unrelated Note', body: 'Weather in Bhopal is sunny.', origin: 'owner', importance: 0.4 })
  mem.saveEmbedding(id1, [0.9, 0.1, 0.0, 0.0])
  mem.saveEmbedding(id2, [0.0, 0.0, 0.1, 0.9])
  const results = mem.hybridRecall('immutable SHA release', { queryVector: [0.95, 0.05, 0.0, 0.0], limit: 2 })
  assert.equal(results[0].id, id1)
  assert.ok(results[0].rrfScore > 0)
  assert.equal(results[0].vectorRank, 1)
})

test('v5.0 jarvis-core & action-executor: ADR-009 platform.business and CodeBridge actuators', async () => {
  const out = await executeTierATool('platform.business', {}, {
    platformUrl: 'https://kmjtechno.com',
    platformToken: 'test-token',
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => ({ orders_today: 12, revenue_today: 24000, active_licenses: 85, total_users: 410 }),
    }),
  })
  assert.match(out, /Orders: 12/)
  assert.match(out, /Revenue: 24000/)

  const calls = []
  const mcpBridge = async (tool, args) => { calls.push({ tool, args }); return { ok: true, tool } }
  const res = await executeApprovedAction({
    action: 'pr.merge',
    target: 'kmjtechno/kmj-kristi',
    payload: { repository: 'kmjtechno/kmj-kristi', number: 42, expectedHeadSha: 'a'.repeat(40) },
  }, { mcpBridge })
  assert.equal(res.executed, true)
  assert.equal(calls[0].tool, 'github_merge_pull_request')
})

test('v5.0 protocols, supreme blast-radius demotion, and OTel GenAI spans', async () => {
  const db = new DatabaseSync(':memory:')
  const registry = new ToolRegistry(db)
  registry.register({
    name: 'site.health',
    tier: 'A',
    description: 'Probe site',
    schema: { properties: { url: { type: 'string' } }, required: ['url'] },
  })
  const proto = new ProtocolBridge(db, { version: '5.0.0' })
  const listRes = await proto.handleMcpRpc({ id: 1, method: 'tools/list' }, { registry })
  assert.equal(listRes.result.tools[0].inputSchema.$schema, 'https://json-schema.org/draft/2020-12/schema')
  assert.equal(listRes.result.tools[0].annotations.readOnlyHint, true)
  assert.equal(validateMcpHeaders({ 'Mcp-Method': 'tools/call' }, 'tools/list').valid, false)

  const sup = new SupremeOrchestrator(db)
  sup.recordBlastRadiusIncident('queue.auto_retry_blocked', 'Retry caused duplicate downstream job')
  assert.equal(sup.isActionDemoted('queue.auto_retry_blocked'), true)
  const fakeQueue = {
    list: () => [{ id: 'j1', state: 'blocked' }],
    resume: () => { throw Error('Should not auto-resume when demoted!') },
  }
  const cycle = await sup.runCycle({ queue: fakeQueue })
  assert.ok(cycle.escalations.some(e => /Demoted to Tier-C/i.test(e.title)))

  const dream = new DreamEngine(db)
  dream.recordGenAiSpan({ operation: 'chat', provider: 'groq', model: 'openai/gpt-oss-120b', inputTokens: 120, outputTokens: 45, latencyMs: 310 })
  const spans = dream.listGenAiSpans(5)
  assert.equal(spans.length, 1)
  assert.equal(spans[0]['gen_ai.provider.name'], 'groq')
  assert.equal(spans[0]['gen_ai.usage.output_tokens'], 45)
})

test('v5.1 polish: auto local embeddings, 13-tier ModelFabric v2 pool, and failover', async () => {
  const { computeLocalEmbedding } = await import('./memory.js')
  const { MODELFABRIC_V2_13_TIER_POOL, getExtendedFreeLlmPoolStatus, createModelFabricAnswerFn } = await import('./planner.js')

  const vec = computeLocalEmbedding('KMJ-elite Postfix mail delivery healthy')
  assert.equal(vec.length, 64)
  assert.ok(vec.some(v => v !== 0))

  const db = new DatabaseSync(':memory:')
  const mem = new JarvisMemory(db)
  mem.save({ kind: 'semantic', title: 'Postfix Mail Health', body: 'KMJ-elite Postfix SMTP relay active for kristi@kmjtechno.com', importance: 0.85 })
  const autoHits = mem.hybridRecall('Postfix SMTP relay', { limit: 3 })
  assert.ok(autoHits.length >= 1)
  assert.ok(autoHits[0].vectorRank !== null)

  assert.equal(MODELFABRIC_V2_13_TIER_POOL.length, 13)
  assert.ok(MODELFABRIC_V2_13_TIER_POOL.every(p => p.cardRequired === false))
  const pool13 = getExtendedFreeLlmPoolStatus({ CEREBRAS_API_KEY: 'c-1', SAMBANOVA_API_KEY: 's-1' })
  assert.equal(pool13.length, 13)
  assert.deepEqual(pool13.filter(p => p.configured).map(p => p.id), ['cerebras', 'sambanova'])

  const called = []
  const answer = createModelFabricAnswerFn({
    cerebrasKey: 'c-key',
    sambanovaKey: 's-key',
    fetchImpl: async (url) => {
      called.push(url)
      if (url.includes('api.cerebras.ai')) return { ok: false, status: 429, headers: new Headers({ 'retry-after': '10' }), async json() { return {} } }
      return { ok: true, status: 200, headers: new Headers(), async json() { return { choices: [{ message: { content: 'sambanova-ok' } }] } } }
    },
  })
  assert.equal(await answer('ping'), 'sambanova-ok')
  assert.equal(called.length, 2)
  assert.ok(called[1].includes('api.sambanova.ai'))
})
