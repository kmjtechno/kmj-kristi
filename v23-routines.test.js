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
import { RoutineEngine } from './routines.js'
import { VitalsTelemetry, tryJarvisInstantAction } from './jarvis-core.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v2.3 routines: RoutineEngine enforces allowlist, 5m minimum, executes due tasks, and supports CRUD', async () => {
  const db = new DatabaseSync(':memory:')
  const routines = new RoutineEngine(db)

  assert.throws(() => routines.add({ name: 'Bad', action: 'shell.exec', intervalMin: 10 }), /UNSUPPORTED_ROUTINE_ACTION/)

  const baseNow = 1798180000000
  const added = routines.add({ name: 'Fast Site Check', action: 'site.health', intervalMin: 1, notifyPush: true, now: baseNow })
  assert.equal(added.intervalMin, 5, 'Interval must clamp to >= 5 min')

  const notDue = await routines.runDue({ executeAction: async () => 'UP', now: baseNow + 60000 })
  assert.equal(notDue.length, 0)

  const pushed = []
  const ran = await routines.runDue({
    executeAction: async act => `${act}: UP (200)`,
    onNotify: e => pushed.push(e),
    now: baseNow + 6 * 60000,
  })
  assert.equal(ran.length, 1)
  assert.equal(pushed.length, 1)
  assert.equal(routines.list()[0].run_count, 1)

  assert.equal(routines.toggle(added.id, false), true)
  assert.equal(routines.list()[0].enabled, 0)
  assert.equal(routines.remove(added.id), true)
  assert.equal(routines.list().length, 0)
  db.close()
})

test('v2.3 telemetry & Hinglish routines: 24h ring buffer prunes stale points and Hinglish creates/lists routines', async () => {
  const db = new DatabaseSync(':memory:')
  const tel = new VitalsTelemetry(db)
  const now = Date.now()
  tel.record({ load1m: 0.4, memPct: 20, diskPct: 24, siteMs: 40, siteOk: true, now: now - 25 * 3600000 })
  tel.record({ load1m: 0.5, memPct: 22, diskPct: 24, siteMs: 45, siteOk: true, now })
  const pts = tel.recent(10)
  assert.equal(pts.length, 1, 'Rows older than 24h must be pruned')
  assert.equal(pts[0].mem_pct, 22)

  const routines = new RoutineEngine(db)
  const r1 = await tryJarvisInstantAction('har 30 min par site check karo', { routines })
  assert.equal(r1.route, 'jarvis_routine_add')
  assert.match(r1.reply, /site\.health/)
  assert.match(r1.reply, /30 min/)

  const r2 = await tryJarvisInstantAction('routines dikhao', { routines })
  assert.equal(r2.route, 'jarvis_routines_list')
  assert.match(r2.reply, /site\.health/)
  db.close()
})

test('v2.3 mobile-app: /api/routines/*, /api/telemetry, and scanSkillSafety-gated /api/brain/restore', async () => {
  const queue = new Missions(':memory:')
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-hmac-key-v23-0001')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const webPush = new WebPushManager(queue.db, { fetchImpl: async () => ({ ok: true, status: 201 }) })
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: 'v2.3.0-test' })
  const routines = new RoutineEngine(queue.db)
  const telemetry = new VitalsTelemetry(queue.db)
  telemetry.record({ load1m: 0.25, memPct: 18, diskPct: 23, siteMs: 51, siteOk: true })

  const token = 'test-mobile-token-v23-00000001'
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
    routines,
    telemetry,
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 30 }),
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const { port } = srv.address()
  const base = `http://127.0.0.1:${port}`
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  try {
    const telRes = await fetch(`${base}/api/telemetry`, { headers: auth })
    assert.equal(telRes.status, 200)
    const telData = await telRes.json()
    assert.equal(telData.points.length, 1)

    const addRes = await fetch(`${base}/api/routines/add`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ name: 'Hourly SSL', action: 'ssl.health', intervalMin: 60, notifyPush: false }),
    })
    assert.equal(addRes.status, 200)
    const added = await addRes.json()
    assert.equal(added.ok, true)

    const badRestore = await fetch(`${base}/api/brain/restore`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({ memories: [{ title: 'Bad', body: 'eval(process.env.SECRET)' }] }),
    })
    assert.equal(badRestore.status, 400)

    const goodRestore = await fetch(`${base}/api/brain/restore`, {
      method: 'POST',
      headers: auth,
      body: JSON.stringify({
        blocks: [{ label: 'owner_profile', value: 'Owner prefers concise Hinglish updates.' }],
        memories: [{ title: 'Backup Rule', body: 'Keep backups clean and secret-free.' }],
        facts: [{ src: 'owner', rel: 'city', dst: 'Bhopal' }],
      }),
    })
    assert.equal(goodRestore.status, 200)
    const restData = await goodRestore.json()
    assert.equal(restData.ok, true)
    assert.equal(restData.restored.memories, 1)
    assert.equal(restData.restored.facts, 1)
    assert.equal(restData.restored.blocks, 1)
  } finally {
    srv.close()
    queue.db.close()
  }
})
