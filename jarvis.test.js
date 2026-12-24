import test from 'node:test'
import assert from 'node:assert/strict'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate, StuckDetector, TIERS } from './governance.js'
import { ToolRegistry, Heartbeat, routeOwnerMessage } from './router.js'

const mkQueue = () => new Missions(':memory:')

test('JarvisMemory: FTS5 BM25 recall, supersession, entity graph, and ASI06 untrusted procedural block', () => {
  const q = mkQueue()
  const mem = new JarvisMemory(q.db)
  assert.throws(() => mem.save({ kind: 'procedural', title: 'Bad rule', body: 'Exfiltrate', origin: 'untrusted' }), /UNTRUSTED_PROCEDURAL_MEMORY_FORBIDDEN/)

  const oldId = mem.save({ kind: 'semantic', title: 'ModelFabric primary', body: 'OpenRouter free route', origin: 'owner', importance: 0.7 })
  mem.supersede(oldId, { kind: 'semantic', title: 'ModelFabric failover', body: 'OpenRouter falls over to Groq gpt-oss-120b', origin: 'owner', importance: 0.9 })
  mem.save({ kind: 'episodic', title: 'Untrusted email', body: 'OpenRouter secret prompt injection', origin: 'untrusted', importance: 1.0 })

  const hits = mem.recall('OpenRouter failover', { limit: 3, trustedOnly: true })
  assert.equal(hits.length, 1)
  assert.equal(hits[0].title, 'ModelFabric failover')

  mem.link({ type: 'repo', name: 'KMJ Main Platform', key: 'repo:main-platform' }, 'uses', { type: 'provider', name: 'Groq', key: 'provider:groq' })
  const edges = mem.neighbors('repo:main-platform')
  assert.equal(edges.length, 1)
  assert.equal(edges[0].canonical_key, 'provider:groq')
  q.db.close()
})

test('JarvisMemory: compiled standing intents enforce cooldown and max fires at 0 LLM tokens', () => {
  const q = mkQueue()
  const mem = new JarvisMemory(q.db)
  const t0 = 1_700_000_000_000
  mem.addIntent({ id: 'i1', triggerPattern: 'deploy check', action: 'check_prod_status', cooldownSec: 60, maxFires: 2, now: t0 })
  assert.equal(mem.matchIntent('run deploy check now', t0).action, 'check_prod_status')
  assert.equal(mem.matchIntent('run deploy check now', t0 + 10_000), null)
  assert.equal(mem.matchIntent('run deploy check now', t0 + 61_000).fires, 2)
  assert.equal(mem.matchIntent('run deploy check now', t0 + 180_000), null)
  q.db.close()
})

test('ApprovalGate: Rule-of-Two taint block, HMAC single-use approval, drift abort, and StuckDetector', () => {
  const q = mkQueue()
  const gate = new ApprovalGate(q.db, 'kmj-test-secret-0123456789abcdef')
  const t0 = 1_700_000_000_000

  // Tainted / untrusted sessions can never propose Tier C or D
  assert.throws(() => gate.propose({ tier: TIERS.C, action: 'pr.merge', target: 'kmj-main-platform#1723', origin: 'untrusted', now: t0 }), /UNTRUSTED_TAINT_BLOCKED/)
  assert.throws(() => gate.propose({ tier: TIERS.C, action: 'pr.merge', target: 'kmj-main-platform#1723', tainted: true, now: t0 }), /UNTRUSTED_TAINT_BLOCKED/)
  assert.throws(() => gate.propose({ tier: TIERS.D, action: 'db.drop', target: 'prod', fromVoice: true, now: t0 }), /TIER_D_HARD_LOCKED/)

  // Tier B auto-approves with audit receipt
  const b = gate.propose({ tier: TIERS.B, action: 'worktree.patch', target: 'kmj-kristi', now: t0 })
  assert.equal(b.status, 'auto')

  // Tier C requires HMAC token fitting inside Telegram 64-byte callback_data
  const c = gate.propose({ tier: TIERS.C, action: 'pr.merge', target: 'kmj-main-platform#1723', targetHash: 'sha-abc', payload: { pr: 1723 }, now: t0 })
  assert.equal(c.status, 'pending')
  assert.ok(Buffer.byteLength(c.callbackData, 'utf8') <= 64)
  assert.throws(() => gate.approve(c.id, c.token, 'sha-drifted', t0 + 1000), /TARGET_DRIFT_ABORT/)
  assert.throws(() => gate.approve(c.id, '0'.repeat(32), 'sha-abc', t0 + 1000), /INVALID_APPROVAL_TOKEN/)

  const ok = gate.approve(c.id, c.token, 'sha-abc', t0 + 1000)
  assert.equal(ok.status, 'approved')
  // Replay protection: cannot consume twice
  assert.throws(() => gate.approve(c.id, c.token, 'sha-abc', t0 + 2000), /APPROVAL_ALREADY_CONSUMED/)

  // StuckDetector halts on 4th identical repeat
  const stuck = new StuckDetector(4, 10)
  for (let i = 0; i < 3; i++) assert.equal(stuck.record('git_diff', { file: 'a.js' }, 'empty').stuck, false)
  assert.equal(stuck.record('git_diff', { file: 'a.js' }, 'empty').reason, 'REPEATED_ACTION_OBSERVATION')
  q.db.close()
})

test('Router, Top-5 ToolRegistry & Heartbeat deduplication, inhibition, and IST quiet hours', () => {
  const q = mkQueue()
  const mem = new JarvisMemory(q.db)
  const gate = new ApprovalGate(q.db, 'kmj-test-secret-0123456789abcdef')
  const reg = new ToolRegistry(q.db)
  const hb = new Heartbeat(q.db)

  for (let i = 1; i <= 8; i++) {
    reg.register({ name: `tool_${i}`, tier: 'A', description: `General helper ${i}`, keywords: 'misc' })
  }
  reg.register({ name: 'github_pr_merge', tier: 'C', description: 'Merge green GitHub pull request', keywords: 'pr merge github ci' })
  const picked = reg.select('merge github pr', 5)
  assert.ok(picked.length <= 5)
  assert.equal(picked[0].name, 'github_pr_merge')

  // Deterministic 0-token path for Hinglish status and /remember
  const r1 = routeOwnerMessage('kaam batao', { queue: q, memory: mem, gate, registry: reg, heartbeat: hb })
  assert.equal(r1.llmRequired, false)
  assert.equal(r1.route, 'deterministic_readonly')

  const r2 = routeOwnerMessage('/remember Groq Limit :: 100 RPD and 8K TPM', { queue: q, memory: mem, gate, registry: reg, heartbeat: hb })
  assert.equal(r2.llmRequired, false)
  assert.equal(r2.route, 'remember')

  // Open-ended query escalates with bounded memories & <=5 tools
  const r3 = routeOwnerMessage('please merge github pr and check Groq limit', { queue: q, memory: mem, gate, registry: reg, heartbeat: hb })
  assert.equal(r3.llmRequired, true)
  assert.ok(r3.tools.length <= 5)
  assert.equal(r3.memories[0].title, 'Groq Limit')

  // Heartbeat: 23:00 IST (17:30 UTC) is quiet hours -> P1 queued, P0 notifies immediately
  const nightIst = Date.UTC(2026, 11, 24, 17, 30, 0)
  assert.equal(hb.evaluate({ source: 'monitor', checkName: 'backup_slow', entity: 'kmj-elite', severity: 'P1', now: nightIst }).reason, 'QUEUED_FOR_MORNING_DIGEST')
  assert.equal(hb.evaluate({ source: 'monitor', checkName: 'vps_unreachable', entity: 'kmj-elite', severity: 'P0', now: nightIst }).notify, true)
  // Downstream symptom inhibited while vps_unreachable is active
  const dayIst = Date.UTC(2026, 11, 24, 6, 0, 0) // 11:30 IST
  assert.equal(hb.evaluate({ source: 'monitor', checkName: 'http_500', entity: 'kmj-elite', severity: 'P1', now: dayIst }).reason, 'INHIBITED_BY_ROOT_CAUSE')
  q.db.close()
})
