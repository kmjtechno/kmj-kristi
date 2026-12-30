import test from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { ApprovalGate } from './governance.js'
import { EcosystemCoordinator } from './ecosystem.js'
import { SupremeOrchestrator, SUPREME_AUTONOMY_POLICY } from './supreme-orchestrator.js'

function createMemDb() {
  return new DatabaseSync(':memory:')
}

test('SUPREME_AUTONOMY_POLICY enforces L3/L4 HOTL invariants', () => {
  assert.equal(SUPREME_AUTONOMY_POLICY.mode, 'HUMAN_ON_THE_LOOP_L3_L4')
  assert.equal(SUPREME_AUTONOMY_POLICY.tiers.A.ownerAction, 'none')
  assert.equal(SUPREME_AUTONOMY_POLICY.tiers.C.ownerAction, '1-tap-hmac-approve')
  assert.equal(SUPREME_AUTONOMY_POLICY.tiers.D.ownerAction, 'explicit-owner-cli')
  assert.ok(SUPREME_AUTONOMY_POLICY.invariants.includes('neverAutoApproveTierCD=true'))
})

test('SupremeOrchestrator silently auto-heals expired approvals and blocked missions within hourly circuit breaker', async () => {
  const db = createMemDb()
  const gate = new ApprovalGate(db, 'test-supreme-secret-key-2026')
  const eco = new EcosystemCoordinator(db, {
    probeUrl: async () => ({ ok: true, status: 200, latencyMs: 42 }),
  })
  const supreme = new SupremeOrchestrator(db, { maxAutoRetriesPerHour: 2 })

  // Create one expired Tier-C approval and one active Tier-C approval
  const expired = gate.propose({ tier: 'C', action: 'pr.merge', target: 'kmj-main-platform#1', ttlMs: 30000, now: 1000 })
  const active = gate.propose({ tier: 'C', action: 'service.restart', target: 'nginx', ttlMs: 600000, now: 100000 })
  assert.equal(expired.status, 'pending')
  assert.equal(active.status, 'pending')

  // Mock mission queue with 3 blocked jobs (only 2 should auto-retry due to circuit breaker)
  const jobs = [
    { id: 'j1', state: 'blocked' },
    { id: 'j2', state: 'failed' },
    { id: 'j3', state: 'blocked' },
  ]
  const queue = {
    list: () => jobs,
    resume: (id) => {
      const j = jobs.find(x => x.id === id)
      if (!j || j.state === 'queued') return 0
      j.state = 'queued'
      return 1
    },
  }

  const cycle1 = await supreme.runCycle({
    ecosystem: eco,
    queue,
    gate,
    hostVitals: { diskUsedPct: 45, memUsedPct: 50 },
    now: 200000,
  })

  // Expired approval pruned, active Tier-C approval NEVER auto-approved
  assert.equal(gate.listPending(200000).length, 1)
  assert.equal(gate.listPending(200000)[0].id, active.id)
  assert.equal(cycle1.autoHealed.length, 2)
  assert.equal(jobs.filter(j => j.state === 'queued').length, 2)
  assert.equal(jobs[2].state, 'blocked')

  // Next cycle within the same hour sees circuit breaker open for remaining blocked job j3
  const cycle2 = await supreme.runCycle({
    ecosystem: eco,
    queue,
    gate,
    hostVitals: { diskUsedPct: 45, memUsedPct: 50 },
    now: 205000,
  })
  assert.ok(cycle2.escalations.some(e => e.title.includes('Circuit Breaker Open')))
  assert.ok(supreme.recentActions(10).length >= 3)
  db.close()
})

test('SupremeOrchestrator reports zero manual action when ecosystem is healthy and deduplicates escalations', async () => {
  const db = createMemDb()
  const ecoOk = new EcosystemCoordinator(db, {
    probeUrl: async () => ({ ok: true, status: 200, latencyMs: 30 }),
  })
  const supreme = new SupremeOrchestrator(db, { escalationCooldownMs: 600000 })

  const clean = await supreme.runCycle({
    ecosystem: ecoOk,
    hostVitals: { diskUsedPct: 40, memUsedPct: 45 },
    now: 1000000,
  })
  assert.equal(clean.healthScore, 100)
  assert.equal(clean.ownerEffortRequired, false)
  assert.ok(clean.executiveReport.includes('Koi manual kaam nahi'))

  // Now simulate degraded site -> first cycle notifies, second within cooldown suppresses duplicate push
  const ecoBad = new EcosystemCoordinator(db, {
    probeUrl: async (u) => u.includes('kmjtechno.com/omnidesk')
      ? { ok: false, status: 503, latencyMs: 500, error: 'HTTP 503' }
      : { ok: true, status: 200, latencyMs: 35 },
  })
  const bad1 = await supreme.runCycle({ ecosystem: ecoBad, hostVitals: { diskUsedPct: 40, memUsedPct: 45 }, now: 1500000 })
  assert.equal(bad1.ownerEffortRequired, true)
  assert.equal(bad1.newlyNotifiable.length, 1)
  assert.ok(bad1.healthScore < 100)

  const bad2 = await supreme.runCycle({ ecosystem: ecoBad, hostVitals: { diskUsedPct: 40, memUsedPct: 45 }, now: 1560000 })
  assert.equal(bad2.escalations.length, 1)
  assert.equal(bad2.newlyNotifiable.length, 0)
  db.close()
})

test('SupremeOrchestrator ignores retired google-vps in fleet count and tracks ModelFabric health', async () => {
  const db = createMemDb()
  const ecoOk = new EcosystemCoordinator(db, {
    probeUrl: async () => ({ ok: true, status: 200, latencyMs: 25 }),
  })
  const supreme = new SupremeOrchestrator(db, { escalationCooldownMs: 600000 })

  const healthy = await supreme.runCycle({
    ecosystem: ecoOk,
    fleetOverview: {
      totalAuthorizedProjects: 3,
      ready: 2,
      lanes: [
        { device: 'kmj-codebridge-elite', operational: true },
        { device: 'kmj-kristi-kmj-elite', operational: true },
        { device: 'google-vps', operational: false },
      ],
    },
    modelFabricStatus: { ok: true, status: 200, readyModels: 34, authAlerts: 0, expiringTokens: 0 },
    hostVitals: { diskUsedPct: 30, memUsedPct: 40 },
    now: 2000000,
  })
  assert.equal(healthy.healthScore, 100)
  assert.equal(healthy.ownerEffortRequired, false)
  assert.equal(healthy.modelFabric.readyModels, 34)
  assert.ok(healthy.executiveReport.includes('ModelFabric: 34 free model(s) ready'))

  const degraded = await supreme.runCycle({
    ecosystem: ecoOk,
    modelFabricStatus: { ok: false, status: 401, readyModels: 0, authAlerts: 1, expiringTokens: 1 },
    hostVitals: { diskUsedPct: 30, memUsedPct: 40 },
    now: 2700000,
  })
  assert.equal(degraded.ownerEffortRequired, true)
  assert.ok(degraded.escalations.some(e => e.title.includes('ModelFabric')))
  assert.ok(degraded.healthScore < 100)
  db.close()
})

