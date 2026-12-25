import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { DatabaseSync } from 'node:sqlite'
import {
  BriefingScheduler,
  ProactiveWatchdog,
  probeSslCert,
  probeSystemdServices,
  tryJarvisInstantAction,
} from './jarvis-core.js'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { WebPushManager } from './web-push.js'
import { DreamEngine } from './dream-engine.js'
import { ProtocolBridge } from './protocols.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v2.1 guard: probeSystemdServices enforces strict unit allowlist and handles inactive units', () => {
  const seen = []
  const fakeExec = (cmd, args) => {
    seen.push([cmd, ...args])
    if (args[1] === 'postgresql') return 'inactive\n'
    return 'active\n'
  }
  const out = probeSystemdServices(['nginx', 'postgresql', 'sshd', '; rm -rf /'], fakeExec)
  assert.equal(out.units.length, 2)
  assert.deepEqual(out.units.map(u => u.unit), ['nginx', 'postgresql'])
  assert.equal(out.allActive, false)
  assert.equal(seen.length, 2)
})

test('v2.1 guard: probeSslCert parses expiry days and ProactiveWatchdog alerts on <14d SSL & inactive service', async () => {
  const in5Days = new Date(Date.now() + 5 * 86400000).toUTCString()
  const fakeTls = (_opts, onConnect) => {
    const sock = new EventEmitter()
    sock.setTimeout = () => {}
    sock.getPeerCertificate = () => ({ valid_to: in5Days, issuer: { O: "Let's Encrypt" } })
    sock.end = () => {}
    sock.destroy = () => {}
    queueMicrotask(onConnect)
    return sock
  }
  const cert = await probeSslCert('kristi.kmjtechno.com', 443, fakeTls)
  assert.equal(cert.ok, true)
  assert.ok(cert.daysLeft >= 4 && cert.daysLeft <= 5)
  assert.equal(cert.issuer, "Let's Encrypt")

  const bad = await probeSslCert('bad host; rm -rf /')
  assert.equal(bad.ok, false)
  assert.equal(bad.error, 'INVALID_HOST')

  const db = new DatabaseSync(':memory:')
  const heartbeat = new Heartbeat(db)
  const wd = new ProactiveWatchdog({
    heartbeat,
    hostVitals: () => ({ hostname: 'KMJ-elite', cpuCores: 16, load1m: 0.2, memUsedPct: 20, memUsedGb: 6, memTotalGb: 32, diskUsedPct: 25, diskFreeGb: 700, uptimeMin: 100 }),
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 42 }),
    probeServices: () => ({ units: [{ unit: 'nginx', active: false, state: 'failed' }], allActive: false }),
    probeSsl: async host => ({ host, ok: true, daysLeft: 5, issuer: "Let's Encrypt" }),
  })
  const res = await wd.tick(Date.now())
  assert.ok(res.alerts.some(a => a.id === 'svc_nginx' && a.severity === 'P0'))
  assert.ok(res.alerts.some(a => a.id === 'ssl_expiry' && a.severity === 'P1'))
})

test('v2.1 guard: BriefingScheduler deduplicates IST morning/evening slots and tryJarvisInstantAction records bi-temporal facts', async () => {
  const db = new DatabaseSync(':memory:')
  const sched = new BriefingScheduler(db)
  // 2026-12-25 03:35 UTC == 2026-12-25 09:05 IST (morning slot)
  const morningTs = Date.parse('2026-12-25T03:35:00Z')
  const due1 = sched.dueSlot(morningTs)
  assert.equal(due1?.slot, 'morning')
  sched.markSent(due1.key, due1.slot, morningTs)
  assert.equal(sched.dueSlot(morningTs + 60000), null)

  const mem = new JarvisMemory(db)
  const dream = new DreamEngine(db)
  const res = await tryJarvisInstantAction('yaad rakho deploy hamesha raat ko karna hai', { memory: mem, dream })
  assert.equal(res.route, 'jarvis_remember')
  const facts = dream.activeFacts('owner')
  assert.equal(facts.length, 1)
  assert.match(facts[0].dst, /deploy hamesha/i)

  const sslRes = await tryJarvisInstantAction('ssl check', {
    probeSsl: async host => ({ host, ok: true, daysLeft: 88, issuer: "Let's Encrypt" }),
  })
  assert.equal(sslRes.route, 'jarvis_ssl_health')
  assert.match(sslRes.reply, /88d left/)

  const svcRes = await tryJarvisInstantAction('services check', {
    probeServices: () => ({ units: [{ unit: 'nginx', active: true, state: 'active' }], allActive: true }),
  })
  assert.equal(svcRes.route, 'jarvis_services_health')
  assert.match(svcRes.reply, /nginx=active/)
})

test('v2.1 guard: /api/brain/export is secret-free and /api/briefing/push dispatches briefing', async () => {
  const queue = new Missions(':memory:')
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'super-secret-hmac-key-v21-0001')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const pushSent = []
  const webPush = new WebPushManager(queue.db, {
    fetchImpl: async (url, opts) => { pushSent.push({ url, opts }); return { ok: true, status: 201 } },
  })
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: 'v2.1.0-test' })

  memory.save({ kind: 'semantic', title: 'Owner Preference', body: 'Use Hinglish replies', origin: 'owner' })
  dream.assertFact({ src: 'owner', rel: 'stack', dst: 'Node 24 zero-dep' })

  const token = 'test-mobile-token-v21-00000001'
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
    probeSite: async url => ({ url, ok: true, status: 200, latencyMs: 31 }),
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const { port } = srv.address()
  const base = `http://127.0.0.1:${port}`
  const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  try {
    const exp = await fetch(`${base}/api/brain/export`, { headers: auth })
    assert.equal(exp.status, 200)
    const expText = await exp.text()
    assert.ok(!expText.includes(token), 'Must never leak appToken')
    assert.ok(!expText.includes('super-secret-hmac-key'), 'Must never leak approvalSecret')
    assert.ok(!expText.includes('private_pem'), 'Must never leak VAPID private key')
    const brain = JSON.parse(expText)
    assert.equal(brain.memories.length, 1)
    assert.equal(brain.facts.length, 1)
    assert.ok(Array.isArray(brain.blocks))

    const pushRes = await fetch(`${base}/api/briefing/push`, { method: 'POST', headers: auth, body: '{}' })
    assert.equal(pushRes.status, 200)
    const pushData = await pushRes.json()
    assert.equal(pushData.ok, true)
    assert.ok(pushData.headline)
  } finally {
    srv.close()
    queue.db.close()
  }
})
