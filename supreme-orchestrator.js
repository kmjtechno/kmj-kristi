// Kristi AI v8.0 Supreme Ecosystem Orchestrator (Human-on-the-Loop L3/L4, Zero npm dependencies).
// Runs bounded Tier-A/B autonomous observation, self-healing & CodeBridge fleet autopilot ticks,
// and surfaces exception-only Tier-C decision cards to the owner so manual effort stays minimal.
import { createHash } from 'node:crypto'

export const SUPREME_AUTONOMY_POLICY = Object.freeze({
  mode: 'HUMAN_ON_THE_LOOP_L3_L4',
  tiers: Object.freeze({
    A: { label: 'Auto-Observe', ownerAction: 'none', examples: ['ecosystem.scan', 'host.vitals', 'ssl.health', 'fleet.overview', 'ci.watch'] },
    B: { label: 'Bounded Auto-Heal', ownerAction: 'post-audit-only', examples: ['approval.prune_expired', 'queue.auto_retry_blocked', 'fleet.autonomous_tick', 'growth.daily_audit', 'dream.consolidate'] },
    C: { label: '1-Tap Owner Decision', ownerAction: '1-tap-hmac-approve', examples: ['pr.merge', 'service.restart', 'prod.activate', 'mail.send_kristi', 'worktree_lane_cleanup'] },
    D: { label: 'Hard-Locked Owner CLI', ownerAction: 'explicit-owner-cli', examples: ['billing.mutate', 'secrets.rotate', 'root.shell', 'data.delete'] },
  }),
  invariants: Object.freeze([
    'unrestrictedRoot=false',
    'projectCodeRunsAsRoot=false',
    'neverAutoApproveTierCD=true',
    'circuitBreakerOnAutoRetry=true',
  ]),
})

function hashKey(parts) {
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 16)
}

export class SupremeOrchestrator {
  constructor(db, {
    maxAutoRetriesPerHour = 3,
    escalationCooldownMs = 30 * 60000,
    ecosystemRefreshMs = 4 * 60000,
    retiredDevices = ['google-vps'],
  } = {}) {
    this.db = db
    this.maxAutoRetriesPerHour = Math.max(1, Math.min(10, Number(maxAutoRetriesPerHour) || 3))
    this.escalationCooldownMs = Math.max(60000, Number(escalationCooldownMs) || 30 * 60000)
    this.ecosystemRefreshMs = Math.max(30000, Number(ecosystemRefreshMs) || 4 * 60000)
    this.retiredDevices = new Set(Array.isArray(retiredDevices) ? retiredDevices.map(d => String(d).toLowerCase()) : ['google-vps'])
    this.lastCycle = null
    this.lastEscalationSent = new Map()

    this.db.exec(`
      CREATE TABLE IF NOT EXISTS supreme_cycles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        health_score INTEGER NOT NULL,
        auto_healed_count INTEGER NOT NULL,
        escalation_count INTEGER NOT NULL,
        summary_json TEXT NOT NULL,
        created_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supreme_actions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        tier TEXT NOT NULL CHECK(tier IN ('A','B','C','D')),
        action TEXT NOT NULL,
        target TEXT NOT NULL,
        outcome TEXT NOT NULL,
        detail TEXT NOT NULL,
        created_ms INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS supreme_demotions (
        action TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        demoted_ms INTEGER NOT NULL
      );
    `)
  }

  recordBlockedTierD(action, target, reason, now = Date.now()) {
    const act = String(action ?? '').trim() || 'unknown.tier_d'
    const tgt = String(target ?? 'ecosystem').trim()
    const msg = String(reason ?? 'Hard-locked Tier-D owner-CLI action blocked.').slice(0, 260)
    this._recordAction({ tier: 'D', action: act, target: tgt, outcome: 'blocked', detail: msg, now })
    return { tier: 'D', action: act, target: tgt, outcome: 'blocked', reason: msg, ts: now }
  }

  recordBlastRadiusIncident(action, reason, now = Date.now()) {
    const act = String(action ?? '').trim()
    if (!act) return null
    const msg = String(reason ?? 'Blast-radius secondary incident detected').slice(0, 240)
    this.db.prepare(
      'INSERT OR REPLACE INTO supreme_demotions(action, reason, demoted_ms) VALUES (?, ?, ?)'
    ).run(act, msg, now)
    this._recordAction({ tier: 'C', action: act, target: 'autonomy_policy', outcome: 'demoted', detail: `Demoted from Tier-B to Tier-C: ${msg}`, now })
    return { action: act, tier: 'C', reason: msg, demotedMs: now }
  }

  isActionDemoted(action) {
    const row = this.db.prepare('SELECT action, reason, demoted_ms FROM supreme_demotions WHERE action=?').get(String(action ?? '').trim())
    return Boolean(row)
  }

  clearActionDemotion(action) {
    return this.db.prepare('DELETE FROM supreme_demotions WHERE action=?').run(String(action ?? '').trim()).changes === 1
  }

  listDemotions() {
    return this.db.prepare('SELECT action, reason, demoted_ms FROM supreme_demotions ORDER BY demoted_ms DESC').all()
  }

  _countRecentAutoActions(action, windowMs, now) {
    const row = this.db.prepare(
      'SELECT COUNT(*) AS cnt FROM supreme_actions WHERE action=? AND created_ms >= ?'
    ).get(action, now - windowMs)
    return Number(row?.cnt || 0)
  }

  _recordAction({ tier, action, target, outcome, detail, now }) {
    this.db.prepare(
      'INSERT INTO supreme_actions(tier, action, target, outcome, detail, created_ms) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(tier, action, String(target).slice(0, 120), String(outcome).slice(0, 40), String(detail).slice(0, 300), now)
  }

  async runCycle({
    ecosystem = null,
    queue = null,
    gate = null,
    dream = null,
    remote = null,
    fleetOverview = null,
    modelFabricStatus = null,
    hostVitals = null,
    watchdog = null,
    ciHeal = null,
    autonomousWorker = null,
    now = Date.now(),
  } = {}) {
    const autoHealed = []
    const escalations = []

    // 1. Tier-A Perceive: Refresh ecosystem health if stale
    let ecoSnap = ecosystem ? ecosystem.latest() : null
    if (ecosystem && (!ecoSnap || !ecoSnap.ts || (now - ecoSnap.ts) >= this.ecosystemRefreshMs)) {
      ecoSnap = await ecosystem.scan({ remote, services: watchdog?.lastServices || null, now }).catch(() => ecoSnap)
    }

    // 2. Tier-B Bounded Self-Heal #1: Auto-prune expired pending approvals (never approves Tier C/D!)
    if (gate?.db && !this.isActionDemoted('approval.prune_expired')) {
      const pruned = gate.db.prepare(
        "UPDATE pending_approvals SET status='expired', decided_ms=? WHERE status='pending' AND expires_ms <= ?"
      ).run(now, now).changes
      if (pruned > 0) {
        const entry = { action: 'approval.prune_expired', target: 'approval_queue', count: pruned, detail: `Expired ${pruned} stale approval(s) auto-cleaned.` }
        autoHealed.push(entry)
        this._recordAction({ tier: 'B', action: entry.action, target: entry.target, outcome: 'healed', detail: entry.detail, now })
        gate.recordReceipt?.({ approvalId: `sup-${now}`, tier: 'B', action: entry.action, target: entry.target, status: 'auto_healed', now })
      }
    }

    // 3. Tier-B Bounded Self-Heal #2: Auto-resume blocked/failed Kristi missions with hourly circuit-breaker
    if (queue && typeof queue.list === 'function' && typeof queue.resume === 'function') {
      const recentRetries = this._countRecentAutoActions('queue.auto_retry_blocked', 3600000, now)
      const budget = Math.max(0, this.maxAutoRetriesPerHour - recentRetries)
      const stuck = queue.list().filter(j => j.state === 'blocked' || j.state === 'failed')
      if (stuck.length > 0 && this.isActionDemoted('queue.auto_retry_blocked')) {
        escalations.push({
          key: hashKey(['queue_demoted', stuck.length]),
          severity: 'high',
          tier: 'C',
          title: 'Mission Auto-Retry Demoted to Tier-C',
          detail: `${stuck.length} blocked mission(s) require owner review because queue.auto_retry_blocked was demoted after a blast-radius incident.`,
          recommendedAction: 'Review blocked mission logs and clear demotion after verification.',
        })
      } else if (stuck.length > 0 && budget > 0) {
        let resumed = 0
        for (const job of stuck.slice(0, budget)) {
          const ok = queue.resume(job.id)
          if (ok) {
            resumed++
            this._recordAction({
              tier: 'B',
              action: 'queue.auto_retry_blocked',
              target: String(job.id),
              outcome: 'healed',
              detail: `Auto-resumed blocked mission ${job.id} (${recentRetries + resumed}/${this.maxAutoRetriesPerHour} hourly budget).`,
              now,
            })
          }
        }
        if (resumed > 0) {
          autoHealed.push({
            action: 'queue.auto_retry_blocked',
            target: 'mission_queue',
            count: resumed,
            detail: `Auto-resumed ${resumed} blocked/failed mission(s) within hourly safety budget.`,
          })
        }
      } else if (stuck.length > 0 && budget === 0) {
        escalations.push({
          key: hashKey(['queue_circuit_open', stuck.length]),
          severity: 'high',
          tier: 'C',
          title: 'Mission Auto-Retry Circuit Breaker Open',
          detail: `${stuck.length} mission(s) still blocked after ${this.maxAutoRetriesPerHour} auto-retries/hr.`,
          recommendedAction: 'Review blocked mission logs in Kristi Control tab.',
        })
      }
    }

    // 3b. Tier-B Bounded 24x7 CodeBridge Fleet Autopilot Tick
    let autonomousTick = null
    if (autonomousWorker && typeof autonomousWorker.runOnce === 'function' && !this.isActionDemoted('fleet.autonomous_tick')) {
      autonomousTick = await autonomousWorker.runOnce({ fleetOverview, now }).catch(err => ({
        status: 'ERROR',
        error: err?.message || 'AUTONOMOUS_TICK_ERROR',
      }))
      if (autonomousTick?.status === 'COMPLETED' || autonomousTick?.status === 'CHECKPOINTED') {
        const detail = `CodeBridge autopilot ${autonomousTick.status.toLowerCase()} task ${autonomousTick.taskId} on ${autonomousTick.project}.`
        autoHealed.push({ action: 'fleet.autonomous_tick', target: autonomousTick.project, count: 1, detail })
        this._recordAction({ tier: 'B', action: 'fleet.autonomous_tick', target: autonomousTick.project, outcome: autonomousTick.status.toLowerCase(), detail, now })
      } else if (autonomousTick?.status === 'BLOCKED_TEST_TAMPERING' || autonomousTick?.status === 'BLOCKED_RULE_OF_TWO' || autonomousTick?.status === 'CIRCUIT_OPEN') {
        escalations.push({
          key: hashKey(['autonomous_guard', autonomousTick.status, autonomousTick.project || 'fleet']),
          severity: 'high',
          tier: 'C',
          title: `CodeBridge Worker Guard Triggered (${autonomousTick.status})`,
          detail: `Project ${autonomousTick.project || 'fleet'} paused by safety guard.`,
          recommendedAction: 'Inspect autonomous_audit_ledger before resuming.',
        })
      }
    }

    // 4. Tier-A Exception Detection (only surface genuine owner decisions)
    const ecoItems = ecoSnap?.items || []
    for (const item of ecoItems) {
      if (item.status === 'degraded') {
        escalations.push({
          key: hashKey(['eco_degraded', item.id]),
          severity: 'critical',
          tier: 'C',
          title: `${item.name} Degraded`,
          detail: item.detail || 'HTTPS probe failed',
          recommendedAction: 'Check service health or approve service.restart via 1-tap.',
        })
      }
    }

    const host = typeof hostVitals === 'function' ? hostVitals() : hostVitals
    if (host) {
      if (Number(host.diskUsedPct) >= 85) {
        escalations.push({
          key: hashKey(['host_disk', Math.floor(Number(host.diskUsedPct) / 5)]),
          severity: 'high',
          tier: 'C',
          title: `KMJ-elite Disk High (${host.diskUsedPct}%)`,
          detail: 'Disk usage crossed 85% threshold.',
          recommendedAction: 'Run retention prune / check backups.',
        })
      }
      if (Number(host.memUsedPct) >= 90) {
        escalations.push({
          key: hashKey(['host_mem']),
          severity: 'high',
          tier: 'C',
          title: `KMJ-elite RAM High (${host.memUsedPct}%)`,
          detail: 'Memory usage crossed 90% threshold.',
          recommendedAction: 'Inspect active services.',
        })
      }
    }

    if (ciHeal && typeof ciHeal.summary === 'function') {
      const ciRows = ciHeal.summary(15)
      for (const row of ciRows) {
        if (row.status === 'escalated' || row.status === 'flaky_quarantine') {
          escalations.push({
            key: hashKey(['ci_esc', row.repo, row.pr_number, row.status]),
            severity: 'high',
            tier: 'C',
            title: `CI Needs Review: ${row.repo} #${row.pr_number}`,
            detail: `Status: ${row.status} (${row.attempts} attempts)`,
            recommendedAction: 'Inspect PR failure or quarantine flaky test.',
          })
        }
      }
    }

    const pendingApprovals = gate && typeof gate.listPending === 'function' ? gate.listPending(now) : []
    if (pendingApprovals.length > 0) {
      escalations.push({
        key: hashKey(['pending_approvals', pendingApprovals.map(a => a.id)]),
        severity: 'normal',
        tier: 'C',
        title: `${pendingApprovals.length} Tier-C Approval(s) Waiting`,
        detail: pendingApprovals.slice(0, 3).map(a => `${a.action} -> ${a.target}`).join(' | '),
        recommendedAction: 'Approve or reject with 1-tap in Telegram / Kristi PWA.',
      })
    }

    if (fleetOverview && Number(fleetOverview.totalAuthorizedProjects) > 0) {
      let activeTotal = Number(fleetOverview.totalAuthorizedProjects)
      let activeReady = Number(fleetOverview.ready || 0)
      if (Array.isArray(fleetOverview.lanes) && fleetOverview.lanes.length > 0) {
        const activeLanes = fleetOverview.lanes.filter(l => !this.retiredDevices.has(String(l?.device || '').toLowerCase()))
        activeTotal = activeLanes.length
        activeReady = activeLanes.filter(l => Boolean(l?.operational) || l?.connectionStatus === 'READY').length
      }
      const offline = Math.max(0, activeTotal - activeReady)
      if (offline > 0) {
        escalations.push({
          key: hashKey(['fleet_offline', offline]),
          severity: 'normal',
          tier: 'C',
          title: `${offline} CodeBridge Project Lane(s) Offline`,
          detail: `${activeReady}/${activeTotal} active projects ready.`,
          recommendedAction: 'Verify offline workstation/VPS agent connectivity.',
        })
      }
    }

    const mfRaw = typeof modelFabricStatus === 'function'
      ? await Promise.resolve(modelFabricStatus()).catch(() => null)
      : modelFabricStatus
    const modelFabric = mfRaw && typeof mfRaw === 'object'
      ? {
          ok: Boolean(mfRaw.ok),
          status: Number(mfRaw.status || 0),
          readyModels: Math.max(0, Number(mfRaw.readyModels || 0)),
          authAlerts: Math.max(0, Number(mfRaw.authAlerts || 0)),
          expiringTokens: Math.max(0, Number(mfRaw.expiringTokens || 0)),
        }
      : null
    if (modelFabric) {
      if (!modelFabric.ok || modelFabric.readyModels === 0) {
        escalations.push({
          key: hashKey(['modelfabric_down', modelFabric.status, modelFabric.readyModels]),
          severity: 'high',
          tier: 'C',
          title: 'ModelFabric Free-Cloud Pool Needs Attention',
          detail: `HTTP ${modelFabric.status || 'err'}, ${modelFabric.readyModels} ready model(s), ${modelFabric.authAlerts} auth alert(s).`,
          recommendedAction: 'Run modelfabric:refresh or rotate API token in /operator/modelfabric.',
        })
      } else if (modelFabric.authAlerts > 0 || modelFabric.expiringTokens > 0) {
        escalations.push({
          key: hashKey(['modelfabric_warn', modelFabric.authAlerts, modelFabric.expiringTokens]),
          severity: 'normal',
          tier: 'C',
          title: 'ModelFabric Renewal Recommended',
          detail: `${modelFabric.authAlerts} provider auth alert(s), ${modelFabric.expiringTokens} token(s) expiring soon.`,
          recommendedAction: 'Check /operator/modelfabric to reconnect provider or rotate token.',
        })
      }
    }

    // Deduplicate newly-notifiable escalations with cooldown
    const newlyNotifiable = []
    for (const esc of escalations) {
      const prevTs = this.lastEscalationSent.get(esc.key) || 0
      if ((now - prevTs) >= this.escalationCooldownMs) {
        this.lastEscalationSent.set(esc.key, now)
        newlyNotifiable.push(esc)
      }
    }

    // Compute simple deterministic ecosystem health score (0-100)
    let healthScore = 100
    for (const esc of escalations) {
      if (esc.severity === 'critical') healthScore -= 30
      else if (esc.severity === 'high') healthScore -= 15
      else healthScore -= 5
    }
    healthScore = Math.max(0, Math.min(100, healthScore))

    const cycle = {
      ts: now,
      healthScore,
      ecosystem: ecoSnap ? { healthyCount: ecoSnap.healthyCount, totalCount: ecoSnap.totalCount } : null,
      remote: remote || null,
      modelFabric,
      autonomousTick,
      autoHealed,
      escalations,
      newlyNotifiable,
      pendingApprovalCount: pendingApprovals.length,
      ownerEffortRequired: escalations.length > 0,
    }
    cycle.executiveReport = this.formatExecutiveReport(cycle)

    this.lastCycle = cycle
    this.db.prepare(
      'INSERT INTO supreme_cycles(health_score, auto_healed_count, escalation_count, summary_json, created_ms) VALUES (?, ?, ?, ?, ?)'
    ).run(healthScore, autoHealed.length, escalations.length, JSON.stringify(cycle), now)
    this.db.prepare(
      'DELETE FROM supreme_cycles WHERE id NOT IN (SELECT id FROM supreme_cycles ORDER BY id DESC LIMIT 48)'
    ).run()

    if (autoHealed.length > 0 || newlyNotifiable.length > 0) {
      dream?.recordEvent?.('supreme_cycle', {
        healthScore,
        autoHealed: autoHealed.length,
        escalations: escalations.length,
      }, 'supreme')
    }

    return cycle
  }

  formatExecutiveReport(cycle = this.latestCycle()) {
    if (!cycle) return 'Kristi Supreme Orchestrator standby par hai.'
    const lines = [`Kristi Executive Report — Health ${cycle.healthScore}/100`]
    if (cycle.ecosystem) {
      lines.push(`• Ecosystem: ${cycle.ecosystem.healthyCount}/${cycle.ecosystem.totalCount} products healthy`)
    }
    if (cycle.remote) {
      lines.push(`• Fleet: ${cycle.remote.online}/${cycle.remote.devices} devices online`)
    }
    if (cycle.modelFabric) {
      lines.push(`• ModelFabric: ${cycle.modelFabric.readyModels} free model(s) ready${cycle.modelFabric.ok ? '' : ' (attention needed)'}`)
    }
    if (cycle.autonomousTick && cycle.autonomousTick.status !== 'IDLE_NO_QUEUED_LANES') {
      lines.push(`• CodeBridge 24x7 Worker: ${cycle.autonomousTick.status}${cycle.autonomousTick.project ? ` (${cycle.autonomousTick.project})` : ''}`)
    }
    if (cycle.autoHealed?.length) {
      lines.push(`• Auto-Healed (0 manual effort): ${cycle.autoHealed.map(a => a.detail).join(' | ')}`)
    }
    if (cycle.escalations?.length) {
      lines.push(`• Owner Decision Needed (${cycle.escalations.length}):`)
      for (const e of cycle.escalations.slice(0, 4)) {
        lines.push(`  - [${e.severity.toUpperCase()}] ${e.title}: ${e.detail}`)
      }
    } else {
      lines.push('• Owner Action: Koi manual kaam nahi — sab autopilot par green hai.')
    }
    return lines.join('\n')
  }

  latestCycle() {
    if (this.lastCycle) return this.lastCycle
    const row = this.db.prepare('SELECT summary_json FROM supreme_cycles ORDER BY id DESC LIMIT 1').get()
    if (!row) return null
    try { return JSON.parse(row.summary_json) } catch { return null }
  }

  recentActions(limit = 20) {
    return this.db.prepare(
      'SELECT id, tier, action, target, outcome, detail, created_ms FROM supreme_actions ORDER BY id DESC LIMIT ?'
    ).all(Math.max(1, Math.min(50, Number(limit) || 20)))
  }

  status() {
    const latest = this.latestCycle()
    return {
      policy: SUPREME_AUTONOMY_POLICY,
      latestCycle: latest,
      recentActions: this.recentActions(10),
    }
  }
}
