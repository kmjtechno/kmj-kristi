// Jarvis Core v2.1: Live Host/Disk/Site/SSL/Systemd Probes, Natural Hinglish Action Engine, Tier-A Auto-Executor, Scheduled IST Briefing Push, and Proactive Watchdog.
// Zero external dependencies; strictly read-only Tier-A probes & owner-scoped SQLite memory/queue operations.
import { execFile, execFileSync } from 'node:child_process'
import { promisify } from 'node:util'
import { statfsSync } from 'node:fs'

const execFileAsync = promisify(execFile)
import { cpus, freemem, hostname, loadavg, totalmem, uptime } from 'node:os'
import { connect as tlsConnect } from 'node:tls'
import { KMJ_REPO_FLEET } from './dev-orchestrator.js'
import { PROJECT_BLUEPRINTS, proposeNewProject } from './project-factory.js'
import { normalizeSpokenText } from './voice-engine.js'

export const ALLOWED_SYSTEMD_UNITS = Object.freeze([
  'nginx',
  'postgresql',
  'postfix.service',
  'kmj-mail-engine-production-candidate.service',
  'kmj-mail-engine.service',
  'php8.4-fpm.service',
  'kmj-kristi-jarvis.service',
  'kmj-codebridge-kmj-kristi.service',
  'kmj-main-platform-scheduler.timer',
])

export function readDetailedHostVitals(tgActive = false) {
  const total = totalmem() || 1
  const free = freemem()
  const memUsedPct = Math.round(((total - free) / total) * 100)
  const memUsedGb = Number(((total - free) / 1073741824).toFixed(1))
  const memTotalGb = Number((total / 1073741824).toFixed(1))
  let diskUsedPct = null
  let diskFreeGb = null
  try {
    const fs = statfsSync('/')
    const totalBytes = fs.blocks * fs.bsize
    const freeBytes = fs.bavail * fs.bsize
    if (totalBytes > 0) {
      diskUsedPct = Math.round(((totalBytes - freeBytes) / totalBytes) * 100)
      diskFreeGb = Number((freeBytes / 1073741824).toFixed(1))
    }
  } catch {
    // Non-Linux or restricted fs
  }
  return {
    hostname: hostname(),
    cpuCores: cpus().length || 1,
    uptimeMin: Math.floor(uptime() / 60),
    load1m: Number((loadavg()[0] || 0).toFixed(2)),
    memUsedPct,
    memUsedGb,
    memTotalGb,
    diskUsedPct,
    diskFreeGb,
    tgActive: Boolean(tgActive),
  }
}

export async function probePublicSite(url = 'https://kmjtechno.com', fetchImpl = fetch) {
  const start = Date.now()
  try {
    const res = await fetchImpl(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: AbortSignal.timeout(4500),
    })
    return {
      url,
      ok: res.status >= 200 && res.status < 400,
      status: res.status,
      latencyMs: Date.now() - start,
      checkedAt: Date.now(),
    }
  } catch (err) {
    return {
      url,
      ok: false,
      status: 0,
      latencyMs: Date.now() - start,
      error: err?.name === 'TimeoutError' ? 'TIMEOUT' : 'UNREACHABLE',
      checkedAt: Date.now(),
    }
  }
}

export async function probeSystemdServicesAsync(units = ALLOWED_SYSTEMD_UNITS) {
  const safeUnits = (Array.isArray(units) ? units : ALLOWED_SYSTEMD_UNITS)
    .filter(u => ALLOWED_SYSTEMD_UNITS.includes(u))
  if (!safeUnits.length) return { units: [], allActive: true, checkedAt: Date.now() }
  let lines = []
  try {
    const { stdout } = await execFileAsync('systemctl', ['is-active', ...safeUnits], { encoding: 'utf8', timeout: 2500 })
    lines = String(stdout || '').trim().split(/\r?\n/)
  } catch (err) {
    if (err?.code === 'ENOENT') {
      lines = safeUnits.map(() => 'unavailable')
    } else {
      lines = String(err?.stdout || '').trim().split(/\r?\n/)
    }
  }
  const results = safeUnits.map((unit, idx) => {
    const state = (lines[idx] || '').trim() || 'inactive'
    return { unit, active: state === 'active', state }
  })
  return {
    units: results,
    allActive: results.length > 0 && results.every(r => r.active),
    checkedAt: Date.now(),
  }
}

export function probeSystemdServices(units = ALLOWED_SYSTEMD_UNITS, execImpl = execFileSync) {
  const safeUnits = (Array.isArray(units) ? units : ALLOWED_SYSTEMD_UNITS)
    .filter(u => ALLOWED_SYSTEMD_UNITS.includes(u))
  const results = []
  for (const unit of safeUnits) {
    let state = 'unknown'
    try {
      state = String(execImpl('systemctl', ['is-active', unit], { encoding: 'utf8', timeout: 2000 })).trim() || 'unknown'
    } catch (err) {
      const out = String(err?.stdout ?? '').trim()
      state = out || (err?.code === 'ENOENT' ? 'unavailable' : 'inactive')
    }
    results.push({ unit, active: state === 'active', state })
  }
  return {
    units: results,
    allActive: results.length > 0 && results.every(r => r.active),
    checkedAt: Date.now(),
  }
}

export function probeSslCert(host = 'kmjtechno.com', port = 443, connectImpl = tlsConnect) {
  const cleanHost = String(host || '').trim().toLowerCase()
  if (!/^[a-z0-9.-]{1,120}$/.test(cleanHost)) {
    return Promise.resolve({ host: cleanHost, ok: false, daysLeft: null, error: 'INVALID_HOST', checkedAt: Date.now() })
  }
  return new Promise(resolve => {
    let settled = false
    const done = payload => {
      if (settled) return
      settled = true
      resolve({ host: cleanHost, checkedAt: Date.now(), ...payload })
    }
    try {
      const sock = connectImpl({ host: cleanHost, port, servername: cleanHost, rejectUnauthorized: false, timeout: 4000 }, () => {
        try {
          const cert = sock.getPeerCertificate()
          sock.end()
          if (!cert || !cert.valid_to) {
            done({ ok: false, daysLeft: null, error: 'NO_CERT' })
            return
          }
          const expMs = Date.parse(cert.valid_to)
          const daysLeft = Number.isFinite(expMs) ? Math.floor((expMs - Date.now()) / 86400000) : null
          const issuer = cert.issuer?.O || cert.issuer?.CN || 'unknown'
          done({ ok: daysLeft !== null && daysLeft > 0, daysLeft, validTo: cert.valid_to, issuer })
        } catch (err) {
          sock.destroy()
          done({ ok: false, daysLeft: null, error: err?.message || 'CERT_ERROR' })
        }
      })
      sock.setTimeout(4000, () => { sock.destroy(); done({ ok: false, daysLeft: null, error: 'TIMEOUT' }) })
      sock.on('error', err => { done({ ok: false, daysLeft: null, error: err?.code || 'TLS_ERROR' }) })
    } catch (err) {
      done({ ok: false, daysLeft: null, error: err?.message || 'TLS_INIT_ERROR' })
    }
  })
}

export function istDateAndHour(now = Date.now()) {
  const istMs = now + 5.5 * 3600000
  const d = new Date(istMs)
  const istDate = d.toISOString().slice(0, 10)
  const istHour = d.getUTCHours()
  return { istDate, istHour }
}

export class BriefingScheduler {
  constructor(db, { slots = [{ name: 'morning', hour: 9 }, { name: 'evening', hour: 21 }] } = {}) {
    this.db = db
    this.slots = slots
    db.exec(`CREATE TABLE IF NOT EXISTS briefing_schedule (
      slot_key TEXT PRIMARY KEY,
      slot_name TEXT NOT NULL,
      sent_at INTEGER NOT NULL
    )`)
  }

  dueSlot(now = Date.now()) {
    const { istDate, istHour } = istDateAndHour(now)
    const match = this.slots.find(s => s.hour === istHour)
    if (!match) return null
    const key = `${istDate}:${match.name}`
    const exists = this.db.prepare('SELECT 1 FROM briefing_schedule WHERE slot_key = ?').get(key)
    if (exists) return null
    return { key, slot: match.name, istDate, istHour }
  }

  markSent(slotKey, slotName, now = Date.now()) {
    this.db.prepare('INSERT OR REPLACE INTO briefing_schedule(slot_key, slot_name, sent_at) VALUES (?, ?, ?)').run(slotKey, slotName, now)
  }

  recent(limit = 10) {
    return this.db.prepare('SELECT slot_key, slot_name, sent_at FROM briefing_schedule ORDER BY sent_at DESC LIMIT ?').all(limit)
  }
}

export class VitalsTelemetry {
  constructor(db) {
    this.db = db
    db.exec(`CREATE TABLE IF NOT EXISTS jarvis_telemetry (
      ts_ms INTEGER PRIMARY KEY,
      load1m REAL NOT NULL,
      mem_pct INTEGER NOT NULL,
      disk_pct INTEGER,
      site_ms INTEGER,
      site_ok INTEGER NOT NULL DEFAULT 1
    )`)
  }

  record({ load1m = 0, memPct = 0, diskPct = null, siteMs = null, siteOk = true, now = Date.now() }) {
    this.db.prepare(
      'INSERT OR REPLACE INTO jarvis_telemetry(ts_ms, load1m, mem_pct, disk_pct, site_ms, site_ok) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(now, Number(load1m) || 0, Math.round(Number(memPct) || 0), diskPct === null || diskPct === undefined ? null : Math.round(Number(diskPct)), siteMs === null || siteMs === undefined ? null : Math.round(Number(siteMs)), siteOk ? 1 : 0)
    const cutoff = now - 24 * 3600000
    this.db.prepare('DELETE FROM jarvis_telemetry WHERE ts_ms < ?').run(cutoff)
  }

  recent(limit = 60) {
    const cap = Math.max(1, Math.min(240, Number(limit) || 60))
    return this.db.prepare(
      'SELECT ts_ms, load1m, mem_pct, disk_pct, site_ms, site_ok FROM jarvis_telemetry ORDER BY ts_ms DESC LIMIT ?'
    ).all(cap).reverse()
  }
}

export function istGreeting(now = Date.now()) {
  const { istHour } = istDateAndHour(now)
  if (istHour >= 5 && istHour < 12) return 'Good morning'
  if (istHour >= 12 && istHour < 17) return 'Good afternoon'
  if (istHour >= 17 && istHour < 22) return 'Good evening'
  return 'Namaste'
}

export function fmtUptimeShort(mins) {
  if (!Number.isFinite(mins)) return '-'
  const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`
}

export async function collectLiveBriefing({
  queue,
  gate = null,
  memory = null,
  remote = null,
  hostVitals = () => readDetailedHostVitals(false),
  siteProbe = null,
  services = null,
  ssl = null,
  alerts = [],
  now = Date.now(),
}) {
  const host = hostVitals() || readDetailedHostVitals(false)
  const jobs = queue ? queue.list() : []
  const doneJobs = jobs.filter(j => j.state === 'done').length
  const runningJobs = jobs.filter(j => j.state === 'running' || j.state === 'queued').length
  const blockedJobs = jobs.filter(j => j.state === 'blocked' || j.state === 'failed').length
  const pendingApprovals = gate ? gate.listPending(now).length : 0
  const site = siteProbe || { url: 'https://kmjtechno.com', ok: true, status: 200, latencyMs: 0, skipped: true }

  const activeAlerts = Array.isArray(alerts) ? alerts : []
  const health = (!site.ok && !site.skipped) || (host.diskUsedPct !== null && host.diskUsedPct >= 90) || host.memUsedPct >= 90
    ? 'alert'
    : (blockedJobs > 0 || pendingApprovals > 0 || activeAlerts.length > 0) ? 'attention' : 'nominal'

  const greet = istGreeting(now)
  const siteLine = site.skipped
    ? 'kmjtechno.com: standby'
    : (site.ok ? `kmjtechno.com: UP (${site.status}, ${site.latencyMs}ms)` : `kmjtechno.com: DOWN (${site.error || site.status})`)
  const diskLine = host.diskUsedPct !== null ? `Disk ${host.diskUsedPct}% (${host.diskFreeGb} GB free)` : 'Disk n/a'
  const fleetLine = remote ? `Fleet ${remote.online}/${remote.devices} online` : 'Local host active'
  const svcLine = services?.units?.length
    ? `• Services: ${services.units.map(u => `${u.unit.replace('.service', '')}=${u.state}`).join(' · ')}`
    : null
  const sslLine = ssl?.daysLeft !== null && ssl?.daysLeft !== undefined
    ? ` · SSL ${ssl.daysLeft}d left`
    : ''

  const summaryLines = [
    `${greet}! Main Kristi AI hoon — live briefing:`,
    `• Server (${host.hostname}): CPU load ${host.load1m}, RAM ${host.memUsedPct}% (${host.memUsedGb}/${host.memTotalGb} GB), ${diskLine}, Uptime ${fmtUptimeShort(host.uptimeMin)}`,
    `• Website: ${siteLine}${sslLine} · ${fleetLine}`,
    ...(svcLine ? [svcLine] : []),
    `• Work: ${doneJobs} done, ${runningJobs} active, ${blockedJobs} blocked · ${pendingApprovals} pending approvals`,
    activeAlerts.length ? `• Active Alerts (${activeAlerts.length}): ${activeAlerts.slice(0, 2).map(a => a.message).join(' | ')}` : '• Alerts: All systems nominal.',
  ]
  const summary = summaryLines.join('\n')

  const headline = health === 'nominal'
    ? `${greet} · All systems nominal · RAM ${host.memUsedPct}%${!site.skipped && site.ok ? ` · Site ${site.latencyMs}ms` : ''}${sslLine}`
    : `${greet} · ${pendingApprovals ? `${pendingApprovals} approval` : ''}${blockedJobs ? ` ${blockedJobs} blocked` : ''}${activeAlerts.length ? ` ${activeAlerts.length} alert` : ''}`.trim()

  return {
    health,
    headline,
    summary,
    host,
    site,
    services: services || null,
    ssl: ssl || null,
    counts: { doneJobs, runningJobs, blockedJobs, pendingApprovals, alerts: activeAlerts.length },
    alerts: activeAlerts,
    ts: now,
  }
}

export async function executeTierATool(toolName, args = {}, { queue, gate, memory, remote, hostVitals, probeSite = probePublicSite, probeServices = probeSystemdServices, probeSsl = probeSslCert, growth = null, alerts = [], modelFabricHealth = null, probeModelFabricHealth = null, platformUrl = process.env.KMJ_PLATFORM_URL || 'https://kmjtechno.com', platformToken = process.env.KRISTI_PLATFORM_TOKEN || '', fetchImpl = fetch }) {
  const name = String(toolName || '').toLowerCase()
  if (name === 'modelfabric.health') {
    let mf = typeof probeModelFabricHealth === 'function' ? await probeModelFabricHealth().catch(() => null) : null
    if (!mf && typeof modelFabricHealth === 'function') mf = modelFabricHealth()
    if (!mf) return 'ModelFabric v3 health telemetry abhi standby par hai (MODELFABRIC_API_KEY check karein).'
    if (!mf.ok) {
      return `Alert: ModelFabric v3 unreachable ya auth issue (HTTP ${mf.status || 0}${mf.authAlerts ? `, ${mf.authAlerts} auth alert` : ''}).`
    }
    const warnParts = []
    if (mf.authAlerts > 0) warnParts.push(`${mf.authAlerts} auth alert(s)`)
    if (mf.expiringTokens > 0) warnParts.push(`${mf.expiringTokens} expiring token(s)`)
    const warnText = warnParts.length ? ` · Warning: ${warnParts.join(', ')}` : ' · Sab tokens healthy hain'
    return `ModelFabric v3 healthy hai — ${mf.readyModels} ready models (HTTP ${mf.status || 200})${warnText}.`
  }
  if (name === 'platform.business') {
    if (!platformToken) {
      return 'Main Platform ADR-009 business bridge standby par hai (KRISTI_PLATFORM_TOKEN configure nahi hai).'
    }
    try {
      const base = String(platformUrl).replace(/\/+$/, '')
      const res = await fetchImpl(`${base}/api/v1/owner/kristi/bootstrap`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: `Bearer ${platformToken}` },
        signal: AbortSignal.timeout(12000),
      })
      if (!res.ok) return `Main Platform ADR-009 probe HTTP ${res.status}.`
      const data = await res.json().catch(() => ({}))
      const orders = data?.orders_today ?? data?.orders ?? 0
      const revenue = data?.revenue_today ?? data?.revenue ?? 0
      const licenses = data?.active_licenses ?? data?.licenses ?? 0
      const users = data?.total_users ?? data?.users ?? 0
      return `KMJ Main Platform Business — Orders: ${orders} | Revenue: ${revenue} | Active Licenses: ${licenses} | Users: ${users}`
    } catch (e) {
      return `Main Platform ADR-009 bridge unreachable: ${e?.message || 'network_error'}`
    }
  }
  if (name === 'growth.audit') {
    if (!growth) return 'Growth SEO/GEO engine abhi attached nahi hai.'
    const r = await growth.runAudit({ url: args.url || 'https://kmjtechno.com' })
    const topFixes = (r.fixes || []).slice(0, 3).map(f => `• [${f.area}/${f.priority}] ${f.title}: ${f.action}`).join('\n')
    return `SEO & GEO Audit (${r.url}): SEO ${r.seoScore}/100 · GEO ${r.geoScore}/100 · Overall ${r.overallScore}/100.\n${topFixes || 'Sabhi SEO & GEO checks green hain!'}`
  }
  if (name === 'host.vitals') {
    const h = hostVitals ? hostVitals() : readDetailedHostVitals(false)
    const disk = h.diskUsedPct !== null ? `, Disk ${h.diskUsedPct}% (${h.diskFreeGb} GB free)` : ''
    return `Live ${h.hostname}: CPU load ${h.load1m} (${h.cpuCores} cores), RAM ${h.memUsedPct}% (${h.memUsedGb}/${h.memTotalGb} GB)${disk}, Uptime ${fmtUptimeShort(h.uptimeMin)}.`
  }
  if (name === 'site.health') {
    const targetUrl = args.url === 'https://kristi.kmjtechno.com' ? args.url : 'https://kmjtechno.com'
    const s = await probeSite(targetUrl)
    return s.ok
      ? `${s.url} live aur healthy hai (HTTP ${s.status}, ${s.latencyMs}ms).`
      : `Alert: ${s.url} respond nahi kar rahi (${s.error || 'HTTP ' + s.status}, ${s.latencyMs}ms).`
  }
  if (name === 'ssl.health') {
    const [main, kristi] = await Promise.all([probeSsl('kmjtechno.com'), probeSsl('kristi.kmjtechno.com')])
    const fmt = c => c.ok ? `${c.host}: valid (${c.daysLeft}d left, ${c.issuer})` : `${c.host}: ERROR (${c.error || 'expired'})`
    return `SSL Certificates — ${fmt(main)} | ${fmt(kristi)}`
  }
  if (name === 'services.health') {
    const svcs = probeServices()
    return `KMJ-elite Services: ${svcs.units.map(u => `${u.unit.replace('.service', '')}=${u.state}`).join(' · ')}`
  }
  if (name === 'briefing.full') {
    const s = await probeSite('https://kmjtechno.com')
    const svcs = probeServices ? probeServices() : null
    const b = await collectLiveBriefing({ queue, gate, memory, remote, hostVitals, siteProbe: s, services: svcs, alerts })
    return b.summary
  }
  if (name === 'system.audit' || name === 'system.audit_fix') {
    const res = await runFullSystemAudit({
      queue,
      gate,
      memory,
      remote,
      hostVitals,
      probeSite,
      probeServices,
      probeSsl,
      growth,
      alerts,
      modelFabricHealth,
      probeModelFabricHealth,
    }, { autoFix: name === 'system.audit_fix' || Boolean(args?.autoFix) })
    return res.report
  }
  if (name === 'fleet.status') {
    const jobs = queue ? queue.list() : []
    const done = jobs.filter(j => j.state === 'done').length
    const active = jobs.filter(j => j.state === 'running' || j.state === 'queued').length
    return remote
      ? `Fleet ${remote.online}/${remote.devices} devices online. Local jobs: ${done} done, ${active} active.`
      : `KMJ-elite local mode online. Jobs: ${done} done, ${active} active.`
  }
  return null
}

// Parallel Full-System Audit, Bug Finder & Safe Tier-B Auto-Fixer (completes in ~1-3s, 0 LLM tokens).
export async function runFullSystemAudit(deps = {}, { autoFix = false } = {}) {
  const t0 = Date.now()
  const host = typeof deps.hostVitals === 'function' ? deps.hostVitals() : readDetailedHostVitals(false)
  const siteProbeFn = typeof deps.probeSite === 'function' ? deps.probeSite : probePublicSite
  const sslProbeFn = typeof deps.probeSsl === 'function' ? deps.probeSsl : probeSslCert
  const svcProbePromise = typeof deps.probeServices === 'function' && deps.probeServices !== probeSystemdServices
    ? Promise.resolve(deps.probeServices())
    : probeSystemdServicesAsync()

  const [mainSite, kristiSite, mainSsl, kristiSsl, svcs, mf, fleetOverview] = await Promise.all([
    siteProbeFn('https://kmjtechno.com').catch(() => ({ url: 'https://kmjtechno.com', ok: false, status: 0, error: 'PROBE_FAILED', latencyMs: 0 })),
    siteProbeFn('https://kristi.kmjtechno.com').catch(() => ({ url: 'https://kristi.kmjtechno.com', ok: false, status: 0, error: 'PROBE_FAILED', latencyMs: 0 })),
    sslProbeFn('kmjtechno.com').catch(() => ({ host: 'kmjtechno.com', ok: false, daysLeft: null, error: 'SSL_ERR' })),
    sslProbeFn('kristi.kmjtechno.com').catch(() => ({ host: 'kristi.kmjtechno.com', ok: false, daysLeft: null, error: 'SSL_ERR' })),
    svcProbePromise.catch(() => ({ units: [], allActive: true })),
    (typeof deps.probeModelFabricHealth === 'function'
      ? deps.probeModelFabricHealth().catch(() => null)
      : Promise.resolve(typeof deps.modelFabricHealth === 'function' ? deps.modelFabricHealth() : null)),
    typeof deps.fetchFleetOverview === 'function' ? deps.fetchFleetOverview().catch(() => null) : Promise.resolve(null),
  ])

  let ecoSnap = null
  if (deps.ecosystem && typeof deps.ecosystem.scan === 'function') {
    ecoSnap = await deps.ecosystem.scan({ remote: deps.remote || null, fleetOverview, services: svcs }).catch(() => null)
  }

  const bugs = []
  const fixesApplied = []

  // 1. Host Vitals bugs
  if (host.memUsedPct >= 88) bugs.push(`[P1] High RAM: ${host.memUsedPct}% (${host.memUsedGb}/${host.memTotalGb} GB)`)
  if (host.diskUsedPct !== null && host.diskUsedPct >= 85) bugs.push(`[${host.diskUsedPct >= 92 ? 'P0' : 'P1'}] High Disk: ${host.diskUsedPct}% (${host.diskFreeGb} GB free)`)
  if (host.load1m >= Math.max(4, (host.cpuCores || 2) * 1.8)) bugs.push(`[P1] High CPU Load: ${host.load1m}`)

  // 2. Public HTTPS & SSL bugs
  if (!mainSite.ok) bugs.push(`[P0] kmjtechno.com unreachable (${mainSite.error || 'HTTP ' + mainSite.status})`)
  if (!kristiSite.ok) bugs.push(`[P0] kristi.kmjtechno.com unreachable (${kristiSite.error || 'HTTP ' + kristiSite.status})`)
  for (const cert of [mainSsl, kristiSsl]) {
    if (!cert.ok || (cert.daysLeft !== null && cert.daysLeft < 14)) {
      bugs.push(`[P1] SSL ${cert.host}: ${cert.ok ? `${cert.daysLeft}d left` : (cert.error || 'invalid')}`)
    }
  }

  // 3. Systemd service bugs
  const downServices = (svcs?.units || []).filter(u => !u.active && u.state !== 'unavailable')
  for (const u of downServices) {
    bugs.push(`[P0] Service down: ${u.unit} (${u.state})`)
  }

  // 4. ModelFabric AI Pool bugs
  if (mf && !mf.ok) {
    bugs.push(`[P1] ModelFabric v3 unhealthy (HTTP ${mf.status || 0})`)
  } else if (mf && (mf.authAlerts > 0 || mf.expiringTokens > 0)) {
    bugs.push(`[P1] ModelFabric v3: ${mf.authAlerts} auth alert(s), ${mf.expiringTokens} expiring token(s)`)
  }

  // 5. Blocked/Failed Local Missions & CI Self-Heal bugs
  const jobs = deps.queue ? deps.queue.list() : []
  const blockedJobs = jobs.filter(j => j.state === 'blocked' || j.state === 'failed')
  if (blockedJobs.length > 0) {
    bugs.push(`[P2] ${blockedJobs.length} blocked/failed Kristi mission(s)`)
  }
  const ciRows = deps.ciHeal && typeof deps.ciHeal.summary === 'function' ? deps.ciHeal.summary(10) : []
  const brokenCi = ciRows.filter(r => r.status === 'escalated' || r.status === 'flaky_quarantine')
  for (const r of brokenCi) {
    bugs.push(`[P1] CI ${r.repo} PR #${r.pr_number}: ${r.status} (${r.attempts} tries)`)
  }

  // 6. 24x7 Autonomous Worker & Audit Ledger bugs
  const ledgerCheck = deps.autonomousWorker?.ledger?.verifyIntegrity ? deps.autonomousWorker.ledger.verifyIntegrity() : null
  if (ledgerCheck && !ledgerCheck.valid) {
    bugs.push(`[P0] Audit ledger integrity mismatch at #${ledgerCheck.brokenAtId}`)
  }
  const breakerState = deps.autonomousWorker?.breaker?.state || null
  if (breakerState === 'OPEN') {
    bugs.push(`[P1] 24x7 Autonomous circuit breaker OPEN (${deps.autonomousWorker.breaker.openReason || 'cooldown'})`)
  }

  // 7. Pending Tier-C Approvals
  const pendingApprovals = deps.gate ? deps.gate.listPending().length : 0

  // Safe Tier-B Auto-Fixes when requested!
  if (autoFix) {
    // Auto-fix 1: Resume blocked/failed local missions
    if (blockedJobs.length > 0 && deps.queue && typeof deps.queue.resume === 'function') {
      let resumed = 0
      for (const j of blockedJobs.slice(0, 5)) {
        try { if (deps.queue.resume(j.id) > 0) resumed++ } catch {}
      }
      if (resumed > 0) fixesApplied.push(`Auto-resumed ${resumed} blocked/failed mission(s)`)
    }
    // Auto-fix 2: Run Supreme Orchestrator Tier-B self-heal cycle
    if (deps.supreme && typeof deps.supreme.runCycle === 'function') {
      const cyc = await deps.supreme.runCycle({
        ecosystem: deps.ecosystem,
        queue: deps.queue,
        gate: deps.gate,
        dream: deps.dream,
        remote: deps.remote || null,
        fleetOverview,
        modelFabricStatus: () => mf,
        hostVitals: () => host,
        ciHeal: deps.ciHeal,
        autonomousWorker: deps.autonomousWorker,
      }).catch(() => null)
      if (cyc?.autoHealed?.length) {
        fixesApplied.push(`Supreme self-healed ${cyc.autoHealed.length} issue(s)`)
      }
    }
    // Auto-fix 3: Trigger 24x7 CodeBridge Autonomous Worker bug-fix cycle
    if (deps.autonomousWorker && typeof deps.autonomousWorker.runOnce === 'function') {
      const tick = await deps.autonomousWorker.runOnce({ fleetOverview }).catch(err => ({ status: 'ERROR', error: err?.message }))
      if (tick?.status && tick.status !== 'IDLE_NO_QUEUED_LANES') {
        fixesApplied.push(`24x7 CodeBridge worker ran (${tick.status}${tick.project ? ` on ${tick.project}` : ''})`)
      } else {
        fixesApplied.push('24x7 CodeBridge worker checked all 8 repos (0 queued bug tasks)')
      }
    }
    // Auto-fix 4: For any P0 down service, queue safe Tier-C 1-tap restart approval in Gate tab
    if (downServices.length > 0 && deps.gate && typeof deps.gate.propose === 'function') {
      for (const u of downServices.slice(0, 3)) {
        try {
          deps.gate.propose({
            tier: 'C',
            action: 'service.restart',
            target: u.unit,
            payload: { unit: u.unit },
            diffSummary: `Full audit detected ${u.unit} is ${u.state}; 1-tap approve to restart.`,
            origin: 'owner',
          })
          fixesApplied.push(`Queued 1-tap Tier-C restart approval for ${u.unit} in Gate tab`)
        } catch {}
      }
    }
  }

  const elapsedMs = Date.now() - t0
  const ecoLine = ecoSnap
    ? `• Ecosystem: ${ecoSnap.healthyCount}/${ecoSnap.totalCount} products healthy`
    : `• Fleet: ${deps.remote ? `${deps.remote.online}/${deps.remote.devices} online` : 'KMJ-elite active'}`
  const mfLine = mf
    ? `• ModelFabric v3: ${mf.ok ? `OK (${mf.readyModels} models)` : `ISSUE (HTTP ${mf.status || 0})`}`
    : '• ModelFabric v3: standby'
  const lines = [
    `Full KMJ System Audit complete (${elapsedMs}ms):`,
    `• Server (${host.hostname}): CPU ${host.load1m} · RAM ${host.memUsedPct}% · Disk ${host.diskUsedPct ?? 'n/a'}% · Uptime ${fmtUptimeShort(host.uptimeMin)}`,
    `• Sites & SSL: kmjtechno.com ${mainSite.ok ? `UP (${mainSite.latencyMs}ms)` : 'DOWN'} (SSL ${mainSsl.daysLeft ?? '?'}d) · kristi ${kristiSite.ok ? `UP (${kristiSite.latencyMs}ms)` : 'DOWN'} (SSL ${kristiSsl.daysLeft ?? '?'}d)`,
    `• Services: ${downServices.length === 0 ? `All ${(svcs?.units || []).length} active` : `${downServices.length} down`}`,
    ecoLine,
    mfLine,
    `• Bugs Found (${bugs.length}): ${bugs.length ? '\n  ' + bugs.join('\n  ') : 'Zero bugs detected — sab healthy hai!'}`,
    ...(autoFix ? [`• Auto-Fixes Applied (${fixesApplied.length}): ${fixesApplied.length ? '\n  ' + fixesApplied.join('\n  ') : 'Koi immediate fix required nahi tha.'}`] : []),
    ...(pendingApprovals > 0 ? [`• Pending Gate Approvals: ${pendingApprovals} (Gate tab me 1-tap approve karein)`] : []),
  ]
  return { bugs, fixesApplied, elapsedMs, report: lines.join('\n') }
}

// Natural Hinglish/English Jarvis Instant Commands (0 LLM tokens, live execution!)
export async function tryJarvisInstantAction(rawText, deps) {
  const raw = normalizeSpokenText(rawText)
  if (!raw) return null
  const low = raw.toLowerCase()

  // 0. Full System Audit, Bug Finder & Auto-Fixer (0 LLM tokens, parallel <2-3s!)
  if (
    (/\b(?:full\s+)?(?:system|ecosystem|server|kristi|sab|all|poore|pure)\b/i.test(low) && /\b(?:audit|bugs?|scan|diagnos|health\s*check|check\s+karo)\b/i.test(low))
    || /\b(?:bugs?\s+(?:find|dhund|dhoond|nikal|check|fix|solve|repair)|audit\s+(?:karo|chalao|run)|full\s+audit|system\s+audit)\b/i.test(low)
  ) {
    const autoFix = /\b(?:fix|repair|heal|theek|thik|solve|correct|patch|sudo|sahi\s+karo)\b/i.test(low)
    const res = await runFullSystemAudit(deps, { autoFix })
    return { route: autoFix ? 'jarvis_system_audit_fix' : 'jarvis_system_audit', reply: res.report }
  }

  // 0b. Instant 24x7 Autonomous CodeBridge Worker Cycle: "autonomous tick chalao", "24x7 worker chalao"
  if (/\b(?:autonomous|24x7|codebridge)\s+(?:tick|worker|cycle|loop)\s*(?:chalao|run|start|karo)?\b/i.test(low) && deps.autonomousWorker) {
    const fleetOverview = typeof deps.fetchFleetOverview === 'function' ? await deps.fetchFleetOverview().catch(() => null) : null
    const tick = await deps.autonomousWorker.runOnce({ fleetOverview }).catch(err => ({ status: 'ERROR', error: err?.message }))
    return {
      route: 'jarvis_autonomous_tick',
      reply: `24x7 CodeBridge Autonomous Cycle complete: ${tick.status}${tick.project ? ` on ${tick.project}` : ''}${tick.error ? ` (${tick.error})` : ''}.`,
    }
  }

  // 1. Natural memory + bi-temporal fact capture: "yaad rakho ...", "remember ...", "note karo ..."
  const memMatch = raw.match(/^(?:yaad\s+rakho|yaad\s+rakhna|remember(?:\s+that)?|note\s+karo|save\s+note)\s*[:,-]?\s+(.+)$/i)
  if (memMatch && deps.memory) {
    const body = memMatch[1].trim()
    const title = body.split(/[.!?\n]/)[0].slice(0, 60) || 'Owner Note'
    const id = deps.memory.save({ kind: 'semantic', title, body, origin: 'owner', importance: 0.85 })
    try { deps.dream?.assertFact({ src: 'owner', rel: title.toLowerCase().slice(0, 48), dst: body.slice(0, 220), factText: body.slice(0, 300) }) } catch {}
    return { route: 'jarvis_remember', reply: `Yaad rakh liya (Memory #${id}): "${body.slice(0, 140)}"` }
  }

  // 1b. Natural Recurring Routine Creation (checked before single-shot site/server probes): "har 30 min par site check karo"
  const rtnMatch = raw.match(/^(?:har|every)\s+(\d{1,4})\s*(?:min(?:ute)?s?|m)\s*(?:par|pe|mein)?\s+(.+)$/i)
  if (rtnMatch && deps.routines) {
    const mins = Number(rtnMatch[1])
    const desc = rtnMatch[2].trim()
    const dLow = desc.toLowerCase()
    const action = /\b(?:ssl|cert)\b/.test(dLow) ? 'ssl.health'
      : /\b(?:seo|geo|growth|marketing)\b/.test(dLow) ? 'growth.audit'
      : /\b(?:service|systemd|nginx|postgres)\b/.test(dLow) ? 'services.health'
      : /\b(?:site|website|kmjtechno)\b/.test(dLow) ? 'site.health'
      : /\b(?:server|cpu|ram|disk|vitals)\b/.test(dLow) ? 'host.vitals'
      : /\b(?:dream|memory|consolidate)\b/.test(dLow) ? 'dream.consolidate'
      : 'briefing.full'
    const r = deps.routines.add({ name: desc.slice(0, 60), action, intervalMin: mins, notifyPush: /\b(?:push|alert|notify|batao)\b/.test(dLow) })
    return { route: 'jarvis_routine_add', reply: `Routine set kar diya: ${r.action} har ${r.intervalMin} min par (ID: ${r.id}).` }
  }

  // 1c. SEO & GEO Audit (0 LLM tokens): "seo check", "geo audit", "seo score", "growth audit"
  if (/^(?:seo|geo|growth)\s*(?:check|audit|score|report|status|batao)?$/i.test(low) || /\b(?:seo|geo)\s+(?:audit|check|score|batao)\b/i.test(low)) {
    const reply = await executeTierATool('growth.audit', {}, deps)
    return { route: 'kristi_growth_audit', reply }
  }

  // 1d. Marketing Campaign Draft: "marketing draft <topic>", "campaign banao <topic>"
  const cmpMatch = raw.match(/^(?:marketing(?:\s+draft|\s+campaign)?|campaign\s+(?:banao|draft|likho))\s*[:,-]?\s+(.+)$/i)
  if (cmpMatch && deps.growth) {
    const c = await deps.growth.draftCampaign({ topic: cmpMatch[1].trim(), channel: 'email', answerFn: deps.answerFn || null })
    return { route: 'kristi_campaign_draft', reply: `Marketing campaign draft ready (${c.id}) — "${c.title}":\n\n${c.copyText.slice(0, 420)}\n\nGrowth tab mein jaakar 1-tap email queue kar sakte hain.` }
  }

  // 1e. Email Queue from kristi@kmjtechno.com (Tier-C 1-tap approval): "email bhejo to@x.com | Subject | Body"
  const mailMatch = raw.match(/^(?:email|mail)\s+(?:bhejo|send|draft|queue)\s+([^\s|]+@[^\s|]+)\s*\|\s*([^|]+)\|\s*([\s\S]+)$/i)
  if (mailMatch && deps.mailBridge) {
    const out = deps.mailBridge.queueEmail({ to: mailMatch[1].trim(), subject: mailMatch[2].trim(), body: mailMatch[3].trim(), gate: deps.gate })
    return {
      route: 'kristi_mail_queue',
      reply: `Email draft ready (${out.mail.id}) from ${out.mail.from} to ${out.mail.to}. Approve tab mein 1-tap approve karte hi send ho jayega.`,
    }
  }

  // 1f. Email Outbox status: "outbox", "email status"
  if (/^(?:outbox|email\s+status|mail\s+status|sent\s+emails?)$/i.test(low) && deps.mailBridge) {
    const list = deps.mailBridge.list(6)
    if (!list.length) return { route: 'kristi_mail_outbox', reply: `Outbox (${deps.mailBridge.fromEmail}) abhi khaali hai. Growth tab se email queue karein.` }
    const lines = list.map(m => `• [${m.status}] ${m.to} — ${m.subject.slice(0, 48)}`)
    return { route: 'kristi_mail_outbox', reply: `Kristi Outbox (${deps.mailBridge.fromEmail}):\n${lines.join('\n')}` }
  }

  // 1g. Full KMJ Ecosystem live status: "ecosystem status", "sab projects", "kmj ecosystem"
  if (/^(?:(?:kmj\s+)?ecosystem(?:\s+status|\s+check|\s+batao)?|sab\s+projects?(?:\s+ka\s+status)?|all\s+projects?)$/i.test(low) && deps.ecosystem) {
    const fleetOverview = typeof deps.fetchFleetOverview === 'function' ? await deps.fetchFleetOverview().catch(() => null) : null
    const snap = await deps.ecosystem.scan({ remote: deps.remote || null, fleetOverview, services: deps.services || null })
    return { route: 'kristi_ecosystem', reply: deps.ecosystem.formatBrief(snap) }
  }

  // 1g2. Live ModelFabric v3 Health & Token Alerts (0 LLM tokens): "modelfabric status", "ai models batao", "token alerts"
  if (/^(?:model\s*fabric(?:\s+v3)?(?:\s+status|\s+health|\s+check|\s+batao)?|ai\s+(?:models?|health|status)(?:\s+batao|\s+check)?|models?\s+kitne\s+hain|token\s+(?:alerts?|expiry|status)(?:\s+check|\s+batao)?)$/i.test(low)) {
    const reply = await executeTierATool('modelfabric.health', {}, deps)
    return { route: 'kristi_modelfabric_health', reply }
  }

  // 1h. 24x7 Dev Fleet & CI Self-Heal status (0 LLM tokens)
  if (/^(?:dev\s+fleet|dev\s+repos?|ci\s+status|ci\s+repairs?|24x7\s+dev)$/i.test(low)) {
    const repos = KMJ_REPO_FLEET.map(r => `• ${r.id} (${r.host} · ${r.stack})`)
    const reps = deps.ciHeal ? deps.ciHeal.summary(5) : []
    const ciLines = reps.length
      ? `\n\nCI Self-Heal:\n${reps.map(r => `• ${r.repo} #${r.pr_number}: ${r.status} (${r.attempts} tries)`).join('\n')}`
      : '\n\nCI Self-Heal: 0 active repairs.'
    return { route: 'kristi_dev_fleet', reply: `KMJ 24x7 Dev Fleet (${KMJ_REPO_FLEET.length} repos):\n${repos.join('\n')}${ciLines}` }
  }

  // 1i. Greenfield Project Factory Blueprints (0 LLM tokens)
  if (/^(?:factory\s+blueprints?|project\s+blueprints?|naya\s+project\s+blueprints?)$/i.test(low)) {
    const lines = PROJECT_BLUEPRINTS.map(b => `• ${b}`)
    return {
      route: 'kristi_factory_blueprints',
      reply: `KMJ Project Factory Blueprints (Zero-Dep + Day-1 CI + Gitleaks):\n${lines.join('\n')}\n\nBanao command: "naya project banao kmj-<naam> <blueprint>"`,
    }
  }

  // 1j. Hinglish Greenfield Project Factory Proposal (Tier-C 1-Tap Approval, 0 LLM tokens)
  const facMatch = raw.match(/^(?:naya\s+project\s+banao|create\s+project|scaffold\s+project)\s+(kmj-[a-z0-9][a-z0-9-]{1,48})(?:\s+([a-z0-9-]+))?(?:\s+(.+))?$/i)
  if (facMatch && deps.gate) {
    const name = facMatch[1].toLowerCase()
    const maybeBp = facMatch[2] && PROJECT_BLUEPRINTS.includes(facMatch[2]) ? facMatch[2] : 'node24-zero-dep-service'
    const desc = (facMatch[2] && !PROJECT_BLUEPRINTS.includes(facMatch[2]) ? `${facMatch[2]} ${facMatch[3] || ''}` : (facMatch[3] || '')).trim() || `KMJ TECHNO ${name} project`
    const { plan, proposal } = proposeNewProject(deps.gate, { name, blueprint: maybeBp, description: desc, origin: 'owner' })
    return {
      route: 'kristi_factory_propose',
      reply: `Tier-C Proposal ready (${proposal.id}) for ${plan.repository} (${plan.blueprint}, ${plan.fileList.length} files, sha256 ${plan.manifestHash.slice(0, 12)}). Approve tab mein 1-tap approve karte hi scaffold disk par materialize ho jayega.`,
    }
  }

  // 2. Full Kristi Briefing
  if (/^(?:brief(?:ing)?|brief\s+me|daily\s+report|morning\s+brief|subah\s+ki\s+report|sab\s+kaisa\s+hai|full\s+status|kristi\s+status|system\s+report)\b/i.test(low)) {
    const reply = await executeTierATool('briefing.full', {}, deps)
    return { route: 'jarvis_briefing', reply }
  }

  // 3. Live Host Vitals
  if (/^(?:server(?:\s+health|\s+status|\s+kaisa\s+hai)?|vitals|host\s+vitals|cpu|ram|disk|memory\s+usage|storage)\b/i.test(low) || /\b(?:cpu|ram|disk\s+space|storage)\s+(?:batao|check|kitna|status)\b/i.test(low)) {
    const reply = await executeTierATool('host.vitals', {}, deps)
    return { route: 'jarvis_vitals', reply }
  }

  // 4. SSL Certificate Expiry Check
  if (/^(?:ssl|cert|certificate)\b/i.test(low) || /\b(?:ssl|certificate)\s+(?:check|status|expiry|valid|batao)\b/i.test(low)) {
    const reply = await executeTierATool('ssl.health', {}, deps)
    return { route: 'jarvis_ssl_health', reply }
  }

  // 5. Systemd Services Health Check
  if (/^(?:services?|systemd|nginx|postgres(?:ql)?)\s*(?:check|status|health|batao)?$/i.test(low)) {
    const reply = await executeTierATool('services.health', {}, deps)
    return { route: 'jarvis_services_health', reply }
  }

  // 6. Live Website Check
  if (/\b(?:kmjtechno\.com|website|site)\b/i.test(low) && /\b(?:check|status|up|down|live|chal|health|ping|open|batao)\b/i.test(low)) {
    const target = /kristi\.kmjtechno\.com/i.test(low) ? 'https://kristi.kmjtechno.com' : 'https://kmjtechno.com'
    const reply = await executeTierATool('site.health', { url: target }, deps)
    return { route: 'jarvis_site_health', reply }
  }

  // 7. Natural Memory Recall: "kya yaad hai ...", "recall ...", "search memory ..."
  const recMatch = raw.match(/^(?:kya\s+yaad\s+hai|yaad\s+kya\s+hai|recall|search\s+memory|memory\s+search)\s*[:,-]?\s*(.*)$/i)
  if (recMatch && (deps.memory || deps.dream)) {
    const q = recMatch[1].trim()
    const hits = deps.memory && q ? deps.memory.recall(q, { limit: 5, trustedOnly: true }) : []
    const facts = deps.dream ? deps.dream.activeFacts(null, 5) : []
    if (!hits.length && !facts.length) {
      return { route: 'jarvis_recall', reply: q ? `"${q}" ke baare mein abhi koi memory saved nahi hai.` : 'Abhi koi memory ya active fact saved nahi hai.' }
    }
    const lines = []
    if (hits.length) {
      lines.push('Saved Memories:')
      for (const h of hits) lines.push(`• ${h.title}: ${String(h.body).slice(0, 120)}`)
    }
    if (facts.length) {
      lines.push('Active Bi-Temporal Facts:')
      for (const f of facts) lines.push(`• ${f.src} → ${f.rel}: ${String(f.dst).slice(0, 120)}`)
    }
    return { route: 'jarvis_recall', reply: lines.join('\n') }
  }

  // 8. Pending Approvals Check: "approvals dikhao", "pending approvals"
  if (/^(?:pending\s+approvals?|approvals?\s+(?:dikhao|batao|list|check)|kya\s+approve\s+karna\s+hai)\b/i.test(low) && deps.gate) {
    const pending = deps.gate.listPending()
    if (!pending.length) return { route: 'jarvis_approvals', reply: 'Koi pending approval nahi hai. Sab clear hai!' }
    const lines = pending.slice(0, 5).map(p => `• Tier ${p.tier}: ${p.action} on ${p.target}`)
    return { route: 'jarvis_approvals', reply: `${pending.length} pending approval(s) Approve tab mein ready hain:\n${lines.join('\n')}` }
  }

  // 9. On-Demand Dream Consolidation: "dream chalao", "run dream", "memory optimize karo"
  if (/^(?:dream\s+chalao|run\s+dream|memory\s+optimize(?:\s+karo)?|consolidate\s+memory)\b/i.test(low) && deps.dream) {
    const res = await deps.dream.runDream({ memory: deps.memory, answerFn: deps.answerFn || null })
    return { route: 'jarvis_dream', reply: `Dream consolidation complete! ${res.eventsProcessed} recent events process kiye gaye.` }
  }

  // 11. List Recurring Routines: "routines dikhao", "routines"
  if (/^(?:routines?\s*(?:dikhao|batao|list|status)?|scheduled\s+routines?)$/i.test(low) && deps.routines) {
    const list = deps.routines.list(10)
    if (!list.length) return { route: 'jarvis_routines_list', reply: 'Abhi koi custom routine set nahi hai. Bol kar banao: "har 30 min par site check karo".' }
    const lines = list.map(r => `• ${r.name} (${r.action}, har ${r.interval_min}m, runs: ${r.run_count}, ${r.enabled ? 'ON' : 'OFF'})`)
    return { route: 'jarvis_routines_list', reply: `Active Routines (${list.length}):\n${lines.join('\n')}` }
  }

  // 12. Natural Mission Queue: "mission lagao ...", "queue mission ..."
  const misMatch = raw.match(/^(?:mission\s+lagao|queue\s+mission|task\s+lagao)\s*[:,-]?\s+(.+)$/i)
  if (misMatch && deps.queue) {
    const id = deps.queue.add(misMatch[1].trim())
    return { route: 'jarvis_mission_add', reply: `Mission queue kar diya (ID: ${id.slice(0, 12)}). Background worker ise turant run karega.` }
  }

  return null
}

export class ProactiveWatchdog {
  constructor({ queue, gate = null, heartbeat = null, hostVitals = () => readDetailedHostVitals(false), probeSite = probePublicSite, probeServices = null, probeSsl = null } = {}) {
    this.queue = queue
    this.gate = gate
    this.heartbeat = heartbeat
    this.hostVitals = hostVitals
    this.probeSite = probeSite
    this.probeServices = probeServices
    this.probeSsl = probeSsl
    this.lastSite = null
    this.lastServices = null
    this.lastSsl = null
    this.lastSslCheckMs = 0
    this.activeAlerts = []
    this.activeAlertMap = new Map()
  }

  async tick(now = Date.now()) {
    const alerts = []
    const host = this.hostVitals()
    if (host.memUsedPct >= 88) {
      alerts.push({ id: 'high_ram', severity: 'P1', message: `KMJ-elite RAM ${host.memUsedPct}% (${host.memUsedGb}/${host.memTotalGb} GB)` })
    }
    if (host.diskUsedPct !== null && host.diskUsedPct >= 85) {
      alerts.push({ id: 'high_disk', severity: host.diskUsedPct >= 92 ? 'P0' : 'P1', message: `KMJ-elite Disk ${host.diskUsedPct}% (${host.diskFreeGb} GB free)` })
    }
    if (host.load1m >= Math.max(4, (host.cpuCores || 2) * 1.8)) {
      alerts.push({ id: 'high_load', severity: 'P1', message: `KMJ-elite CPU load high: ${host.load1m}` })
    }

    const site = await this.probeSite('https://kmjtechno.com')
    this.lastSite = site
    if (!site.ok) {
      alerts.push({ id: 'site_down', severity: 'P0', message: `kmjtechno.com unreachable (${site.error || 'HTTP ' + site.status})` })
    }

    if (typeof this.probeServices === 'function') {
      const svcs = this.probeServices === probeSystemdServices
        ? await probeSystemdServicesAsync()
        : await Promise.resolve(this.probeServices())
      this.lastServices = svcs
      for (const u of svcs.units || []) {
        if (!u.active && u.state !== 'unavailable') {
          alerts.push({ id: `svc_${u.unit}`, severity: 'P0', message: `Service ${u.unit} is ${u.state}` })
        }
      }
    }

    if (typeof this.probeSsl === 'function' && (now - this.lastSslCheckMs) >= 6 * 3600000) {
      this.lastSslCheckMs = now
      const cert = await this.probeSsl('kristi.kmjtechno.com')
      this.lastSsl = cert
      if (!cert.ok || (cert.daysLeft !== null && cert.daysLeft < 14)) {
        alerts.push({
          id: 'ssl_expiry',
          severity: cert.daysLeft !== null && cert.daysLeft < 3 ? 'P0' : 'P1',
          message: `SSL ${cert.host} ${cert.ok ? `expires in ${cert.daysLeft}d` : (cert.error || 'invalid')}`,
        })
      }
    }

    const blocked = this.queue ? this.queue.list().filter(j => j.state === 'blocked' || j.state === 'failed') : []
    if (blocked.length > 0) {
      alerts.push({ id: 'blocked_jobs', severity: 'P2', message: `${blocked.length} mission(s) blocked/failed` })
    }

    const currentIds = new Set(alerts.map(a => a.id))
    const resolved = []
    for (const [prevId, prevAlert] of this.activeAlertMap.entries()) {
      if (!currentIds.has(prevId)) {
        resolved.push({ id: prevId, previousMessage: prevAlert.message, message: `Resolved: ${prevAlert.message}`, resolvedAt: now })
      }
    }
    this.activeAlertMap = new Map(alerts.map(a => [a.id, a]))

    const notified = []
    if (this.heartbeat) {
      for (const a of alerts) {
        const res = this.heartbeat.evaluate({ source: 'watchdog', checkName: a.id, entity: host.hostname || 'KMJ-elite', severity: a.severity, now })
        if (res.notify) notified.push(a)
      }
    }
    this.activeAlerts = alerts
    return { host, site, services: this.lastServices, ssl: this.lastSsl, alerts, notified, resolved }
  }
}
