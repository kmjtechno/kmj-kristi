import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { ApprovalGate } from './governance.js'
import { createModelFabricAnswerFn } from './planner.js'
import {
  KMJ_REPO_FLEET,
  createIntentCapsule,
  verifyIntentCapsule,
  CodingStuckDetector,
  CiSelfHealLoop,
  findFleetRepo,
} from './dev-orchestrator.js'
import { PROJECT_BLUEPRINTS, generateProjectPlan, proposeNewProject } from './project-factory.js'
import { executeApprovedAction } from './action-executor.js'
import { buildA2AAgentCard, signAgentCard, validateMcpOrigin } from './protocols.js'

test('v4.0 core: monotonic fence_token blocks zombie writes and per-provider cooldowns isolate 429s', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v40-core-'))
  const q = new Missions(join(dir, 'm.db'))
  try {
    const id = q.add('status', 'fence-job-1')
    const claimed = q.claim()
    assert.equal(claimed.id, id)
    assert.equal(claimed.fence_token, 1)

    // Stale zombie worker with old fence_token=0 cannot finish the job
    const zombieChanges = q.finish({ ...claimed, fence_token: 0 }, 'done', { hacked: true })
    assert.equal(zombieChanges, 0)

    // Current holder with fence_token=1 finishes cleanly
    const realChanges = q.finish(claimed, 'done', { ok: true })
    assert.equal(realChanges, 1)

    const now = 1_700_000_000_000
    q.setProviderCooldown('groq', now + 30000, '429')
    assert.equal(q.isProviderCoolingDown('groq', now + 1000), true)
    assert.equal(q.isProviderCoolingDown('openrouter', now + 1000), false)
    assert.equal(q.isProviderCoolingDown('groq', now + 31000), false)
  } finally {
    q.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v4.0 planner: 4-tier $0 failover skips cooling provider and passes 4096 max_tokens in code mode', async () => {
  const calls = []
  const fakeFetch = async (url, opts) => {
    const body = JSON.parse(opts.body)
    calls.push({ url, max_tokens: body.max_tokens })
    if (url.includes('groq.com')) {
      return { ok: false, status: 429, headers: new Headers({ 'retry-after': '20' }) }
    }
    return {
      ok: true,
      status: 200,
      json: async () => ({ choices: [{ message: { content: '{"reply":"Code diff ready","tool":null}' } }] }),
    }
  }

  const answerFn = createModelFabricAnswerFn({
    groqKey: 'gsk_test_key',
    openRouterKey: 'sk-or-test-key',
    fetchImpl: fakeFetch,
  })
  const out = await answerFn('generate patch', null, { mode: 'code', now: 1_700_000_000_000 })
  assert.match(out, /Code diff ready/)
  assert.equal(calls.length, 2)
  assert.equal(calls[0].max_tokens, 4096)
  assert.equal(calls[1].max_tokens, 4096)

  // Second call within 20s skips Groq completely and hits OpenRouter directly
  await answerFn('second patch', null, { mode: 'code', now: 1_700_000_005_000 })
  assert.equal(calls.length, 3)
  assert.match(calls[2].url, /openrouter\.ai/)
})

test('v4.0 dev-orchestrator: IntentCapsule, CodingStuckDetector, and bounded 3-attempt CiSelfHealLoop', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v40-dev-'))
  const q = new Missions(join(dir, 'm.db'))
  try {
    assert.equal(KMJ_REPO_FLEET.length, 8)
    assert.equal(findFleetRepo('kmj-mail-engine').host, 'KMJ-elite')

    const secret = 'test-capsule-secret-0123456789'
    const cap = createIntentCapsule({
      goal: 'Harden CI workflow',
      allowedRepos: ['kmjtechno/kmj-mail-engine'],
      maxDiffLines: 100,
      secret,
      now: 1000,
    })
    assert.equal(verifyIntentCapsule(cap, { secret, targetRepo: 'kmjtechno/kmj-mail-engine', diffLines: 40, now: 2000 }).valid, true)
    assert.equal(verifyIntentCapsule(cap, { secret, targetRepo: 'kmjtechno/kmj-main-platform', diffLines: 40, now: 2000 }).reason, 'REPO_OUT_OF_SCOPE')
    assert.equal(verifyIntentCapsule(cap, { secret, targetRepo: 'kmjtechno/kmj-mail-engine', diffLines: 250, now: 2000 }).reason, 'DIFF_LIMIT_EXCEEDED')

    const stuck = new CodingStuckDetector({ maxConsecutiveReads: 2 })
    assert.equal(stuck.record({ tool: 'read_file', args: { p: 'a' }, kind: 'read' }).stuck, false)
    assert.equal(stuck.record({ tool: 'read_file', args: { p: 'b' }, kind: 'read' }).stuck, false)
    assert.equal(stuck.record({ tool: 'read_file', args: { p: 'c' }, kind: 'read' }).reason, 'FORCE_PATCH_AFTER_CONSECUTIVE_READS')

    const healer = new CiSelfHealLoop(q.db, { maxAttempts: 3 })
    assert.equal(healer.evaluate({ repo: 'kmjtechno/kmj-mail-engine', prNumber: 200, headSha: 'aaa111', conclusion: 'failure' }).action, 'DISPATCH_WORKTREE_REPAIR')
    assert.equal(healer.evaluate({ repo: 'kmjtechno/kmj-mail-engine', prNumber: 200, headSha: 'aaa111', conclusion: 'success' }).action, 'QUARANTINE_FLAKY')

    assert.equal(healer.evaluate({ repo: 'kmjtechno/kmj-mail-engine', prNumber: 201, headSha: 'bbb111', conclusion: 'failure' }).action, 'DISPATCH_WORKTREE_REPAIR')
    assert.equal(healer.evaluate({ repo: 'kmjtechno/kmj-mail-engine', prNumber: 201, headSha: 'bbb222', conclusion: 'failure' }).action, 'DISPATCH_WORKTREE_REPAIR')
    assert.equal(healer.evaluate({ repo: 'kmjtechno/kmj-mail-engine', prNumber: 201, headSha: 'bbb333', conclusion: 'failure', commitMessage: '[ci-auto-fix]' }).action, 'ESCALATE_TO_OWNER')
  } finally {
    q.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v4.0 project-factory & protocols: scaffolds all 4 blueprints behind Tier-C HMAC gate + signed A2A + MCP Origin guard', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v40-factory-'))
  const q = new Missions(join(dir, 'm.db'))
  const gate = new ApprovalGate(q.db, 'test-gate-secret-0123456789')
  try {
    for (const bp of PROJECT_BLUEPRINTS) {
      const plan = generateProjectPlan({ name: `kmj-demo-${bp.slice(0, 6)}`, blueprint: bp })
      assert.ok(plan.files['AGENTS.md'])
      assert.ok(plan.files['.github/workflows/ci.yml'].includes('gitleaks/gitleaks-action@v3'))
      assert.ok(plan.files['.github/workflows/ci.yml'].includes('timeout-minutes:'))
      assert.ok(plan.files['.github/workflows/ci.yml'].includes('cancel-in-progress: true'))
    }

    const { proposal } = proposeNewProject(gate, { name: 'kmj-edge-sync', blueprint: 'node24-zero-dep-service' })
    assert.equal(proposal.tier, 'C')
    assert.equal(proposal.status, 'pending')

    const execRes = await executeApprovedAction({ action: 'factory.scaffold_preview', target: 'kmj-edge-sync' })
    assert.equal(execRes.executed, true)
    assert.equal(execRes.result.repository, 'kmjtechno/kmj-edge-sync')

    const card = signAgentCard(buildA2AAgentCard(), 'test-card-secret-0123456789')
    assert.equal(card.version, '4.0.0')
    assert.equal(card.signatures.length, 1)
    assert.equal(validateMcpOrigin('https://kristi.kmjtechno.com').allowed, true)
    assert.equal(validateMcpOrigin('https://evil.example.com').status, 403)
  } finally {
    q.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
