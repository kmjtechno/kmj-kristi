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
import { EcosystemCoordinator, KMJ_ECOSYSTEM_CATALOG } from './ecosystem.js'
import { tryJarvisInstantAction } from './jarvis-core.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v3.1 ecosystem: scans all 8 KMJ products, persists snapshot, and handles Hinglish ecosystem command', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v31-eco-'))
  const queue = new Missions(join(dir, 'm.db'))
  const ecosystem = new EcosystemCoordinator(queue.db, {
    probeUrl: async url => ({ ok: true, status: 200, latencyMs: url.includes('kristi') ? 45 : 120 }),
  })
  try {
    const snap = await ecosystem.scan({ remote: { online: 9, devices: 10 } })
    assert.equal(snap.totalCount, KMJ_ECOSYSTEM_CATALOG.length)
    assert.equal(snap.healthyCount, KMJ_ECOSYSTEM_CATALOG.length)
    assert.equal(ecosystem.latest().totalCount, 8)

    const instant = await tryJarvisInstantAction('ecosystem status', { ecosystem })
    assert.equal(instant.route, 'kristi_ecosystem')
    assert.match(instant.reply, /KMJ Main Platform/)
    assert.match(instant.reply, /KMJ OmniDesk/)
  } finally {
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v3.1 mobile-app: serves /robots.txt, /llms.txt, GET /api/ecosystem, and zero Jarvis in HTML', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v31-pwa-'))
  const queue = new Missions(join(dir, 'm.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'test-secret-0123456789')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const dream = new DreamEngine(queue.db)
  const protocols = new ProtocolBridge(queue.db, { version: '3.1.0' })
  const ecosystem = new EcosystemCoordinator(queue.db, {
    probeUrl: async () => ({ ok: true, status: 200, latencyMs: 85 }),
  })
  const token = 'kristi-v31-token-0123456789'
  const server = createKristiMobileApp({
    appToken: token,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    dream,
    protocols,
    ecosystem,
    hostVitals: () => ({ hostname: 'KMJ-elite', load1m: 0.2, cpuCores: 4, memUsedPct: 30, memUsedGb: 2, memTotalGb: 8, diskUsedPct: 25, diskFreeGb: 60, uptimeMin: 600 }),
  })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${server.address().port}`
  const auth = { Authorization: `Bearer ${token}` }

  try {
    const robots = await (await fetch(`${base}/robots.txt`)).text()
    assert.match(robots, /User-agent:\s*\*/i)

    const llms = await (await fetch(`${base}/llms.txt`)).text()
    assert.match(llms, /KMJ TECHNO/)
    assert.match(llms, /kristi@kmjtechno\.com/)

    const html = await (await fetch(`${base}/`)).text()
    assert.equal(/jarvis/i.test(html), false, 'HTML must remain strictly Jarvis-free')
    assert.match(html, /ecoMatrix/)

    const ecoRes = await (await fetch(`${base}/api/ecosystem`, { headers: auth })).json()
    assert.equal(ecoRes.ok, true)
    assert.equal(ecoRes.ecosystem.totalCount, 8)
  } finally {
    server.close()
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
