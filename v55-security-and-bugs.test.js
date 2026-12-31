// Kristi AI v5.5 Security Hardening, Approval Payload Integrity & Live Ecosystem Tests (Zero npm dependencies).
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Missions } from './core.js'
import { ApprovalGate } from './governance.js'
import { JarvisMemory } from './memory.js'
import { EcosystemCoordinator, KMJ_ECOSYSTEM_CATALOG } from './ecosystem.js'
import { createKristiMobileApp } from './mobile-app.js'

test('v5.5 governance: persists payload_json, verifies SHA-256 integrity, and delivers payload to executeApprovedAction', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v55-gov-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const gate = new ApprovalGate(queue.db, 'v55-secret-hmac-key-2026-kmj')
    const prop = gate.propose({
      tier: 'C',
      action: 'factory.scaffold_preview',
      target: 'kmj-edge-probe',
      payload: { name: 'kmj-edge-probe', blueprint: 'node24-zero-dep-service', description: 'Edge probe service' },
      diffSummary: 'Preview scaffold',
      origin: 'owner',
    })
    assert.equal(prop.status, 'pending')

    const approved = gate.approve(prop.id, prop.token)
    assert.equal(approved.status, 'approved')
    assert.equal(approved.payload.name, 'kmj-edge-probe')
    assert.equal(approved.payload.blueprint, 'node24-zero-dep-service')

    // Tampered payload_json must abort with PAYLOAD_INTEGRITY_MISMATCH
    const prop2 = gate.propose({
      tier: 'C',
      action: 'pr.merge',
      target: 'kmjtechno/kmj-main-platform',
      payload: { repository: 'kmjtechno/kmj-main-platform', number: 1797, expectedHeadSha: '4bcd92ed279b9c9e57604572527db9f397c98171' },
      origin: 'owner',
    })
    queue.db.prepare('UPDATE pending_approvals SET payload_json = ? WHERE id = ?').run(JSON.stringify({ number: 9999 }), prop2.id)
    assert.throws(() => gate.approve(prop2.id, prop2.token), /PAYLOAD_INTEGRITY_MISMATCH/)
    queue.db.close()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v5.5 mobile-app: enforces CSP/X-Frame-Options, API Origin guard, 401 rate-limit, planner spokenReply, and ModelFabric health', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kristi-v55-app-'))
  try {
    const queue = new Missions(join(dir, 'missions.db'))
    const memory = new JarvisMemory(queue.db)
    const gate = new ApprovalGate(queue.db, 'v55-mobile-secret-2026-kmj')
    const appToken = 'kristi-v55-owner-access-token-001'

    const server = createKristiMobileApp({
      appToken,
      queue,
      memory,
      gate,
      modelFabricHealth: () => ({ ok: true, status: 200, readyModels: 18, authAlerts: 0, expiringTokens: 0 }),
      answerFn: async () => '• KMJ TECHNO server healthy hai.\n• Sab 8 ecosystem products online hain.\n• Koi alert pending nahi hai.',
    })
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address()
    const base = `http://127.0.0.1:${port}`

    try {
      // Security headers on GET /
      const rootRes = await fetch(`${base}/`)
      assert.equal(rootRes.status, 200)
      assert.equal(rootRes.headers.get('x-frame-options'), 'DENY')
      assert.match(rootRes.headers.get('content-security-policy') || '', /frame-ancestors 'none'/)

      // Cross-origin /api/* request blocked with 403
      const badOrigin = await fetch(`${base}/api/state`, {
        headers: { Authorization: `Bearer ${appToken}`, Origin: 'https://evil.example.com' },
      })
      assert.equal(badOrigin.status, 403)

      // Authorized /api/state exposes modelFabric health
      const stateRes = await fetch(`${base}/api/state`, { headers: { Authorization: `Bearer ${appToken}` } })
      assert.equal(stateRes.status, 200)
      const state = await stateRes.json()
      assert.equal(state.modelFabric.ok, true)
      assert.equal(state.modelFabric.readyModels, 18)

      // /api/chat planner route returns spokenReply
      const chatRes = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${appToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Aaj ka business plan samjhao' }),
      })
      assert.equal(chatRes.status, 200)
      const chat = await chatRes.json()
      assert.equal(chat.mode, 'planner')
      assert.ok(typeof chat.spokenReply === 'string' && chat.spokenReply.length > 0)

      // Brute-force 401 attempts trigger 429 RATE_LIMITED
      for (let i = 0; i < 10; i++) {
        const failRes = await fetch(`${base}/api/state`, { headers: { Authorization: 'Bearer wrong-token-attempt' } })
        assert.equal(failRes.status, 401)
      }
      const blockedRes = await fetch(`${base}/api/state`, { headers: { Authorization: 'Bearer wrong-token-attempt' } })
      assert.equal(blockedRes.status, 429)
    } finally {
      await new Promise(resolve => server.close(resolve))
      queue.db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('v5.5 ecosystem: kmj-codebridge probes real /api/v5/connect-status endpoint', async () => {
  const cb = KMJ_ECOSYSTEM_CATALOG.find(p => p.id === 'kmj-codebridge')
  assert.equal(cb.url, 'https://kmjtechno.com/api/v5/connect-status')
})
