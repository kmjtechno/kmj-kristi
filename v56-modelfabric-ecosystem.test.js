import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { JarvisMemory } from './memory.js'
import { ApprovalGate } from './governance.js'
import { ToolRegistry, Heartbeat } from './router.js'
import { EcosystemCoordinator } from './ecosystem.js'
import { tryJarvisInstantAction } from './jarvis-core.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v5.6: 0-token Hinglish modelfabric status & ecosystem status with live fleetOverview', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v56-core-'))
  const queue = new Missions(join(dir, 'm.db'))
  const ecosystem = new EcosystemCoordinator(queue.db, {
    probeUrl: async url => ({ ok: true, status: 200, latencyMs: 12, url }),
  })
  try {
    const healthy = await tryJarvisInstantAction('modelfabric status', {
      probeModelFabricHealth: async () => ({ ok: true, status: 200, readyModels: 24, authAlerts: 0, expiringTokens: 0 }),
    })
    assert.equal(healthy?.route, 'kristi_modelfabric_health')
    assert.match(healthy.reply, /24 ready models/i)
    assert.match(healthy.reply, /Sab tokens healthy hain/i)

    const warning = await tryJarvisInstantAction('ai models batao', {
      modelFabricHealth: () => ({ ok: true, status: 200, readyModels: 19, authAlerts: 1, expiringTokens: 2 }),
    })
    assert.equal(warning?.route, 'kristi_modelfabric_health')
    assert.match(warning.reply, /1 auth alert/i)
    assert.match(warning.reply, /2 expiring token/i)

    const down = await tryJarvisInstantAction('token alerts check', {
      modelFabricHealth: () => ({ ok: false, status: 401, readyModels: 0, authAlerts: 1, expiringTokens: 0 }),
    })
    assert.equal(down?.route, 'kristi_modelfabric_health')
    assert.match(down.reply, /HTTP 401/i)

    const eco = await tryJarvisInstantAction('ecosystem status', {
      ecosystem,
      fetchFleetOverview: async () => ({
        lanes: [
          { project: 'kmj-cloudos', device: 'kmj-elite-cloudos', operational: true, connectionStatus: 'READY', taskCounts: { queued: 1 }, availableSlots: 2 },
        ],
      }),
      services: { units: [{ unit: 'postfix.service', active: true, state: 'active' }] },
    })
    assert.equal(eco?.route, 'kristi_ecosystem')
    assert.match(eco.reply, /KMJ CloudOS \[ONLINE\] — READY \(1 queued, 2 slots\)/)
    assert.match(eco.reply, /KMJ Mail Engine \[ONLINE\] — postfix=active/)
  } finally {
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v5.6: mobile-app /api/chat instant modelfabric route + spokenReply + quick chips + README sync', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v56-app-'))
  const queue = new Missions(join(dir, 'm.db'))
  const memory = new JarvisMemory(queue.db)
  const gate = new ApprovalGate(queue.db, 'test-secret-v56-123456')
  const registry = new ToolRegistry(queue.db)
  const heartbeat = new Heartbeat(queue.db)
  const ecosystem = new EcosystemCoordinator(queue.db, {
    probeUrl: async () => ({ ok: true, status: 200, latencyMs: 10 }),
  })
  const token = 'kristi-v56-token-123456'
  const srv = createKristiMobileApp({
    appToken: token,
    queue,
    memory,
    gate,
    registry,
    heartbeat,
    ecosystem,
    aiReady: true,
    modelFabricHealth: () => ({ ok: true, status: 200, readyModels: 22, authAlerts: 0, expiringTokens: 1 }),
    probeModelFabricHealth: async () => ({ ok: true, status: 200, readyModels: 22, authAlerts: 0, expiringTokens: 1 }),
  })
  await new Promise(r => srv.listen(0, '127.0.0.1', r))
  const base = `http://127.0.0.1:${srv.address().port}`
  try {
    const html = await (await fetch(`${base}/`)).text()
    assert.match(html, /data-q="modelfabric status"/)
    assert.match(html, /data-q="ecosystem status"/)

    const chatRes = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'modelfabric status' }),
    })
    assert.equal(chatRes.status, 200)
    const chat = await chatRes.json()
    assert.equal(chat.mode, 'instant')
    assert.equal(chat.route, 'kristi_modelfabric_health')
    assert.match(chat.reply, /22 ready models/i)
    assert.ok(typeof chat.spokenReply === 'string' && chat.spokenReply.length > 0)

    const readme = readFileSync(new URL('./README.md', import.meta.url), 'utf8')
    assert.match(readme, /\*\*v5\.6\*\*/)
    assert.match(readme, /v5\.5 – v5\.6 Security Hardening/)
  } finally {
    await new Promise(r => srv.close(r))
    queue.db.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
