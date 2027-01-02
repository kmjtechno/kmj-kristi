import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { createModelFabricAnswerFn } from './planner.js'
import { tryJarvisInstantAction } from './jarvis-core.js'
import { createKristiMobileApp } from './mobile-app.js'
import { registerDefaultTools } from './telegram-daemon.js'

test('v8.2 latency fix: planner caches ModelFabric 403 admission requirement to skip wasted round-trips', async () => {
  let directPost403Calls = 0
  let admitGetCalls = 0
  const key = 'kmjmf_' + 'a'.repeat(48)
  const fakeFetch = async (url, opts = {}) => {
    if (opts.method === 'GET' && String(url).includes('/v1/models')) {
      admitGetCalls++
      return Response.json({
        object: 'list',
        modelfabric: { native_admission: { ticket: 'ticket-fast-123' } },
      })
    }
    const hasTicket = Boolean(opts.headers?.['X-ModelFabric-Admission-Ticket'])
    if (!hasTicket) {
      directPost403Calls++
      return new Response('Forbidden', { status: 403 })
    }
    return Response.json({
      choices: [{ message: { content: '{"reply":"Fast reply!","tool":null}' } }],
    })
  }

  const answerFn = createModelFabricAnswerFn({ key, fetchImpl: fakeFetch })
  const r1 = await answerFn('hello 1', null, { mode: 'chat' })
  const r2 = await answerFn('hello 2', null, { mode: 'chat' })
  assert.match(r1, /Fast reply/)
  assert.match(r2, /Fast reply/)
  // First call discovered 403 once; second call went straight to admitted flow (no second 403!)
  assert.equal(directPost403Calls, 1)
  assert.equal(admitGetCalls, 2)
})

test('v8.2 full system audit & auto-fix: instant Hinglish command finds bugs, resumes blocked jobs, runs 24x7 worker & queues Tier-C service restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v82-'))
  try {
    const queue = new Missions(join(dir, 'm.db'))
    const gate = new ApprovalGate(queue.db, 'super-secret-v82-approval-key-1234')
    const jobId = queue.add('ask audit broken task')
    queue.db.prepare("UPDATE jobs SET state='blocked' WHERE id=?").run(jobId)

    let workerRuns = 0
    const fakeWorker = {
      breaker: { state: 'CLOSED' },
      ledger: { verifyIntegrity: () => ({ valid: true, total: 5 }) },
      runOnce: async () => {
        workerRuns++
        return { status: 'COMPLETED', project: 'kmj-kristi' }
      },
    }

    const res = await tryJarvisInstantAction(
      'full system ka audit karo aur bugs find karo aur fix karo',
      {
        queue,
        gate,
        hostVitals: () => ({ hostname: 'KMJ-elite', cpuCores: 4, uptimeMin: 120, load1m: 0.4, memUsedPct: 91, memUsedGb: 7.3, memTotalGb: 8, diskUsedPct: 42, diskFreeGb: 50 }),
        probeSite: async (url) => ({ url, ok: true, status: 200, latencyMs: 35 }),
        probeSsl: async (host) => ({ host, ok: true, daysLeft: 65, issuer: 'LetsEncrypt' }),
        probeServices: () => ({ units: [{ unit: 'nginx', active: true, state: 'active' }, { unit: 'postfix.service', active: false, state: 'failed' }], allActive: false }),
        probeModelFabricHealth: async () => ({ ok: true, status: 200, readyModels: 18, authAlerts: 0, expiringTokens: 0 }),
        autonomousWorker: fakeWorker,
      }
    )

    assert.equal(res?.route, 'jarvis_system_audit_fix')
    assert.match(res.reply, /High RAM: 91%/)
    assert.match(res.reply, /Service down: postfix\.service/)
    assert.match(res.reply, /Auto-resumed 1 blocked\/failed mission/)
    assert.match(res.reply, /24x7 CodeBridge worker ran \(COMPLETED on kmj-kristi\)/)
    assert.match(res.reply, /Queued 1-tap Tier-C restart approval for postfix\.service/)
    assert.equal(workerRuns, 1)
    assert.equal(queue.get(jobId).state, 'queued')
    assert.equal(gate.listPending().length, 1)
    queue.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v8.2 Tier-B planner execution fix: /api/chat executes auto-approved Tier-B dev.autonomous_cycle instead of dropping it', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v82-app-'))
  const queue = new Missions(join(dir, 'm.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-v82-approval-key-5678')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  registerDefaultTools(registry)

  // Verify system.audit & system.audit_fix registered
  const selected = registry.select('full system audit bugs fix', 5)
  assert.ok(selected.some(t => t.name === 'system.audit' || t.name === 'system.audit_fix'))

  let autonomousExecuted = false
  const fakeWorker = {
    breaker: { state: 'CLOSED', openReason: null, noProgressCount: 0, sameErrorCount: 0 },
    ledger: { verifyIntegrity: () => ({ valid: true, total: 1 }), tail: () => [] },
    runOnce: async () => {
      autonomousExecuted = true
      return { status: 'COMPLETED', project: 'kmj-main-platform' }
    },
  }

  const fakeAnswerFn = async () => JSON.stringify({
    reply: 'Running CodeBridge autonomous bug-fix cycle now.',
    tool: { name: 'dev.autonomous_cycle', tier: 'B', target: 'kmj-main-platform', args: {}, summary: 'Run 24x7 worker' },
  })

  const token = 'test-v82-mobile-token-123456'
  const server = createKristiMobileApp({
    appToken: token,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    answerFn: fakeAnswerFn,
    aiReady: true,
    autonomousWorker: fakeWorker,
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const port = server.address().port
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ text: 'codebridge autopilot worker run please' }),
    })
    assert.equal(res.status, 200)
    const data = await res.json()
    assert.equal(autonomousExecuted, true)
    assert.match(data.reply, /Autonomous CodeBridge cycle completed \(COMPLETED on kmj-main-platform\)/)
  } finally {
    await new Promise(resolve => server.close(resolve))
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v8.2 Telegram bot: executes instant full-system audit & AI chat replies without dropping messages', async () => {
  const { TelegramJarvis } = await import('./telegram.js')
  const sent = []
  const fakeFetch = async (url, opts) => {
    const body = JSON.parse(opts.body || '{}')
    if (url.endsWith('/sendMessage')) sent.push(body.text)
    return { ok: true, json: async () => ({ ok: true, result: { message_id: sent.length } }) }
  }
  const bot = new TelegramJarvis({ botToken: '123:test-token', ownerChatId: '99999', request: fakeFetch })

  const dir = mkdtempSync(join(tmpdir(), 'kristi-v82-tg-'))
  try {
    const queue = new Missions(join(dir, 'm.db'))
    const gate = new ApprovalGate(queue.db, 'super-secret-v82-approval-key-5678')
    const memory = new JarvisMemory(queue.db)
    const registry = new ToolRegistry(queue.db)
    const heartbeat = new Heartbeat(queue.db)

    const rAudit = await bot.handleUpdate(
      { message: { chat: { id: 99999 }, text: 'full system ka audit karo' } },
      {
        queue,
        gate,
        memory,
        registry,
        heartbeat,
        kristiDeps: {
          hostVitals: () => ({ hostname: 'KMJ-elite', cpuCores: 4, uptimeMin: 60, load1m: 0.2, memUsedPct: 40, memUsedGb: 3.2, memTotalGb: 8, diskUsedPct: 35, diskFreeGb: 60 }),
          probeSite: async (url) => ({ url, ok: true, status: 200, latencyMs: 25 }),
          probeSsl: async (host) => ({ host, ok: true, daysLeft: 80, issuer: 'LetsEncrypt' }),
          probeServices: () => ({ units: [{ unit: 'nginx', active: true, state: 'active' }], allActive: true }),
          probeModelFabricHealth: async () => ({ ok: true, status: 200, readyModels: 15, authAlerts: 0, expiringTokens: 0 }),
        },
        answerFn: async () => 'AI reply from ModelFabric',
      }
    )
    assert.equal(rAudit.type, 'jarvis_instant')
    assert.equal(rAudit.route, 'jarvis_system_audit')
    assert.match(sent[0], /Full KMJ System Audit complete/i)

    const rChat = await bot.handleUpdate(
      { message: { chat: { id: 99999 }, text: 'hello kristi aaj ka plan kya hai' } },
      {
        queue,
        gate,
        memory,
        registry,
        heartbeat,
        kristiDeps: {},
        answerFn: async () => 'Namaste boss, sab ready hai!',
      }
    )
    assert.equal(rChat.type, 'llm_reply')
    assert.equal(sent[1], 'Namaste boss, sab ready hai!')
    queue.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

