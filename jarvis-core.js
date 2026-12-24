// Jarvis Core: Live Host/Disk/Site Probes, Natural Hinglish Action Engine, Tier-A Auto-Executor, and Proactive Watchdog.
// Zero external dependencies; strictly read-only Tier-A probes & owner-scoped SQLite memory/queue operations.
import { statfsSync } from 'node:fs'
import { cpus, freemem, hostname, loadavg, totalmem, uptime } from 'node:os'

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

export function istGreeting(now = Date.now()) {
  const istHour = Math.floor(((now + 5.5 * 3600000) / 3600000) % 24)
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

  const summary = [
    `${greet}! Main Kristi hoon — live Jarvis briefing:`,
    `• Server (${host.hostname}): CPU load ${host.load1m}, RAM ${host.memUsedPct}% (${host.memUsedGb}/${host.memTotalGb} GB), ${diskLine}, Uptime ${fmtUptimeShort(host.uptimeMin)}`,
    `• Website: ${siteLine} · ${fleetLine}`,
    `• Work: ${doneJobs} done, ${runningJobs} active, ${blockedJobs} blocked · ${pendingApprovals} pending approvals`,
    activeAlerts.length ? `• Active Alerts (${activeAlerts.length}): ${activeAlerts.slice(0, 2).map(a => a.message).join(' | ')}` : '• Alerts: All systems nominal.',
  ].join('\n')

  const headline = health === 'nominal'
    ? `${greet} · All systems nominal · RAM ${host.memUsedPct}%${!site.skipped && site.ok ? ` · Site ${site.latencyMs}ms` : ''}`
    : `${greet} · ${pendingApprovals ? `${pendingApprovals} approval` : ''}${blockedJobs ? ` ${blockedJobs} blocked` : ''}${activeAlerts.length ? ` ${activeAlerts.length} alert` : ''}`.trim()

  return {
    health,
    headline,
    summary,
    host,
    site,
    counts: { doneJobs, runningJobs, blockedJobs, pendingApprovals, alerts: activeAlerts.length },
    alerts: activeAlerts,
    ts: now,
  }
}

export async function executeTierATool(toolName, args = {}, { queue, gate, memory, remote, hostVitals, probeSite = probePublicSite, alerts = [] }) {
  const name = String(toolName || '').toLowerCase()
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
  if (name === 'briefing.full') {
    const s = await probeSite('https://kmjtechno.com')
    const b = await collectLiveBriefing({ queue, gate, memory, remote, hostVitals, siteProbe: s, alerts })
    return b.summary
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

// Natural Hinglish/English Jarvis Instant Commands (0 LLM tokens, live execution!)
export async function tryJarvisInstantAction(rawText, deps) {
  const raw = String(rawText ?? '').trim()
  if (!raw) return null
  const low = raw.toLowerCase()

  // 1. Natural memory capture: "yaad rakho ...", "remember ...", "note karo ..."
  const memMatch = raw.match(/^(?:yaad\s+rakho|yaad\s+rakhna|remember(?:\s+that)?|note\s+karo|save\s+note)\s*[:,-]?\s+(.+)$/i)
  if (memMatch && deps.memory) {
    const body = memMatch[1].trim()
    const title = body.split(/[.!?\n]/)[0].slice(0, 60) || 'Owner Note'
    const id = deps.memory.save({ kind: 'semantic', title, body, origin: 'owner', importance: 0.85 })
    return { route: 'jarvis_remember', reply: `Yaad rakh liya (Memory #${id}): "${body.slice(0, 140)}"` }
  }

  // 2. Full Jarvis Briefing: "briefing", "brief me", "subah ki report", "sab kaisa hai", "daily report", "jarvis status"
  if (/^(?:brief(?:ing)?|brief\s+me|daily\s+report|morning\s+brief|subah\s+ki\s+report|sab\s+kaisa\s+hai|full\s+status|jarvis\s+status|system\s+report)\b/i.test(low)) {
    const reply = await executeTierATool('briefing.full', {}, deps)
    return { route: 'jarvis_briefing', reply }
  }

  // 3. Live Host Vitals: "cpu", "ram", "disk", "server health", "server kaisa hai", "vitals"
  if (/^(?:server(?:\s+health|\s+status|\s+kaisa\s+hai)?|vitals|host\s+vitals|cpu|ram|disk|memory\s+usage|storage)\b/i.test(low) || /\b(?:cpu|ram|disk\s+space|storage)\s+(?:batao|check|kitna|status)\b/i.test(low)) {
    const reply = await executeTierATool('host.vitals', {}, deps)
    return { route: 'jarvis_vitals', reply }
  }

  // 4. Live Website Check: "kmjtechno.com", "website check", "site check", "site chal rahi hai"
  if (/\b(?:kmjtechno\.com|website|site)\b/i.test(low) && /\b(?:check|status|up|down|live|chal|health|ping|open|batao)\b/i.test(low)) {
    const target = /kristi\.kmjtechno\.com/i.test(low) ? 'https://kristi.kmjtechno.com' : 'https://kmjtechno.com'
    const reply = await executeTierATool('site.health', { url: target }, deps)
    return { route: 'jarvis_site_health', reply }
  }

  // 5. Natural Mission Queue: "mission lagao ...", "queue mission ..."
  const misMatch = raw.match(/^(?:mission\s+lagao|queue\s+mission|task\s+lagao)\s*[:,-]?\s+(.+)$/i)
  if (misMatch && deps.queue) {
    const id = deps.queue.add(misMatch[1].trim())
    return { route: 'jarvis_mission_add', reply: `Mission queue kar diya (ID: ${id.slice(0, 12)}). Background worker ise turant run karega.` }
  }

  return null
}

export class ProactiveWatchdog {
  constructor({ queue, gate = null, heartbeat = null, hostVitals = () => readDetailedHostVitals(false), probeSite = probePublicSite } = {}) {
    this.queue = queue
    this.gate = gate
    this.heartbeat = heartbeat
    this.hostVitals = hostVitals
    this.probeSite = probeSite
    this.lastSite = null
    this.activeAlerts = []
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

    const blocked = this.queue ? this.queue.list().filter(j => j.state === 'blocked' || j.state === 'failed') : []
    if (blocked.length > 0) {
      alerts.push({ id: 'blocked_jobs', severity: 'P2', message: `${blocked.length} mission(s) blocked/failed` })
    }

    const notified = []
    if (this.heartbeat) {
      for (const a of alerts) {
        const res = this.heartbeat.evaluate({ source: 'watchdog', checkName: a.id, entity: host.hostname || 'KMJ-elite', severity: a.severity, now })
        if (res.notify) notified.push(a)
      }
    }
    this.activeAlerts = alerts
    return { host, site, alerts, notified }
  }
}
