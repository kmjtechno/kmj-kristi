import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { WebPushManager } from './web-push.js'
import { DreamEngine } from './dream-engine.js'
import { ProtocolBridge } from './protocols.js'
import { ProactiveWatchdog, tryJarvisInstantAction } from './jarvis-core.js'
import { executeApprovedAction } from './action-executor.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v2.2 ops: executeApprovedAction runs allowlisted local actions and receipt-gates host supervisor actions', async () => {
  const queue = new Missions(':memory:')
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-hmac-key-v22-0001')
  const dream = new DreamEngine(queue.db)
  const webPush = new WebPushManager(queue.db, { fetchImpl: async () => ({ ok: true, status: 201 }) })

  const jobId = queue.add('status')
  queue.db.prepare("UPDATE jobs SET state='blocked' WHERE id=?").run(jobId)

  const r1 = await executeApprovedAction({ action: 'queue.retry_blocked', target: 'queue' }, { queue, dream })
  assert.equal(r1.executed, true)
  assert.equal(r1.result.resumed, 1)

  const r2 = await executeApprovedAction({ action: 'dream.consolidate', target: 'memory' }, { memory, dream })
  assert.equal(r2.executed, true)

  const r3 = await executeApprovedAction({ action: 'memory.prune_stale', target: 'approvals' }, { gate, dream })
  assert.equal(r3.executed, true)

  const r4 = await executeApprovedAction({ action: 'service.restart', target: 'nginx' }, { dream })
  assert.equal(r4.executed, false)
  assert.equal(r4.status, 'APPROVED_FOR_HOST_SUPERVISOR')

  const r5 = await executeApprovedAction({ action: 'shell.exec', target: '/' }, { dream, webPush })
  assert.equal(r5.executed, false)
  assert.equal(r5.status, 'UNSUPPORTED_ACTION')

  queue.db.close()
})

test('v2.2 ops: ProactiveWatchdog emits recovery event when alerting site returns UP', async () => {
  const db = new DatabaseSync(':memory:')
  const heartbeat = new Heartbeat(db)
  let siteUp = false
  const wd = new ProactiveWatchdog({
    heartbeat,
    hostVitals: () => ({ hostname: 'KMJ-elite', cpuCores: 16, load1m: 0.3, memUsedPct: 20, memUsedGb: 6, memTotalGb: 32, diskUsedPct: 25, diskFreeGb: 700, uptimeMin: 200 }),
    probeSite: async url => siteUp ? { url, ok: true, status: 200, latencyMs: 35 } : { url, ok: false, status: 502, latencyMs: 50 },
  })
  const t1 = await wd.tick(Date.now())
  assert.equal(t1.alerts.length, 1)
  assert.equal(t1.resolved.length, 0)

  siteUp = true
  const t2 = await wd.tick(Date.now() + 60000)
  assert.equal(t2.alerts.length, 0)
  assert.equal(t2.resolved.length, 1)
  assert.equal(t2.resolved[0].id, 'site_down')
  assert.match(t2.resolved[0].message, /Resolved:/i)
  db.close()
})

test('v2.2 ops: Hinglish recall, pending approvals, and dream commands execute at 0 LLM tokens', async () => {
  const db = new DatabaseSync(':memory:')
  const memory = new JarvisMemory(db)
  const dream = new DreamEngine(db)
  const gate = new ApprovalGate(db, 'super-secret-hmac-key-v22-0002')

  memory.save({ kind: 'semantic', title: 'Server Rule', body: 'Always test before restart', origin: 'owner' })
  dream.assertFact({ src: 'owner', rel: 'deploy', dst: 'night window only' })
  gate.propose({ tier: 'C', action: 'queue.retry_blocked', target: 'queue', origin: 'owner' })

  const r1 = await tryJarvisInstantAction('kya yaad hai server', { memory, dream })
  assert.equal(r1.route, 'jarvis_recall')
  assert.match(r1.reply, /Always test before restart/)
  assert.match(r1.reply, /night window only/)

  const r2 = await tryJarvisInstantAction('approvals dikhao', { gate })
  assert.equal(r2.route, 'jarvis_approvals')
  assert.match(r2.reply, /queue\.retry_blocked/)

  const r3 = await tryJarvisInstantAction('dream chalao', { memory, dream })
  assert.equal(r3.route, 'jarvis_dream')
  assert.match(r3.reply, /Dream consolidation complete/i)
  db.close()
})

test('v2.2 ops: /api/approve executes safe local action and /api/state includes active bi-temporal facts', async () => {
  const queue = new Missions(':memory:')
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-hmac-key-v22-0003')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const webPush = new WebPushManager(queue.db, { fetchImpl: async () => ({ ok: true, status: 201 }) })
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: 'v2.2.0-test' })

  dream.assertFact({ src: 'owner', rel: 'timezone', dst: 'Asia/Kolkata IST' })
  const jobId = queue.add('status')
  queue.db.prepare("UPDATE jobs SET state='blocked' WHERE id=?").run(jobId)

  const token = 'test-mobile-token-v22-00000001'
  const srv = createKristiMobileApp({
    appToken: token,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    webPush,
    dream,
    protocols,
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 25 }),
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const { port } = srv.address()
  const base = `http://127.0.0.1:${port}`
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  try {
    const pRes = await fetch(`${base}/api/propose`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ tier: 'C', action: 'queue.retry_blocked', target: 'queue', diffSummary: 'Retry stuck jobs' }),
    })
    const { proposal } = await pRes.json()
    assert.equal(proposal.status, 'pending')

    const stRes = await fetch(`${base}/api/state`, { headers: auth })
    const state = await stRes.json()
    assert.equal(state.facts.length, 1)
    assert.equal(state.facts[0].dst, 'Asia/Kolkata IST')
    const pending = state.approvals.find(a => a.id === proposal.id)
    assert.ok(pending?.sig)

    const apRes = await fetch(`${base}/api/approve`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ id: pending.id, sig: pending.sig }),
    })
    assert.equal(apRes.status, 200)
    const apData = await apRes.json()
    assert.equal(apData.ok, true)
    assert.equal(apData.execution.executed, true)
    assert.equal(apData.execution.result.resumed, 1)
  } finally {
    srv.close()
    queue.db.close()
  }
})
