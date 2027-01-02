// Kristi AI v8.0 24x7 Autonomous CodeBridge Engine Verification Suite (Zero npm dependencies).
import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import {
  CODEBRIDGE_MCP_ALLOWLIST,
  isAllowedCodeBridgeTool,
  bridge,
  redactSecrets,
  truncateBoundedOutput,
} from './adapters.js'
import {
  KMJ_REPO_FLEET,
  CodingStuckDetector,
  CiSelfHealLoop,
} from './dev-orchestrator.js'
import { executeApprovedAction } from './action-executor.js'
import {
  evaluateDualConditionExit,
  checkRuleOfTwo,
  RalphCircuitBreaker,
  HashChainedAuditLedger,
  AutonomousCodeBridgeWorker,
  createAutonomousTaskExecutor,
} from './autonomous-worker.js'
import { SupremeOrchestrator } from './supreme-orchestrator.js'
import { createKristiMobileApp } from './mobile-app.js'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('v8.0 adapters: expanded allowlist, persistent MCP session reuse, DLP redaction, and 8k truncation', async () => {
  assert.equal(isAllowedCodeBridgeTool('autopilot_claim'), true)
  assert.equal(isAllowedCodeBridgeTool('write_files_atomic'), true)
  assert.equal(isAllowedCodeBridgeTool('github_create_pull_request'), true)
  assert.equal(isAllowedCodeBridgeTool('worktree_lane_cleanup'), true)
  assert.equal(isAllowedCodeBridgeTool('arbitrary_shell_exec'), false)
  assert.ok(CODEBRIDGE_MCP_ALLOWLIST.B.includes('autopilot_complete'))

  const leaked = 'token ghp_1234567890abcdefghij123456 and Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9'
  const clean = redactSecrets(leaked)
  assert.equal(clean.includes('ghp_123456'), false)
  assert.equal(clean.includes('eyJhbGci'), false)
  assert.match(clean, /\[REDACTED\]/)

  const big = 'A'.repeat(12000)
  const bounded = truncateBoundedOutput(big, 8000)
  assert.ok(bounded.length < 9000)
  assert.match(bounded, /truncated/i)

  let initCalls = 0
  let toolCalls = 0
  const fakeFetch = async (_url, opts) => {
    const body = JSON.parse(opts.body)
    if (body.method === 'initialize') {
      initCalls++
      const resBody = JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-11-25' } })
      return {
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'application/json', 'mcp-session-id': 'sess-v8-1' }),
        body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(resBody)); c.close() } }),
      }
    }
    if (body.method === 'notifications/initialized') {
      return { ok: true, status: 202, headers: new Headers(), body: { cancel: async () => {} } }
    }
    toolCalls++
    const resBody = JSON.stringify({
      jsonrpc: '2.0',
      id: body.id,
      result: { structuredContent: { ok: true, tool: body.params.name } },
    })
    return {
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      body: new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(resBody)); c.close() } }),
    }
  }

  const call = bridge('test-token-v8', fakeFetch)
  const r1 = await call('fleet_overview', {})
  const r2 = await call('autopilot_status', { device: 'd1', project: 'p1' })
  assert.equal(r1.ok, true)
  assert.equal(r2.ok, true)
  assert.equal(initCalls, 1)
  assert.equal(toolCalls, 2)
})

test('v8.0 dev-orchestrator: 8-repo fleet bridge enabled, 5-pattern CodingStuckDetector, and live CiSelfHealLoop triage', async () => {
  assert.equal(KMJ_REPO_FLEET.length, 8)
  assert.equal(KMJ_REPO_FLEET.every(r => r.githubBridge === true && r.autonomousCapable === true), true)

  const d = new CodingStuckDetector()
  // Default maxConsecutiveReads is 6 (no longer triggers on 3 reads)
  for (let i = 0; i < 5; i++) {
    assert.equal(d.record({ tool: 'read_file', args: { p: `f${i}` }, kind: 'read' }).stuck, false)
  }
  // 3 repeating errors trigger REPEATED_ACTION_ERROR
  const dErr = new CodingStuckDetector()
  assert.equal(dErr.record({ tool: 'run_quality_gate', error: 'ENOENT' }).stuck, false)
  assert.equal(dErr.record({ tool: 'run_quality_gate', error: 'ENOENT' }).stuck, false)
  assert.equal(dErr.record({ tool: 'run_quality_gate', error: 'ENOENT' }).reason, 'REPEATED_ACTION_ERROR')

  // 3 consecutive monologues trigger AGENT_MONOLOGUE_LOOP
  const dMono = new CodingStuckDetector()
  assert.equal(dMono.record({ tool: 'think', kind: 'monologue', outcome: 'a' }).stuck, false)
  assert.equal(dMono.record({ tool: 'think', kind: 'monologue', outcome: 'b' }).stuck, false)
  assert.equal(dMono.record({ tool: 'think', kind: 'monologue', outcome: 'c' }).reason, 'AGENT_MONOLOGUE_LOOP')

  // Context overflow guard
  assert.equal(dMono.record({ tool: 'read_file', contextTokens: 150000 }).reason, 'CONTEXT_OVERFLOW_GUARD')

  const db = new DatabaseSync(':memory:')
  const healer = new CiSelfHealLoop(db)
  const triaged = await healer.triageAndPlanRepair({
    mcpBridge: async () => ({ excerpt: 'FAIL test with token ghp_1234567890abcdefghij123456' }),
    repo: 'kmjtechno/kmj-kristi',
    prNumber: 12,
    headSha: 'a'.repeat(40),
    jobId: 999,
  })
  assert.equal(triaged.decision.action, 'DISPATCH_WORKTREE_REPAIR')
  assert.equal(triaged.logExcerpt.includes('ghp_123456'), false)
  db.close()
})

test('v8.0 action-executor: pre-merge CI green verification, 409 conflict handling, and full worktree_fix pipeline', async () => {
  const redMerge = await executeApprovedAction({
    action: 'pr.merge',
    target: 'kmjtechno/kmj-kristi',
    payload: { repository: 'kmjtechno/kmj-kristi', number: 5, expectedHeadSha: 'b'.repeat(40), verifyCi: true },
  }, {
    mcpBridge: async tool => tool === 'github_pull_request_ci'
      ? { checkRuns: [{ status: 'completed', conclusion: 'failure' }] }
      : { merged: true },
  })
  assert.equal(redMerge.executed, false)
  assert.equal(redMerge.status, 'PR_CI_NOT_GREEN')

  const conflictMerge = await executeApprovedAction({
    action: 'pr.merge',
    target: 'kmjtechno/kmj-kristi',
    payload: { repository: 'kmjtechno/kmj-kristi', number: 5, expectedHeadSha: 'b'.repeat(40), verifyCi: true },
  }, {
    mcpBridge: async tool => {
      if (tool === 'github_pull_request_ci') return { checkRuns: [{ status: 'completed', conclusion: 'success' }] }
      throw Object.assign(Error('409 Conflict: head SHA mismatch'), { status: 409 })
    },
  })
  assert.equal(conflictMerge.executed, false)
  assert.equal(conflictMerge.status, 'PR_MERGE_CONFLICT_RETRY')
  assert.equal(conflictMerge.retryable, true)

  const seenTools = []
  const wtRes = await executeApprovedAction({
    action: 'code.worktree_fix',
    target: 'kmj-kristi',
    payload: {
      laneId: 'fix-v8',
      expectedHead: 'c'.repeat(40),
      changes: [{ path: 'README.md', content: '# ok\n', expectedHash: 'd'.repeat(64) }],
      gate: 'check_core',
    },
  }, {
    mcpBridge: async tool => { seenTools.push(tool); return { ok: true } },
  })
  assert.equal(wtRes.executed, true)
  assert.deepEqual(seenTools, ['worktree_lane_prepare', 'write_files_atomic', 'run_quality_gate'])
})

test('v8.0 autonomous-worker + supreme-orchestrator: Ralph exit, Rule-of-Two, CircuitBreaker, AuditLedger, and 24x7 fleet tick', async () => {
  assert.equal(evaluateDualConditionExit({ completionIndicators: 2, exitSignal: true, testExitCode: 0 }).done, true)
  assert.equal(evaluateDualConditionExit({ completionIndicators: 2, exitSignal: true, deletedFiles: ['app.test.js'] }).action, 'BLOCK_TEST_TAMPERING')
  assert.equal(evaluateDualConditionExit({ blockedSpecContradiction: true }).action, 'ABORT_SPEC_CONTRADICTION')

  assert.equal(checkRuleOfTwo({ untrustedInput: true, sensitiveData: true, externalStateChange: false }).allowed, true)
  assert.equal(checkRuleOfTwo({ untrustedInput: true, sensitiveData: true, externalStateChange: true }).allowed, false)

  const cb = new RalphCircuitBreaker({ cooldownMs: 60000, noProgressThreshold: 2 })
  assert.equal(cb.canRun(1000).allowed, true)
  cb.record({ progressed: false, now: 1000 })
  const trip = cb.record({ progressed: false, now: 2000 })
  assert.equal(trip.state, 'OPEN')
  assert.equal(cb.canRun(10000).allowed, false)
  assert.equal(cb.canRun(70000).state, 'HALF_OPEN')

  const db = new DatabaseSync(':memory:')
  const ledger = new HashChainedAuditLedger(db)
  ledger.append({ event: 'boot', project: 'kmj-kristi', detail: { key: 'ghp_1234567890abcdefghij123456' }, now: 1000 })
  ledger.append({ event: 'tick', project: 'kmj-kristi', detail: { ok: true }, now: 2000 })
  assert.equal(ledger.verifyIntegrity().valid, true)
  assert.equal(ledger.tail(5).some(r => r.detail_json.includes('ghp_123456')), false)

  const workerCalls = []
  const worker = new AutonomousCodeBridgeWorker({
    db,
    mcpBridge: async (tool, args) => {
      workerCalls.push({ tool, args })
      if (tool === 'autopilot_claim') return { task: { id: 't-100' }, leaseToken: '00000000-0000-0000-0000-000000000001' }
      return { ok: true }
    },
    executorFn: async () => ({ completionIndicators: 2, exitSignal: true, testExitCode: 0, summary: 'Verified task t-100' }),
  })

  const sup = new SupremeOrchestrator(db)
  const blockedD = sup.recordBlockedTierD('secrets.rotate', 'kmj-elite', 'Owner CLI required', 3000)
  assert.equal(blockedD.tier, 'D')

  const cycle = await sup.runCycle({
    fleetOverview: {
      totalAuthorizedProjects: 1,
      ready: 1,
      lanes: [{ device: 'kmj-elite-main-platform', project: 'kmj-main-platform', operational: true, queued: 10, availableSlots: 4 }],
    },
    autonomousWorker: worker,
    now: 5000,
  })
  assert.equal(cycle.autonomousTick.status, 'COMPLETED')
  assert.equal(cycle.autonomousTick.project, 'kmj-main-platform')
  assert.equal(workerCalls.some(c => c.tool === 'autopilot_complete'), true)
  assert.equal(worker.ledger.verifyIntegrity().valid, true)
  db.close()
})

test('v8.0 mobile-app: exposes authenticated /api/autonomous/status and /api/autonomous/tick', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v80-app-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'v80-mobile-secret-2027-kmj')
    const worker = new AutonomousCodeBridgeWorker({
      db: queue.db,
      mcpBridge: async tool => tool === 'autopilot_claim'
        ? { task: { id: 't-api-1' }, leaseToken: '00000000-0000-0000-0000-000000000002' }
        : { ok: true },
      executorFn: async () => ({ completionIndicators: 2, exitSignal: true, testExitCode: 0, summary: 'Verified t-api-1' }),
    })
    const appToken = 'kristi-v80-test-token-123456'
    const server = createKristiMobileApp({
      appToken,
      queue,
      memory,
      gate,
      autonomousWorker: worker,
      fetchFleetOverview: async () => ({
        totalAuthorizedProjects: 1,
        ready: 1,
        lanes: [{ device: 'kmj-kristi-kmj-elite', project: 'kmj-kristi', operational: true, queued: 1, availableSlots: 1 }],
      }),
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`
    try {
      const stRes = await fetch(`${base}/api/autonomous/status`, { headers: { Authorization: `Bearer ${appToken}` } })
      assert.equal(stRes.status, 200)
      const st = await stRes.json()
      assert.equal(st.enabled, true)
      assert.equal(st.breaker.state, 'CLOSED')
      assert.equal(st.ledgerIntegrity.valid, true)

      const tickRes = await fetch(`${base}/api/autonomous/tick`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${appToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ project: 'kmj-kristi' }),
      })
      assert.equal(tickRes.status, 200)
      const body = await tickRes.json()
      assert.equal(body.tick.status, 'COMPLETED')
      assert.equal(body.tick.taskId, 't-api-1')
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v8.0 createAutonomousTaskExecutor: runs read->edit->gate->complete loop, blocks Tier-C merge, and fails closed without executorFn', async () => {
  const db = new DatabaseSync(':memory:')
  try {
    // 1) Fail-closed when no executorFn is attached: checkpoints instead of falsely completing
    const cpCalls = []
    const noExecWorker = new AutonomousCodeBridgeWorker({
      db,
      mcpBridge: async tool => {
        cpCalls.push(tool)
        if (tool === 'autopilot_claim') return { task: { id: 't-dry' }, leaseToken: '00000000-0000-0000-0000-000000000003' }
        return { ok: true }
      },
    })
    const dryRes = await noExecWorker.runOnce({
      fleetOverview: { lanes: [{ device: 'kmj-kristi-kmj-elite', project: 'kmj-kristi', operational: true, taskCounts: { queued: 1 }, availableSlots: 1 }] },
    })
    assert.equal(dryRes.status, 'CHECKPOINTED')
    assert.equal(cpCalls.includes('autopilot_checkpoint'), true)
    assert.equal(cpCalls.includes('autopilot_complete'), false)

    // 2) Real LLM-driven multi-step execution: blocks Tier-C merge, runs read -> edit -> gate -> complete
    let step = 0
    const seen = []
    const fakeAnswer = async () => {
      step++
      if (step === 1) return JSON.stringify({ thought: 'try forbidden merge', tool: { name: 'github_merge_pull_request', args: { number: 1 } } })
      if (step === 2) return JSON.stringify({ thought: 'read file', tool: { name: 'read_file', args: { path: 'core.js' } } })
      if (step === 3) return JSON.stringify({ thought: 'edit file', tool: { name: 'edit_file', args: { path: 'core.js', oldText: 'a', newText: 'b', expectedHash: '0'.repeat(64) } } })
      if (step === 4) return JSON.stringify({ thought: 'run gate', tool: { name: 'run_quality_gate', args: { gate: 'check_core', requestKey: 'k1' } } })
      return JSON.stringify({ thought: 'all green', tool: null, done: true, exitSignal: true, completionIndicators: 1, summary: 'Fixed core.js and passed check_core' })
    }
    const execWorker = new AutonomousCodeBridgeWorker({
      db,
      executorFn: createAutonomousTaskExecutor({ answerFn: fakeAnswer, maxSteps: 8 }),
      mcpBridge: async tool => {
        seen.push(tool)
        if (tool === 'autopilot_claim') return { task: { id: 't-real-1', objective: 'Fix core.js' }, leaseToken: '00000000-0000-0000-0000-000000000004' }
        if (tool === 'inspect_project') return { gates: ['check_core'] }
        if (tool === 'run_quality_gate') return { id: 'job-1', state: 'running' }
        if (tool === 'get_job_status') return { id: 'job-1', state: 'succeeded', exitCode: 0, output: 'OK' }
        return { ok: true }
      },
    })
    const realRes = await execWorker.runOnce({
      fleetOverview: { lanes: [{ device: 'kmj-kristi-kmj-elite', project: 'kmj-kristi', operational: true, queued: 1, availableSlots: 1 }] },
    })
    assert.equal(realRes.status, 'COMPLETED')
    assert.equal(seen.includes('github_merge_pull_request'), false)
    assert.equal(seen.includes('read_file'), true)
    assert.equal(seen.includes('edit_file'), true)
    assert.equal(seen.includes('run_quality_gate'), true)
    assert.equal(seen.includes('get_job_status'), true)
    assert.equal(seen.includes('autopilot_complete'), true)
  } finally {
    db.close()
  }
})

test('v8.0 mcp-oauth: PKCE S256, single-flight rotating refresh_token persistence, and 401 auto-refresh in bridge()', async () => {
  const { createPkcePair, buildAuthorizeUrl, createOAuthTokenProvider, saveOAuthStateAtomic, readOAuthState } = await import('./mcp-oauth.js')
  const { mkdtempSync, rmSync } = await import('node:fs')
  const { tmpdir } = await import('node:os')
  const { join } = await import('node:path')

  const pkce = createPkcePair()
  assert.ok(pkce.verifier.length >= 43 && pkce.challenge.length === 43)
  const url = buildAuthorizeUrl({ clientId: 'cb_test', redirectUri: 'http://127.0.0.1:18799/cb', codeChallenge: pkce.challenge, state: 'st1' })
  assert.ok(url.includes('code_challenge_method=S256') && url.includes('offline_access'))

  const dir = mkdtempSync(join(tmpdir(), 'kristi-oauth-'))
  try {
    const stateFile = join(dir, 'mcp-oauth.json')
    const now = 1_700_000_000
    saveOAuthStateAtomic(stateFile, {
      client_id: 'cb_kristi_test',
      access_token: 'old_jwt_token',
      refresh_token: 'rt_v1',
      expires_at: now + 30, // within 120s refresh skew -> triggers refresh
    })

    let refreshCalls = 0
    const mockFetch = async () => {
      refreshCalls++
      return new Response(JSON.stringify({
        access_token: `jwt_v${refreshCalls + 1}`,
        refresh_token: `rt_v${refreshCalls + 1}`,
        expires_in: 900,
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }

    const provider = createOAuthTokenProvider({ stateFile, request: mockFetch, nowSec: () => now })
    assert.equal(provider.hasCredentials(), true)
    // Concurrent calls must coalesce into ONE single-flight refresh (never reuse rotated refresh_token)
    const [t1, t2] = await Promise.all([provider.getToken(), provider.getToken()])
    assert.equal(t1, 'jwt_v2')
    assert.equal(t2, 'jwt_v2')
    assert.equal(refreshCalls, 1)
    assert.equal(readOAuthState(stateFile).refresh_token, 'rt_v2')

    // bridge() auto-refreshes once on 401 and succeeds
    let mcpCalls = 0
    const mcpFetch = async (_u, opts) => {
      mcpCalls++
      const auth = opts.headers.Authorization
      if (auth === 'Bearer jwt_v2') return new Response('Unauthorized', { status: 401 })
      const body = JSON.parse(opts.body)
      if (body.method === 'initialize') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-11-25' } }), { status: 200, headers: { 'content-type': 'application/json', 'mcp-session-id': 's1' } })
      }
      if (body.method === 'notifications/initialized') return new Response('', { status: 202 })
      return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: { structuredContent: { ok: true, rotated: true } } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const mcp = bridge(provider, mcpFetch)
    const res = await mcp('list_devices', {})
    assert.equal(res.rotated, true)
    assert.equal(refreshCalls, 2)
    assert.equal(readOAuthState(stateFile).refresh_token, 'rt_v3')
    assert.ok(mcpCalls >= 3)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v8.0 autonomous-worker: fair multi-project round-robin rotates across all queued KMJ repos', async () => {
  const { DatabaseSync } = await import('node:sqlite')
  const { AutonomousCodeBridgeWorker } = await import('./autonomous-worker.js')
  const db = new DatabaseSync(':memory:')
  try {
    const claimedProjects = []
    const worker = new AutonomousCodeBridgeWorker({
      db,
      mcpBridge: async (tool, args) => {
        if (tool === 'autopilot_claim') {
          claimedProjects.push(args.project)
          return { task: { id: `t-${claimedProjects.length}` }, leaseToken: '00000000-0000-0000-0000-000000000001' }
        }
        return { ok: true }
      },
    })
    const fleet = {
      lanes: [
        { device: 'kmj-elite-main-platform', project: 'kmj-main-platform', operational: true, taskCounts: { queued: 166 }, availableSlots: 16 },
        { device: 'kmj-codebridge-elite', project: 'kmj-codebridge', operational: true, taskCounts: { queued: 90 }, availableSlots: 16 },
        { device: 'kmj-kmj-omnidesk-desktop-5fvjmet', project: 'kmj-omnidesk', operational: true, taskCounts: { queued: 30 }, availableSlots: 16 },
      ],
    }
    await worker.runOnce({ fleetOverview: fleet, now: 1000 })
    await worker.runOnce({ fleetOverview: fleet, now: 2000 })
    await worker.runOnce({ fleetOverview: fleet, now: 3000 })
    assert.deepEqual(claimedProjects, ['kmj-main-platform', 'kmj-codebridge', 'kmj-omnidesk'])
  } finally {
    db.close()
  }
})



