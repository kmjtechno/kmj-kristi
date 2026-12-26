// Kristi AI v4.1 Phase 2 Tests: Live /api/dev/* & /api/factory/* routes, UI cards, and zero-Jarvis branding.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { DreamEngine } from './dream-engine.js'
import { ProtocolBridge } from './protocols.js'
import { RoutineEngine } from './routines.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v4.1 Phase 2: /api/dev/*, /api/factory/*, /api/state devEngine, routines dev.ci_watch, and pure Kristi UI', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v41-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'phase2-approval-secret-2026-kmj')
    const registry = new ToolRegistry(queue.db)
    const heartbeat = new Heartbeat(queue.db)
    const dream = new DreamEngine(queue.db)
    const protocols = new ProtocolBridge(queue.db, { version: '4.1.0' })
    const routines = new RoutineEngine(queue.db)

    // Verify dev.ci_watch routine is allowed
    const rtn = routines.add({ name: '24x7 CI Watch', action: 'dev.ci_watch', intervalMin: 15 })
    assert.equal(rtn.action, 'dev.ci_watch')

    const appToken = 'phase2-app-token-1234567890'
    const server = createKristiMobileApp({ appToken, queue, memory, gate, registry, heartbeat, dream, protocols, routines })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`
    const auth = { Authorization: `Bearer ${appToken}`, 'Content-Type': 'application/json' }

    try {
      // 1. HTML contains Dev Engine & Project Factory cards and zero Jarvis text
      const html = await (await fetch(`${base}/`)).text()
      assert.match(html, /24x7 Autonomous Dev Engine/)
      assert.match(html, /Greenfield Project Factory/)
      assert.equal(/jarvis/i.test(html), false)

      // 2. GET /api/dev/fleet returns all 8 KMJ repos
      const fleetRes = await (await fetch(`${base}/api/dev/fleet`, { headers: auth })).json()
      assert.equal(fleetRes.ok, true)
      assert.equal(fleetRes.fleet.length, 8)

      // 3. POST /api/dev/plan creates signed IntentCapsule and enqueues mission
      const planRes = await (await fetch(`${base}/api/dev/plan`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ repo: 'kmj-main-platform', goal: 'Audit and harden CI workflow' }),
      })).json()
      assert.equal(planRes.ok, true)
      assert.equal(planRes.repo.id, 'kmj-main-platform')
      assert.ok(planRes.capsule.signature.length === 64)
      assert.ok(planRes.jobId)

      // 4. POST /api/dev/ci-event tracks repair & detects same-SHA flake
      const ciFail = await (await fetch(`${base}/api/dev/ci-event`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ repo: 'kmjtechno/kmj-codebridge', prNumber: 2001, headSha: 'abc1234567890', conclusion: 'failure' }),
      })).json()
      assert.equal(ciFail.ok, true)
      assert.equal(ciFail.decision.action, 'DISPATCH_WORKTREE_REPAIR')

      const ciFlake = await (await fetch(`${base}/api/dev/ci-event`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ repo: 'kmjtechno/kmj-codebridge', prNumber: 2001, headSha: 'abc1234567890', conclusion: 'success' }),
      })).json()
      assert.equal(ciFlake.decision.action, 'QUARANTINE_FLAKY')

      // 5. GET /api/factory/blueprints returns 4 vetted blueprints
      const bpRes = await (await fetch(`${base}/api/factory/blueprints`, { headers: auth })).json()
      assert.equal(bpRes.ok, true)
      assert.equal(bpRes.blueprints.length, 4)

      // 6. POST /api/factory/propose creates Tier-C pending approval
      const facRes = await (await fetch(`${base}/api/factory/propose`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ name: 'kmj-edge-monitor', blueprint: 'node24-zero-dep-service', description: 'Zero-dep edge monitor' }),
      })).json()
      assert.equal(facRes.ok, true)
      assert.equal(facRes.plan.repository, 'kmjtechno/kmj-edge-monitor')
      assert.equal(facRes.proposal.tier, 'C')
      assert.equal(facRes.proposal.status, 'pending')

      // 7. GET /api/state includes devEngine with fleet, blueprints, and ciRepairs
      const state = await (await fetch(`${base}/api/state`, { headers: auth })).json()
      assert.equal(state.devEngine.fleet.length, 8)
      assert.equal(state.devEngine.blueprints.length, 4)
      assert.equal(state.devEngine.ciRepairs.length, 1)
      assert.equal(state.devEngine.ciRepairs[0].status, 'flaky_quarantine')
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
