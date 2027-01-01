// Full KMJ TECHNO Ecosystem Live Coordinator for Kristi AI v3.1 (Zero npm dependencies).
// Tracks all 8 KMJ ecosystem products with strictly allowlisted HTTPS probes and SQLite snapshot cache.

export const KMJ_ECOSYSTEM_CATALOG = Object.freeze([
  { id: 'kmj-main-platform', name: 'KMJ Main Platform', role: 'Customer Portal, Licensing & Billing', url: 'https://kmjtechno.com', host: 'KMJ-elite', tier: 'production' },
  { id: 'kmj-kristi', name: 'Kristi AI', role: 'Autonomous AI Chief of Staff & Mobile PWA', url: 'https://kristi.kmjtechno.com/api/version', host: 'KMJ-elite', tier: 'production' },
  { id: 'kmj-omnidesk', name: 'KMJ OmniDesk', role: 'Rust Remote Desktop & Low-Bandwidth Transfer', url: 'https://kmjtechno.com/omnidesk', host: 'P520 / Production', tier: 'production' },
  { id: 'kmj-codebridge', name: 'KMJ CodeBridge', role: 'Multi-Device AI Engineering Gateway', url: 'https://kmjtechno.com/api/v5/connect-status', host: 'KMJ-elite + P520', tier: 'production' },
  { id: 'kmj-mail-engine', name: 'KMJ Mail Engine', role: 'Enterprise Postfix & Attachment Security', url: null, host: 'KMJ-elite', tier: 'service' },
  { id: 'kmj-cloudos', name: 'KMJ CloudOS', role: 'Cloud Infrastructure Control Plane', url: null, host: 'KMJ-elite', tier: 'service' },
  { id: 'kmj-calibration-studio', name: 'KMJ Calibration Studio', role: 'Display Calibration Suite', url: null, host: 'P520 Workstation', tier: 'desktop' },
  { id: 'kmj-cinecore', name: 'KMJ CineCore', role: 'Media & Cinema Processing Engine', url: null, host: 'P520 Workstation', tier: 'desktop' },
])

export const ALLOWED_PROBE_URLS = Object.freeze([
  'https://kmjtechno.com',
  'https://kmjtechno.com/omnidesk',
  'https://kmjtechno.com/api/v5/connect-status',
  'https://kristi.kmjtechno.com/api/version',
])

async function defaultProbeUrl(url, timeoutMs = 4000) {
  if (!ALLOWED_PROBE_URLS.includes(url)) {
    return { ok: false, status: 0, latencyMs: 0, error: 'URL_NOT_ALLOWLISTED' }
  }
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  const t0 = Date.now()
  try {
    const res = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: ctrl.signal,
      headers: { 'user-agent': 'Kristi-AI-Ecosystem/3.1 (+https://kristi.kmjtechno.com)' },
    })
    return { ok: res.ok, status: res.status, latencyMs: Date.now() - t0 }
  } catch (err) {
    return { ok: false, status: 0, latencyMs: Date.now() - t0, error: err?.message || 'probe_failed' }
  } finally {
    clearTimeout(timer)
  }
}

export class EcosystemCoordinator {
  constructor(db, { probeUrl = defaultProbeUrl } = {}) {
    this.db = db
    this.probeUrl = probeUrl
    this.lastSnapshot = null
    db.exec(`
      CREATE TABLE IF NOT EXISTS ecosystem_snapshots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        summary_json TEXT NOT NULL,
        healthy_count INTEGER NOT NULL,
        total_count INTEGER NOT NULL,
        created_ms INTEGER NOT NULL
      );
    `)
  }

  async scan({ remote = null, services = null, fleetOverview = null, now = Date.now() } = {}) {
    const uniqueUrls = [...new Set(KMJ_ECOSYSTEM_CATALOG.map(p => p.url).filter(Boolean))]
    const probeResults = new Map()
    await Promise.all(uniqueUrls.map(async u => {
      probeResults.set(u, await this.probeUrl(u))
    }))

    const svcMap = new Map((services?.units || []).map(u => [u.unit, u]))
    const laneMap = new Map()
    for (const lane of (fleetOverview?.lanes || [])) {
      if (lane?.project && String(lane?.device || '').toLowerCase() !== 'google-vps') {
        const prev = laneMap.get(lane.project)
        if (!prev || lane.operational) laneMap.set(lane.project, lane)
      }
    }
    const items = KMJ_ECOSYSTEM_CATALOG.map(p => {
      if (p.url) {
        const pr = probeResults.get(p.url) || { ok: false, status: 0, latencyMs: 0 }
        return {
          ...p,
          status: pr.ok ? 'online' : 'degraded',
          httpStatus: pr.status,
          latencyMs: pr.latencyMs,
          detail: pr.ok ? `HTTP ${pr.status} (${pr.latencyMs}ms)` : (pr.error || `HTTP ${pr.status}`),
        }
      }
      if (p.id === 'kmj-mail-engine') {
        const me = svcMap.get('kmj-mail-engine-production-candidate.service') || svcMap.get('kmj-mail-engine.service') || svcMap.get('kmj-mail-engine')
        const pf = svcMap.get('postfix.service') || svcMap.get('postfix')
        const lane = laneMap.get(p.id)
        const primarySvc = me || pf
        const laneUp = Boolean(lane?.operational) || lane?.connectionStatus === 'READY'
        const up = me ? Boolean(me.active) : (pf ? Boolean(pf.active) : (lane ? laneUp : true))
        const cleanLaneStatus = lane && /json parse/i.test(String(lane.connectionStatus || ''))
          ? 'PROBE_RETRY'
          : lane?.connectionStatus
        const detail = me
          ? `mail-engine=${me.state}${pf ? ` · postfix=${pf.state}` : ''}${cleanLaneStatus ? ` · lane ${cleanLaneStatus}` : ''}`
          : pf
            ? `postfix=${pf.state}${cleanLaneStatus ? ` · lane ${cleanLaneStatus}` : ''}`
            : (cleanLaneStatus ? `CodeBridge lane ${cleanLaneStatus}` : 'Host service standby')
        return { ...p, status: up ? 'online' : 'degraded', httpStatus: null, latencyMs: null, detail }
      }
      const lane = laneMap.get(p.id)
      if (lane) {
        const up = Boolean(lane.operational) || lane.connectionStatus === 'READY'
        const queued = Number(lane.taskCounts?.queued || 0)
        return {
          ...p,
          status: up ? 'online' : 'degraded',
          httpStatus: null,
          latencyMs: null,
          detail: `${lane.connectionStatus} (${queued} queued, ${lane.availableSlots ?? 0} slots)`,
        }
      }
      return {
        ...p,
        status: 'tracked',
        httpStatus: null,
        latencyMs: null,
        detail: remote ? `Fleet ${remote.online}/${remote.devices} online` : `Registered on ${p.host}`,
      }
    })

    const healthyCount = items.filter(i => i.status === 'online' || i.status === 'tracked').length
    const snapshot = {
      items,
      healthyCount,
      totalCount: items.length,
      fleet: remote || null,
      ts: now,
    }
    this.lastSnapshot = snapshot
    this.db.prepare(
      'INSERT INTO ecosystem_snapshots(summary_json, healthy_count, total_count, created_ms) VALUES (?, ?, ?, ?)'
    ).run(JSON.stringify(snapshot), healthyCount, items.length, now)
    this.db.prepare(
      'DELETE FROM ecosystem_snapshots WHERE id NOT IN (SELECT id FROM ecosystem_snapshots ORDER BY id DESC LIMIT 24)'
    ).run()
    return snapshot
  }

  latest() {
    if (this.lastSnapshot) return this.lastSnapshot
    const row = this.db.prepare('SELECT summary_json FROM ecosystem_snapshots ORDER BY id DESC LIMIT 1').get()
    if (!row) {
      return {
        items: KMJ_ECOSYSTEM_CATALOG.map(p => ({ ...p, status: 'tracked', httpStatus: null, latencyMs: null, detail: `Registered on ${p.host}` })),
        healthyCount: KMJ_ECOSYSTEM_CATALOG.length,
        totalCount: KMJ_ECOSYSTEM_CATALOG.length,
        fleet: null,
        ts: 0,
      }
    }
    try { return JSON.parse(row.summary_json) } catch { return null }
  }

  formatBrief(snapshot = this.latest()) {
    if (!snapshot?.items?.length) return 'KMJ Ecosystem catalog standby.'
    const lines = [`KMJ TECHNO Ecosystem (${snapshot.healthyCount}/${snapshot.totalCount} healthy):`]
    for (const i of snapshot.items) {
      lines.push(`• ${i.name} [${i.status.toUpperCase()}] — ${i.detail}`)
    }
    return lines.join('\n')
  }
}
